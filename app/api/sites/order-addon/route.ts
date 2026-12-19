import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentPublishedSite } from "@/lib/supabase/currentSite";
import { rateLimited } from "@/lib/rateLimit";
import { sendEmail, escapeHtml } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";
import { withErrorLog, logError } from "@/lib/errorLog";
import { autoActivateAddon, buyLanguage } from "@/lib/stripeAddons";
import { brandedEmail } from "@/lib/emailBrand";
import { buildOrderEmail } from "@/lib/orderEmails";

// Kunden beställer ett tillägg (t.ex. fler ändringar). Betalar kunden med kort
// köps och aktiveras tillägget direkt via Stripe (lib/stripeAddons.ts). Annars
// hanterar vi det för hand: beställningen kommer som mejl till oss, och admin
// lägger in tillägget på kunden och fakturerar.
const ADDONS: Record<string, string> = {
  changes50: "50 extra ändringar (99 kr/mån)",
  language1: "1 språk till, utöver det som ingår (39 kr/mån)",
  language2: "2 språk till, utöver det som ingår (59 kr/mån)",
  site: "1 extra sajt (150 kr/mån)",
  language: "1 extra språk",
};

async function POST_handler(request: Request) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Inte inloggad.") }, { status: 401 });
  if (await rateLimited(`addon:user:${user.id}`, 5, 86400)) {
    return NextResponse.json({ error: t("Du har redan skickat en beställning. Vi hör av oss.") }, { status: 429 });
  }

  const body = await request.json().catch(() => ({}));
  const kind = typeof body.kind === "string" ? body.kind : "";
  if (!ADDONS[kind]) return NextResponse.json({ error: t("Okänt tillägg.") }, { status: 400 });

  const site = await getCurrentPublishedSite(supabase, user.id, typeof body.siteId === "string" ? body.siteId : null);

  // Extra språk köps helt av kunden själv: kort dras via prenumerationen,
  // fakturakunder får det på nästa faktura. Inget manuellt hos oss.
  if (kind === "language") {
    const admin = createAdminClient();
    const r = await buyLanguage(admin, user.id);
    if (r.mode === "failed") {
      console.error("[order-addon] språkköp misslyckades", user.id, r.error);
      const msgText = r.code === "max" ? t("Du har redan max antal språk.")
        : r.code === "no_card" ? t("Lägg in ditt kort under Fakturering först, sedan kan du lägga till fler språk.")
        : t("Betalningen gick inte igenom. Kontrollera ditt kort under Fakturering och försök igen.");
      return NextResponse.json({ error: msgText }, { status: r.code === "max" ? 400 : 402 });
    }
    try {
      await admin.from("addon_orders").insert({ user_id: user.id, site_id: site?.id ?? null, kind, label: ADDONS[kind], handled_at: new Date().toISOString() });
    } catch (e) {
      console.error("[order-addon] kunde inte spara beställningen", e);
    }
    const how = r.mode === "card" ? "Debiteras via Stripe." : r.mode === "invoice" ? "Kommer med på nästa faktura (fakturakund)." : "Kostnadsfritt konto.";
    const rows = [`Tillägg: ${ADDONS[kind]} (totalt ${r.allowed} extra språk)`, how, `Kund: ${user.email || user.id}`, `Kund-id: ${user.id}`];
    await sendEmail({
      to: process.env.ALERT_EMAIL || "hej@cskb.se",
      subject: `Köpt och aktiverat: ${ADDONS[kind]}`,
      text: rows.join("\n"),
      html: rows.map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
    }).catch(() => {});
    return NextResponse.json({ ok: true, auto: true, allowed: r.allowed, mode: r.mode });
  }

  // Kort: köp och aktivera direkt. Misslyckas dragningen aktiveras inget.
  const auto = kind === "changes50" || kind === "site"
    ? await autoActivateAddon(createAdminClient(), user.id, user.email, kind, site?.id ?? null)
    : ({ mode: "manual" } as const);
  if (auto.mode === "failed") {
    console.error("[order-addon] automatiskt köp misslyckades", kind, user.id, auto.error);
    // Syns i /admin/fel (och som larmmejl), så vi ser orsaken när en kund nekas.
    await logError({ source: "server", message: `Tilläggsköp misslyckades (${kind}): ${auto.error}`, userId: user.id, context: "order-addon" }).catch(() => {});
    return NextResponse.json({ error: t("Betalningen gick inte igenom. Kontrollera ditt kort under Fakturering och försök igen.") }, { status: 402 });
  }
  const lines = [
    `Tillägg: ${ADDONS[kind]}`,
    `Kund: ${user.email || user.id}`,
    `Sajt: ${site?.name || "okänd"}`,
    `Sajt-id: ${site?.id || "okänd"}`,
    `Kund-id: ${user.id}`,
  ];
  // Sparas också så att admin ser en notis i portalen (tabellen skapas av
  // supabase/andringar-spark.sql; saknas den går mejlet ändå iväg).
  try {
    await createAdminClient().from("addon_orders").insert({
      user_id: user.id, site_id: site?.id ?? null, kind, label: ADDONS[kind],
      ...(auto.mode === "auto" ? { handled_at: new Date().toISOString() } : {}),
    });
  } catch (e) {
    console.error("[order-addon] kunde inte spara beställningen", e);
  }
  if (auto.mode === "auto") {
    // Redan köpt och aktiverat: meddela kunden och ge oss en kvittens.
    const { data: profile } = await createAdminClient().from("profiles").select("id, email, full_name, language").eq("id", user.id).maybeSingle();
    if (profile?.email) {
      const m = buildOrderEmail(kind, profile);
      const text = [m.title, "", m.intro, "", m.note.heading, m.note.text, "", `${m.button.label}: ${m.button.url}`, "", m.footer].join("\n");
      await sendEmail({ to: profile.email, subject: m.subject, html: brandedEmail(m), text }).catch(() => {});
    }
    await sendEmail({
      to: process.env.ALERT_EMAIL || "hej@cskb.se",
      subject: `Köpt och aktiverat: ${ADDONS[kind]}`,
      text: ["Debiterat via Stripe och aktiverat automatiskt.", ...lines].join("\n"),
      html: ["Debiterat via Stripe och aktiverat automatiskt.", ...lines].map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
    }).catch(() => {});
    return NextResponse.json({ ok: true, auto: true });
  }
  const res = await sendEmail({
    to: process.env.ALERT_EMAIL || "hej@cskb.se",
    subject: `Beställning: ${ADDONS[kind]}`,
    text: lines.join("\n"),
    html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
    replyTo: user.email || undefined,
  });
  if (!res.sent) {
    return NextResponse.json({ error: t("Det gick inte att skicka beställningen just nu. Försök igen om en stund.") }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}

export const POST = withErrorLog("POST /api/sites/order-addon", POST_handler);
