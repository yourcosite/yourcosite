import type Stripe from "stripe";
import type { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, stripeEnabledFor } from "@/lib/stripe";
import { isCardOnlyProfile } from "@/lib/cardOnly";
import { ADDON_PRICES } from "@/lib/pricing";
import { monthKey } from "@/lib/changeLimit";

// Tilläggen debiteras automatiskt via Stripe när kunden betalar med kort.
//  - Extra sajt och extra språk är återkommande rader på prenumerationen
//    (profiles.extra_sites / extra_languages styr antalet).
//  - 50 extra ändringar är en engångsfaktura som dras direkt.
// Priserna skapas i Stripe vid första användningen och hittas sedan via
// lookup_key, så inget behöver läggas upp för hand. Ändras ett pris i
// lib/pricing.ts: skapa ett nytt pris i Stripe med samma lookup_key (flytta
// nyckeln) så används det för nya köp.

type Admin = ReturnType<typeof createAdminClient>;
export type AddonKind = "site" | "language1" | "language2" | "changes50";

// Ett extra språk ingår i paketet. Därefter 39 kr/mån för ett till
// (language1) och 59 kr/mån för två till (language2).
export const INCLUDED_LANGUAGES = 1;
export const chargeableLanguages = (extraLanguages: number) => Math.max(0, (Number(extraLanguages) || 0) - INCLUDED_LANGUAGES);

const META: Record<AddonKind, { lookup: string; name: string; recurring: boolean }> = {
  site: { lookup: "yourcosite_addon_site", name: "YourCoSite: extra sajt", recurring: true },
  language1: { lookup: "yourcosite_addon_language1", name: "YourCoSite: 1 språk till", recurring: true },
  language2: { lookup: "yourcosite_addon_language2", name: "YourCoSite: 2 språk till", recurring: true },
  changes50: { lookup: "yourcosite_addon_changes50", name: "YourCoSite: 50 extra ändringar", recurring: false },
};

const taxRates = () => (process.env.STRIPE_TAX_RATE_ID ? { tax_rates: [process.env.STRIPE_TAX_RATE_ID] } : {});

async function priceFor(stripe: Stripe, kind: AddonKind): Promise<string> {
  const meta = META[kind];
  const find = async () => (await stripe.prices.list({ lookup_keys: [meta.lookup], active: true, limit: 1 })).data[0]?.id;
  const existing = await find();
  if (existing) return existing;
  try {
    const created = await stripe.prices.create({
      currency: "sek",
      unit_amount: ADDON_PRICES[kind].SEK * 100,
      lookup_key: meta.lookup,
      product_data: { name: meta.name },
      ...(meta.recurring ? { recurring: { interval: "month" as const } } : {}),
    });
    return created.id;
  } catch (e) {
    // Två anrop samtidigt: den andra hann skapa priset först.
    const again = await find();
    if (again) return again;
    throw e;
  }
}

type BillingProfile = {
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  billing_status: string | null;
  billing_exempt: boolean | null;
  extra_sites: number | null;
  extra_languages: number | null;
  created_at: string | null;
  billing_setup_complete: boolean | null;
};

async function billingProfile(admin: Admin, userId: string): Promise<BillingProfile | null> {
  const { data } = await admin
    .from("profiles")
    .select("stripe_customer_id, stripe_subscription_id, billing_status, billing_exempt, extra_sites, extra_languages, created_at, billing_setup_complete")
    .eq("id", userId)
    .maybeSingle();
  return (data as BillingProfile | null) ?? null;
}

// Speglar extra_sites och extra_languages på kontot till raderna på
// kundens Stripe-prenumeration. Kunder som inte betalar med kort rörs inte.
export async function syncSubscriptionAddons(admin: Admin, userId: string): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const stripe = getStripe();
  if (!stripe) return { ok: true, skipped: true };
  const p = await billingProfile(admin, userId);
  if (!p?.stripe_subscription_id || p.billing_exempt) return { ok: true, skipped: true };
  try {
    const sub = await stripe.subscriptions.retrieve(p.stripe_subscription_id, { expand: ["items.data.price"] });
    if (sub.status === "canceled") return { ok: true, skipped: true };

    const want: Partial<Record<AddonKind, number>> = {};
    if ((p.extra_sites ?? 0) > 0) want.site = p.extra_sites ?? 0;
    const paidLanguages = chargeableLanguages(p.extra_languages ?? 0);
    if (paidLanguages >= 1) want[paidLanguages >= 2 ? "language2" : "language1"] = 1;

    const items: Stripe.SubscriptionUpdateParams.Item[] = [];
    for (const kind of ["site", "language1", "language2"] as AddonKind[]) {
      const existing = sub.items.data.find((i) => i.price.lookup_key === META[kind].lookup);
      const qty = want[kind] ?? 0;
      if (existing && qty === 0) items.push({ id: existing.id, deleted: true });
      else if (existing && existing.quantity !== qty) items.push({ id: existing.id, quantity: qty });
      else if (!existing && qty > 0) items.push({ price: await priceFor(stripe, kind), quantity: qty, ...taxRates() });
    }
    if (items.length) await stripe.subscriptions.update(sub.id, { items, proration_behavior: "create_prorations" });
    return { ok: true };
  } catch (e) {
    console.error("[stripeAddons] kunde inte synka tillägg", e);
    return { ok: false, error: e instanceof Error ? e.message : "Okänt fel hos Stripe." };
  }
}

async function defaultPaymentMethod(stripe: Stripe, customerId: string, subscriptionId: string | null): Promise<string | null> {
  try {
    if (subscriptionId) {
      const sub = await stripe.subscriptions.retrieve(subscriptionId);
      const spm = sub.default_payment_method;
      if (spm) return typeof spm === "string" ? spm : spm.id;
    }
    const cust = await stripe.customers.retrieve(customerId);
    if (!("deleted" in cust && cust.deleted)) {
      const cpm = (cust as Stripe.Customer).invoice_settings?.default_payment_method;
      if (cpm) return typeof cpm === "string" ? cpm : cpm.id;
    }
  } catch (e) {
    console.error("[stripeAddons] kunde inte hämta betalmetod", e);
  }
  return null;
}

// Engångsköp som dras direkt från kortet (50 extra ändringar). Fakturan
// märks med metadata så att webhooken inte räknar ett misslyckat tilläggsköp
// som att kundens prenumeration är försenad.
async function chargeOnce(stripe: Stripe, customerId: string, subscriptionId: string | null, kind: AddonKind, userId: string): Promise<{ ok: boolean; error?: string }> {
  let invoiceId: string | null = null;
  try {
    const invoice = await stripe.invoices.create({
      customer: customerId,
      collection_method: "charge_automatically",
      auto_advance: false,
      pending_invoice_items_behavior: "exclude",
      metadata: { addon: kind, user_id: userId },
    });
    invoiceId = invoice.id ?? null;
    if (!invoiceId) throw new Error("Fakturan saknar id.");
    await stripe.invoiceItems.create({ customer: customerId, invoice: invoiceId, pricing: { price: await priceFor(stripe, kind) }, ...taxRates() });
    await stripe.invoices.finalizeInvoice(invoiceId);
    // Kortet sparas av Checkout på prenumerationen och är inte alltid kundens
    // standardkort, så vi anger det uttryckligen. Annars kan en fristående
    // faktura sakna betalmetod och dragningen misslyckas trots giltigt kort.
    const pm = await defaultPaymentMethod(stripe, customerId, subscriptionId);
    const paid = await stripe.invoices.pay(invoiceId, pm ? { payment_method: pm } : {});
    if (paid.status !== "paid") throw new Error("Betalningen gick inte igenom.");
    return { ok: true };
  } catch (e) {
    console.error("[stripeAddons] engångsköp misslyckades", e);
    if (invoiceId) await stripe.invoices.voidInvoice(invoiceId).catch(() => {});
    return { ok: false, error: e instanceof Error ? e.message : "Okänt fel hos Stripe." };
  }
}

export type AutoResult = { mode: "manual" } | { mode: "auto" } | { mode: "failed"; error: string };

// Försöker köpa och aktivera ett tillägg direkt åt en kund som betalar med
// kort. "manual" = kunden betalar inte med kort, så beställningen hanteras
// som förut (mejl till oss och faktura).
export async function autoActivateAddon(admin: Admin, userId: string, email: string | null | undefined, kind: "changes50" | "site", siteId: string | null): Promise<AutoResult> {
  const stripe = getStripe();
  if (!stripe) return { mode: "manual" };
  const p = await billingProfile(admin, userId);
  if (!stripeEnabledFor(email, p?.created_at)) return { mode: "manual" };
  if (!p?.stripe_customer_id || !p.stripe_subscription_id || p.billing_exempt || p.billing_status !== "active") return { mode: "manual" };

  if (kind === "changes50") {
    const paid = await chargeOnce(stripe, p.stripe_customer_id, p.stripe_subscription_id, "changes50", userId);
    if (!paid.ok) return { mode: "failed", error: paid.error || "Betalningen gick inte igenom." };
    const { error } = await admin.from("change_addons").insert({ owner_id: userId, month: monthKey(), amount: 50, ...(siteId ? { site_id: siteId } : {}) });
    if (error) {
      // Kunden är debiterad men ändringarna sparades inte: larma i loggen så det kan rättas för hand.
      console.error("[stripeAddons] debiterat men kunde inte lägga till ändringar", userId, error.message);
      return { mode: "failed", error: error.message };
    }
    return { mode: "auto" };
  }

  const before = p.extra_sites ?? 0;
  if (before >= 9) return { mode: "failed", error: "Max antal extra sajter är uppnått." };
  const { error: upErr } = await admin.from("profiles").update({ extra_sites: before + 1 }).eq("id", userId);
  if (upErr) return { mode: "failed", error: upErr.message };
  const sync = await syncSubscriptionAddons(admin, userId);
  if (!sync.ok) {
    await admin.from("profiles").update({ extra_sites: before }).eq("id", userId);
    return { mode: "failed", error: sync.error || "Det gick inte att lägga till tillägget." };
  }
  return { mode: "auto" };
}

export const MAX_LANGUAGES_TOTAL = 3;
// Så många extra språk kunden har rätt till nu: ett ingår, resten är köpta.
export const allowedExtraLanguages = (extraLanguages: number | null | undefined) => Math.min(MAX_LANGUAGES_TOTAL, Math.max(INCLUDED_LANGUAGES, Number(extraLanguages) || 0));

export type LanguageBuyResult =
  | { mode: "card" | "invoice" | "free"; allowed: number }
  | { mode: "failed"; error: string; code?: "max" | "no_card" };

// Kunden köper ett extra språk själv. Kortkunder debiteras via prenumerationen
// (pro rata), äldre fakturakunder får det på nästa faktura, kostnadsfria konton
// betalar inget. Nya konton utan aktivt kort får inte köpa.
export async function buyLanguage(admin: Admin, userId: string): Promise<LanguageBuyResult> {
  const p = await billingProfile(admin, userId);
  if (!p) return { mode: "failed", error: "Hittade ingen profil." };
  const before = allowedExtraLanguages(p.extra_languages);
  if (before >= MAX_LANGUAGES_TOTAL) return { mode: "failed", error: "Max antal språk är uppnått.", code: "max" };
  const next = before + 1;
  const card = !!p.stripe_subscription_id && p.billing_status === "active";
  if (!p.billing_exempt && !card && isCardOnlyProfile(p)) {
    return { mode: "failed", error: "Lägg in ditt kort under Fakturering först.", code: "no_card" };
  }
  const { error: upErr } = await admin.from("profiles").update({ extra_languages: next }).eq("id", userId);
  if (upErr) return { mode: "failed", error: upErr.message };
  if (p.billing_exempt) return { mode: "free", allowed: next };
  if (!card) return { mode: "invoice", allowed: next };
  const sync = await syncSubscriptionAddons(admin, userId);
  if (!sync.ok) {
    await admin.from("profiles").update({ extra_languages: p.extra_languages ?? 0 }).eq("id", userId);
    return { mode: "failed", error: sync.error || "Det gick inte att lägga till språket." };
  }
  return { mode: "card", allowed: next };
}
