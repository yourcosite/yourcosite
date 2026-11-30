import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withErrorLog } from "@/lib/errorLog";

// Tar emot en inbjudan. Den inloggade användarens e-postadress måste vara
// samma som den inbjudan skickades till.
async function POST_handler(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Logga in först." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.json({ error: "Ogiltig inbjudan." }, { status: 400 });

  const admin = createAdminClient();
  const { data: inv } = await admin.from("account_invites").select("*").eq("token", token).maybeSingle();
  if (!inv || inv.accepted_at || new Date(inv.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Inbjudan har gått ut eller redan använts. Be om en ny." }, { status: 410 });
  }
  if ((user.email || "").toLowerCase() !== inv.email.toLowerCase()) {
    return NextResponse.json({ error: `Inbjudan gäller ${inv.email}. Du är inloggad som ${user.email}.` }, { status: 403 });
  }
  if (inv.owner_id === user.id) return NextResponse.json({ error: "Du äger redan det här kontot." }, { status: 400 });

  const { error } = await admin
    .from("account_members")
    .upsert({ owner_id: inv.owner_id, user_id: user.id, role: inv.role }, { onConflict: "owner_id,user_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await admin.from("account_invites").update({ accepted_at: new Date().toISOString() }).eq("id", inv.id);
  return NextResponse.json({ ok: true });
}

export const POST = withErrorLog("POST /api/account/members/accept", POST_handler);
