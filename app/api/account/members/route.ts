import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, escapeHtml } from "@/lib/email";
import { rateLimited } from "@/lib/rateLimit";
import { withErrorLog } from "@/lib/errorLog";
import { MAX_ACCOUNT_MEMBERS, canAdmin, roleIn } from "@/lib/accountAccess";

// Användare på ett konto. GET listar ägare, medlemmar och väntande
// inbjudningar. POST bjuder in en person via e-post. ownerId i förfrågan
// anger vilket konto det gäller (standard: användarens eget).
export const dynamic = "force-dynamic";

async function context(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Inte inloggad." }, { status: 401 }) };
  const url = new URL(request.url);
  const ownerId = url.searchParams.get("ownerId") || user.id;
  const role = await roleIn(supabase, user.id, ownerId);
  if (!role) return { error: NextResponse.json({ error: "Du hör inte till det kontot." }, { status: 403 }) };
  return { supabase, user, ownerId, role };
}

async function GET_handler(request: Request) {
  const c = await context(request);
  if ("error" in c) return c.error;
  const admin = createAdminClient();

  const { data: owner } = await admin.from("profiles").select("id, full_name, email, company_name").eq("id", c.ownerId).single();
  const { data: members } = await admin.from("account_members").select("id, user_id, role, created_at").eq("owner_id", c.ownerId).order("created_at");
  const ids = (members ?? []).map((m: any) => m.user_id);
  const { data: profs } = ids.length
    ? await admin.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] as any[] };
  const byId = new Map((profs ?? []).map((p: any) => [p.id, p]));
  const { data: invites } = await admin
    .from("account_invites")
    .select("id, email, role, created_at, expires_at")
    .eq("owner_id", c.ownerId)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at");

  return NextResponse.json({
    myRole: c.role,
    max: MAX_ACCOUNT_MEMBERS,
    owner: { id: owner?.id, name: owner?.full_name || owner?.email, email: owner?.email, company: owner?.company_name },
    members: (members ?? []).map((m: any) => ({
      id: m.id,
      userId: m.user_id,
      role: m.role,
      name: byId.get(m.user_id)?.full_name || byId.get(m.user_id)?.email || "",
      email: byId.get(m.user_id)?.email || "",
    })),
    invites: invites ?? [],
  });
}

async function POST_handler(request: Request) {
  const c = await context(request);
  if ("error" in c) return c.error;
  if (!canAdmin(c.role)) return NextResponse.json({ error: "Bara ägaren och administratörer kan bjuda in." }, { status: 403 });
  if (await rateLimited(`invite:${c.user.id}`, 20, 3600)) {
    return NextResponse.json({ error: "För många inbjudningar på kort tid. Försök igen senare." }, { status: 429 });
  }

  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body.role === "admin" ? "admin" : "editor";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Ange en giltig e-postadress." }, { status: 400 });

  const admin = createAdminClient();
  const { data: owner } = await admin.from("profiles").select("id, email, full_name, company_name").eq("id", c.ownerId).single();
  if (owner?.email && owner.email.toLowerCase() === email) return NextResponse.json({ error: "Det är ägarens egen adress." }, { status: 400 });

  const { count: memberCount } = await admin.from("account_members").select("id", { count: "exact", head: true }).eq("owner_id", c.ownerId);
  const { count: inviteCount } = await admin
    .from("account_invites").select("id", { count: "exact", head: true })
    .eq("owner_id", c.ownerId).is("accepted_at", null).gt("expires_at", new Date().toISOString());
  if ((memberCount ?? 0) + (inviteCount ?? 0) >= MAX_ACCOUNT_MEMBERS) {
    return NextResponse.json({ error: `Ett konto kan ha upp till ${MAX_ACCOUNT_MEMBERS} extra användare, inklusive väntande inbjudningar.` }, { status: 400 });
  }

  // Redan medlem?
  const { data: existing } = await admin.from("profiles").select("id").ilike("email", email).maybeSingle();
  if (existing) {
    const { data: already } = await admin.from("account_members").select("id").eq("owner_id", c.ownerId).eq("user_id", existing.id).maybeSingle();
    if (already) return NextResponse.json({ error: "Personen är redan med på kontot." }, { status: 400 });
  }

  // En väntande inbjudan per adress: ersätt den gamla.
  await admin.from("account_invites").delete().eq("owner_id", c.ownerId).ilike("email", email).is("accepted_at", null);
  const { data: invite, error } = await admin
    .from("account_invites")
    .insert({ owner_id: c.ownerId, email, role, invited_by: c.user.id })
    .select("id, token")
    .single();
  if (error || !invite) return NextResponse.json({ error: error?.message || "Kunde inte skapa inbjudan." }, { status: 500 });

  const link = `https://www.yourcosite.com/bjud-in/${invite.token}`;
  const who = owner?.company_name || owner?.full_name || owner?.email || "ett YourCoSite-konto";
  const roleText = role === "admin" ? "administratör" : "redaktör";
  const subject = `Du är inbjuden till ${who} på YourCoSite`;
  const text = `Hej!\n\nDu har blivit inbjuden att vara ${roleText} på ${who} i YourCoSite.\n\nÖppna länken för att tacka ja (den gäller i 14 dagar). Du loggar in, eller skapar ett konto med den här e-postadressen:\n${link}\n\nOm du inte väntade dig det här mejlet kan du bortse från det.`;
  const html = `<p>Hej!</p><p>Du har blivit inbjuden att vara <strong>${roleText}</strong> på <strong>${escapeHtml(who)}</strong> i YourCoSite.</p><p><a href="${link}" style="display:inline-block;background:#17171A;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">Tacka ja till inbjudan</a></p><p style="color:#6B6A66;font-size:13px">Länken gäller i 14 dagar. Du loggar in, eller skapar ett konto med den här e-postadressen. Om du inte väntade dig det här mejlet kan du bortse från det.</p>`;
  const sent = await sendEmail({ to: email, subject, html, text, replyTo: owner?.email || undefined });

  return NextResponse.json({ ok: true, mailed: sent.sent, link: sent.sent ? undefined : link });
}

export const GET = withErrorLog("GET /api/account/members", GET_handler);
export const POST = withErrorLog("POST /api/account/members", POST_handler);
