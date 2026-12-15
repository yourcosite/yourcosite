import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/supabase/requireRole";
import { logActivity } from "@/lib/supabase/activityLog";
import { withErrorLog } from "@/lib/errorLog";
import { sendEmail } from "@/lib/email";
import { brandedEmail } from "@/lib/emailBrand";
import { buildOrderEmail } from "@/lib/orderEmails";

// Admin: skicka betalningskvittot ("Tack, din betalning har gått igenom") till
// kunden en gång till, oavsett status. Ger ett tydligt svar om mejlet inte gick.
export const dynamic = "force-dynamic";

async function POST_handler(_req: Request, { params }: { params: { id: string } }) {
  const check = await requireRole(["admin", "superadmin"]);
  if (check.error) return check.error;
  const admin = createAdminClient();
  const { data: p } = await admin.from("profiles").select("id, email, billing_email, full_name, company_name, language").eq("id", params.id).maybeSingle();
  if (!p) return NextResponse.json({ error: "Hittade ingen kund." }, { status: 404 });
  const to = p.billing_email || p.email;
  if (!to) return NextResponse.json({ error: "Kunden saknar e-postadress." }, { status: 400 });
  const m = buildOrderEmail("subscription", p);
  const text = [m.title, "", m.intro, "", m.note.heading, m.note.text, "", `${m.button.label}: ${m.button.url}`, "", m.footer].join("\n");
  const res = await sendEmail({ to, subject: m.subject, html: brandedEmail(m), text });
  if (!res.sent) return NextResponse.json({ error: `Mejlet skickades inte: ${res.reason || "okänt fel"}` }, { status: 502 });
  await logActivity(admin, {
    actorId: check.user.id,
    actorName: check.actorName,
    action: "skickade betalningskvitto till",
    targetType: "customer",
    targetId: params.id,
    targetLabel: p.company_name || p.full_name || p.email,
  });
  return NextResponse.json({ ok: true, message: `Kvittot är skickat till ${to}.` });
}

export const POST = withErrorLog("POST /api/admin/customers/[id]/resend-receipt", POST_handler);
