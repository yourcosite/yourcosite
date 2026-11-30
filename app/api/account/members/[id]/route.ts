import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withErrorLog } from "@/lib/errorLog";
import { canAdmin, roleIn } from "@/lib/accountAccess";

// Ändra roll på en medlem (PATCH), ta bort en medlem eller lämna kontot
// (DELETE), eller dra tillbaka en inbjudan (DELETE med ?invite=1).
async function PATCH_handler(request: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inte inloggad." }, { status: 401 });
  const admin = createAdminClient();
  const { data: m } = await admin.from("account_members").select("id, owner_id, user_id").eq("id", params.id).maybeSingle();
  if (!m) return NextResponse.json({ error: "Hittar inte användaren." }, { status: 404 });
  if (!canAdmin(await roleIn(supabase, user.id, m.owner_id))) return NextResponse.json({ error: "Bara ägaren och administratörer kan ändra roller." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const role = body.role === "admin" ? "admin" : body.role === "editor" ? "editor" : null;
  if (!role) return NextResponse.json({ error: "Ogiltig roll." }, { status: 400 });
  const { error } = await admin.from("account_members").update({ role }).eq("id", m.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

async function DELETE_handler(request: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inte inloggad." }, { status: 401 });
  const admin = createAdminClient();

  if (new URL(request.url).searchParams.get("invite") === "1") {
    const { data: inv } = await admin.from("account_invites").select("id, owner_id").eq("id", params.id).maybeSingle();
    if (!inv) return NextResponse.json({ error: "Hittar inte inbjudan." }, { status: 404 });
    if (!canAdmin(await roleIn(supabase, user.id, inv.owner_id))) return NextResponse.json({ error: "Saknar behörighet." }, { status: 403 });
    await admin.from("account_invites").delete().eq("id", inv.id);
    return NextResponse.json({ ok: true });
  }

  const { data: m } = await admin.from("account_members").select("id, owner_id, user_id").eq("id", params.id).maybeSingle();
  if (!m) return NextResponse.json({ error: "Hittar inte användaren." }, { status: 404 });
  const leavingSelf = m.user_id === user.id;
  if (!leavingSelf && !canAdmin(await roleIn(supabase, user.id, m.owner_id))) {
    return NextResponse.json({ error: "Bara ägaren och administratörer kan ta bort användare." }, { status: 403 });
  }
  await admin.from("account_members").delete().eq("id", m.id);
  return NextResponse.json({ ok: true });
}

export const PATCH = withErrorLog("PATCH /api/account/members/[id]", PATCH_handler);
export const DELETE = withErrorLog("DELETE /api/account/members/[id]", DELETE_handler);
