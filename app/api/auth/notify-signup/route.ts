import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, escapeHtml } from "@/lib/email";
import { rateLimited, clientIp, TOO_MANY } from "@/lib/rateLimit";
import { withErrorLog } from "@/lib/errorLog";

// Anropas av registreringssidan direkt efter att kontot skapats och skickar
// ett mejl till oss (ALERT_EMAIL, annars hej@cskb.se) om den nya kunden.
// Anroparen är inte inloggad än (e-posten är ofta inte bekräftad), så
// skyddet är: kontot måste finnas och vara nyskapat, och varje konto kan
// bara ge ett mejl (profiles.signup_notified_at sätts innan mejlet skickas).
async function POST_handler(request: Request) {
  if (await rateLimited(`signup-notify:ip:${clientIp(request)}`, 10, 3600)) {
    return NextResponse.json({ error: TOO_MANY }, { status: 429 });
  }
  const body = await request.json().catch(() => ({}));
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ ok: true });

  const admin = createAdminClient();
  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  // Den som först sätter markeringen får skicka mejlet.
  const { data: p } = await admin
    .from("profiles")
    .update({ signup_notified_at: new Date().toISOString() })
    .eq("id", userId)
    .is("signup_notified_at", null)
    .gte("created_at", since)
    .select("email, full_name, phone, company_name, org_number, country, language, address_city")
    .maybeSingle();
  if (!p) return NextResponse.json({ ok: true });

  // Har personen en väntande inbjudan till ett annat konto är det en ny
  // användare på ett befintligt konto, inte en ny kund.
  let invitedTo: { owner: string; role: string } | null = null;
  if (p.email) {
    const { data: inv } = await admin
      .from("account_invites")
      .select("owner_id, role")
      .ilike("email", p.email)
      .is("accepted_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (inv) {
      const { data: o } = await admin.from("profiles").select("full_name, company_name, email").eq("id", inv.owner_id).maybeSingle();
      invitedTo = { owner: o?.company_name || o?.full_name || o?.email || "ett konto", role: inv.role === "admin" ? "administratör" : "redaktör" };
    }
  }

  const rows: [string, string][] = [
    ["Namn", p.full_name || "-"],
    ...(invitedTo ? ([["Inbjuden till", `${invitedTo.owner} (${invitedTo.role})`]] as [string, string][]) : []),
    ["Företag", p.company_name || "-"],
    ["Organisationsnummer", p.org_number || "-"],
    ["E-post", p.email || "-"],
    ["Telefon", p.phone || "-"],
    ["Ort", p.address_city || "-"],
    ["Land", p.country || "-"],
    ["Språk", p.language || "-"],
  ];
  const lead = invitedTo ? "En inbjuden användare har skapat konto." : "En ny kund har skapat konto.";
  const subject = invitedTo
    ? `Ny användare i YourCoSite: ${p.full_name || p.email} (inbjuden till ${invitedTo.owner})`
    : `Ny kund i YourCoSite: ${p.company_name || p.full_name || p.email}`;
  await sendEmail({
    to: process.env.ALERT_EMAIL || "hej@cskb.se",
    subject,
    text: [lead, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", "https://www.yourcosite.com/admin/kunder"].join("\n"),
    html:
      `<p style="margin:0 0 12px">${lead}</p>` +
      rows.map(([k, v]) => `<p style="margin:0 0 4px"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</p>`).join("") +
      `<p style="margin:12px 0 0"><a href="https://www.yourcosite.com/admin/kunder">Öppna kundlistan</a></p>`,
    ...(p.email ? { replyTo: p.email } : {}),
  });
  return NextResponse.json({ ok: true });
}

export const POST = withErrorLog("POST /api/auth/notify-signup", POST_handler);
export const dynamic = "force-dynamic";
