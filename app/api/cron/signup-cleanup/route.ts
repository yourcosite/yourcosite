import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withErrorLog } from "@/lib/errorLog";
import { sendEmail } from "@/lib/email";
import { brandedEmail } from "@/lib/emailBrand";
import { buildSignupReminderEmail } from "@/lib/signupReminder";
import { isCardOnlyProfile } from "@/lib/cardOnly";
import { getStripe } from "@/lib/stripe";

// Körs en gång per dygn av Vercel Cron. Konton som skapats via registreringen
// men aldrig fått kort inlagt:
//  - får ett påminnelsemejl när de är 1 till 2 dygn gamla (fönstret är ett dygn
//    brett och cronen körs dagligen, så varje konto får högst ett mejl),
//  - tas bort när de är över 5 dygn gamla.
// Bara kort-only-konton utan prenumeration, utan sajter och som inte lagts upp
// av personalen berörs. Befintliga kunder och admin-skapade konton rörs aldrig.
export const dynamic = "force-dynamic";
const DAY = 86400000;
const MAX_PER_RUN = 100;

async function GET_handler(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Behörighet saknas." }, { status: 401 });
  }
  const db = createAdminClient();
  const now = Date.now();
  const { data: rows, error } = await db
    .from("profiles")
    .select("id, full_name, email, language, created_at, role, billing_exempt, billing_setup_complete, billing_status, stripe_customer_id, stripe_subscription_id")
    .eq("role", "customer")
    .gte("created_at", process.env.CARD_ONLY_FROM || "2026-12-09T15:50:00Z")
    .lt("created_at", new Date(now - DAY).toISOString())
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stripe = getStripe();
  let reminded = 0, deleted = 0;
  for (const p of (rows as any[]) ?? []) {
    if (reminded + deleted >= MAX_PER_RUN) break;
    if (p.billing_exempt || p.stripe_subscription_id || !isCardOnlyProfile(p)) continue;
    const age = now - Date.parse(p.created_at);

    if (age > 5 * DAY) {
      const { count } = await db.from("sites").select("id", { count: "exact", head: true }).eq("owner_id", p.id);
      if (count) continue;
      if (p.stripe_customer_id && stripe) await stripe.customers.del(p.stripe_customer_id).catch(() => {});
      const { error: delErr } = await db.auth.admin.deleteUser(p.id);
      if (delErr) console.error("[signup-cleanup] kunde inte ta bort", p.id, delErr.message);
      else deleted++;
    } else if (age <= 2 * DAY && p.email) {
      const m = buildSignupReminderEmail(p);
      const text = [m.title, "", m.intro, "", m.note.heading, m.note.text, "", `${m.button.label}: ${m.button.url}`, "", m.footer].join("\n");
      const res = await sendEmail({ to: p.email, subject: m.subject, html: brandedEmail(m), text }).catch(() => null);
      if (res?.sent) reminded++;
    }
  }
  return NextResponse.json({ ok: true, reminded, deleted });
}

export const GET = withErrorLog("GET /api/cron/signup-cleanup", GET_handler);
