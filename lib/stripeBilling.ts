import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail, escapeHtml } from "@/lib/email";
import { brandedEmail } from "@/lib/emailBrand";
import { buildOrderEmail } from "@/lib/orderEmails";

// Gemensam logik för att koppla en Stripe-betalning till rätt kund och markera
// kontot som betalande. Används av webhooken och av adminknappen "Synka
// betalning". Matchar i ordning: användar-id från Stripe, Stripe-kund-id som
// redan sparats, metadata på kunden/prenumerationen och sist e-postadress.

export type BillingHint = {
  userId?: string | null;
  customerId?: string | null;
  subscriptionId?: string | null;
  email?: string | null;
};

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);

export async function resolveProfileId(db: SupabaseClient, stripe: Stripe, hint: BillingHint): Promise<{ id: string; via: string } | null> {
  const exists = async (id: string) => !!(await db.from("profiles").select("id").eq("id", id).maybeSingle()).data;
  if (hint.userId && (await exists(hint.userId))) return { id: hint.userId, via: "client_reference_id" };
  if (hint.customerId) {
    const { data } = await db.from("profiles").select("id").eq("stripe_customer_id", hint.customerId).maybeSingle();
    if (data) return { id: data.id, via: "stripe_customer_id" };
    try {
      const c = await stripe.customers.retrieve(hint.customerId);
      if (!("deleted" in c && c.deleted)) {
        const uid = (c as Stripe.Customer).metadata?.user_id;
        if (uid && (await exists(uid))) return { id: uid, via: "customer-metadata" };
        if (!hint.email && (c as Stripe.Customer).email) hint = { ...hint, email: (c as Stripe.Customer).email };
      }
    } catch { /* gå vidare */ }
  }
  if (hint.subscriptionId) {
    try {
      const sub = await stripe.subscriptions.retrieve(hint.subscriptionId);
      const uid = sub.metadata?.user_id;
      if (uid && (await exists(uid))) return { id: uid, via: "subscription-metadata" };
    } catch { /* gå vidare */ }
  }
  const email = hint.email?.trim().toLowerCase();
  if (email) {
    const { data } = await db.from("profiles").select("id").or(`email.ilike.${email},billing_email.ilike.${email}`).limit(2);
    if (data && data.length === 1) return { id: data[0].id, via: "email" };
  }
  return null;
}

// Markerar kontot som betalande. Returnerar true bara första gången (då
// skickas kvittensmejlen), så att dubbla Stripe-händelser inte ger dubbla mejl.
export async function activateBilling(db: SupabaseClient, profileId: string, info: { customerId?: string | null; subscriptionId?: string | null; plan?: boolean }): Promise<boolean> {
  const { data: claimed } = await db
    .from("profiles")
    .update({ billing_setup_complete: true, billing_status: "active" })
    .eq("id", profileId)
    .or("billing_setup_complete.is.null,billing_setup_complete.eq.false")
    .select("id");
  const extra: Record<string, unknown> = { billing_status: "active", billing_setup_complete: true };
  if (info.customerId) extra.stripe_customer_id = info.customerId;
  if (info.subscriptionId) extra.stripe_subscription_id = info.subscriptionId;
  if (info.plan) extra.chosen_plan = "bas";
  await db.from("profiles").update(extra).eq("id", profileId);
  return !!(claimed && claimed.length);
}

const ALERT = () => process.env.ALERT_EMAIL || "hej@cskb.se";

export async function sendPaymentMails(db: SupabaseClient, profileId: string) {
  const { data: p } = await db.from("profiles").select("id, email, billing_email, full_name, company_name, language").eq("id", profileId).maybeSingle();
  if (!p) return;
  const to = p.billing_email || p.email;
  if (to) {
    const m = buildOrderEmail("subscription", p);
    const text = [m.title, "", m.intro, "", m.note.heading, m.note.text, "", `${m.button.label}: ${m.button.url}`, "", m.footer].join("\n");
    await sendEmail({ to, subject: m.subject, html: brandedEmail(m), text }).catch(() => {});
  }
  const lines = [`Betalning genomförd: ${p.company_name || p.full_name || p.email}`, `E-post: ${p.email}`, "Kortbetalningen är klar och kontot är markerat som betalande."];
  await sendEmail({
    to: ALERT(),
    subject: `Betalning klar: ${p.company_name || p.full_name || p.email}`,
    text: lines.join("\n"),
    html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
  }).catch(() => {});
}

export async function alertUnmatched(what: string, hint: BillingHint) {
  const lines = [
    `Stripe-händelsen ${what} kunde inte kopplas till någon kund.`,
    `Stripe-kund: ${hint.customerId || "okänd"}`,
    `Prenumeration: ${hint.subscriptionId || "okänd"}`,
    `E-post hos Stripe: ${hint.email || "okänd"}`,
    "Öppna kunden under Kunder och tryck på Synka betalning, eller kontrollera betalningen i Stripe.",
  ];
  await sendEmail({
    to: ALERT(),
    subject: "Betalning som inte kunde kopplas till en kund",
    text: lines.join("\n"),
    html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
  }).catch(() => {});
}

// Hämtar momsnumret som kunden angav i Stripe-köpet (tax_id_collection) och
// sparar det på kunden om vi inte redan har ett. Skriver aldrig över ett
// nummer som är ifyllt, och får aldrig fälla betalningsflödet.
export async function syncVatFromStripe(db: SupabaseClient, stripe: Stripe, profileId: string, customerId: string | null | undefined): Promise<string | null> {
  if (!customerId) return null;
  try {
    const { data: p } = await db.from("profiles").select("vat_number").eq("id", profileId).maybeSingle();
    if (p?.vat_number) return null;
    const ids = await stripe.customers.listTaxIds(customerId, { limit: 10 });
    const pick = ids.data.find((t) => t.type === "eu_vat") || ids.data[0];
    if (!pick?.value) return null;
    const value = pick.value.toUpperCase().replace(/\s+/g, "");
    await db.from("profiles").update({ vat_number: value }).eq("id", profileId);
    return value;
  } catch (e) {
    console.error("[stripe] kunde inte hämta momsnummer", e);
    return null;
  }
}

// Frågar Stripe direkt: har kunden en aktiv prenumeration? Används av adminknappen.
export async function syncFromStripe(db: SupabaseClient, stripe: Stripe, profileId: string): Promise<{ ok: boolean; message: string }> {
  const { data: p } = await db.from("profiles").select("id, email, billing_email, stripe_customer_id, billing_setup_complete").eq("id", profileId).maybeSingle();
  if (!p) return { ok: false, message: "Hittade ingen kund." };
  const candidates = new Set<string>();
  if (p.stripe_customer_id) candidates.add(p.stripe_customer_id);
  for (const email of [p.email, p.billing_email].filter(Boolean) as string[]) {
    const list = await stripe.customers.list({ email, limit: 10 });
    list.data.forEach((c) => candidates.add(c.id));
  }
  const found = await stripe.customers.search({ query: `metadata['user_id']:'${profileId}'`, limit: 5 }).catch(() => null);
  found?.data.forEach((c) => candidates.add(c.id));
  if (!candidates.size) return { ok: false, message: "Hittade ingen kund i Stripe med den här e-postadressen. Betalningen har inte gjorts på det här kontot." };
  for (const customerId of candidates) {
    const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 10 });
    const live = subs.data.find((s) => s.status === "active" || s.status === "trialing" || s.status === "past_due");
    if (live) {
      const first = await activateBilling(db, profileId, { customerId, subscriptionId: live.id, plan: true });
      if (live.status === "past_due") await db.from("profiles").update({ billing_status: "past_due" }).eq("id", profileId);
      if (first) await sendPaymentMails(db, profileId);
      const vat = await syncVatFromStripe(db, stripe, profileId, customerId);
      return { ok: true, message: (vat ? `Momsnumret ${vat} hämtades från Stripe. ` : "") + (first ? "Betalningen hittades i Stripe och kontot är nu markerat som betalande. Kvittensmejl är skickat." : "Kontot var redan markerat som betalande. Uppgifterna är uppdaterade från Stripe.") };
    }
  }
  return { ok: false, message: "Det finns en kund i Stripe men ingen aktiv prenumeration. Kunden har alltså inte slutfört betalningen." };
}

export { idOf };
