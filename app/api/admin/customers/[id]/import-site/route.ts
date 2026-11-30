import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/supabase/requireRole";
import { logActivity } from "@/lib/supabase/activityLog";
import { withErrorLog } from "@/lib/errorLog";

// Flyttar en sajt från ett annat konto (t.ex. ett testkonto) till den här
// kunden. Två steg: action "list" visar kontots sajter, action "move"
// byter ägare på sajten (och på det som hör till den) och KOPIERAR kontots
// uppladdade bilder till kundens egen mapp. Originalbilderna ligger kvar så
// att sajtens befintliga bildadresser fortsätter fungera.

async function listFolder(admin: ReturnType<typeof createAdminClient>, folder: string): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const { data, error } = await admin.storage.from("uploads").list(folder, { limit: 100, offset });
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    for (const f of data) if (f.name && f.id) names.push(f.name); // mappar saknar id
    if (data.length < 100) break;
  }
  return names;
}

async function copyImages(admin: ReturnType<typeof createAdminClient>, fromId: string, toId: string) {
  let copied = 0;
  let skipped = 0;
  let failed = 0;
  try {
    const have = new Set(await listFolder(admin, toId));
    for (const name of await listFolder(admin, fromId)) {
      if (have.has(name)) {
        skipped++;
        continue;
      }
      const { error } = await admin.storage.from("uploads").copy(`${fromId}/${name}`, `${toId}/${name}`);
      if (error) failed++;
      else copied++;
    }
  } catch (e: any) {
    failed++;
    console.warn("[import-site] bildkopiering:", e?.message || e);
  }
  return { copied, skipped, failed };
}

async function POST_handler(request: Request, { params }: { params: { id: string } }) {
  const check = await requireRole(["admin", "superadmin"]);
  if (check.error) return check.error;

  const body = await request.json().catch(() => ({}));
  const action = body?.action === "move" ? "move" : body?.action === "images" ? "images" : "list";
  const fromEmail = typeof body?.fromEmail === "string" ? body.fromEmail.trim().toLowerCase() : "";
  if (!fromEmail) return NextResponse.json({ error: "Ange e-postadressen till kontot sajten ligger på." }, { status: 400 });

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("id, email, full_name").eq("id", params.id).single();
  if (!target) return NextResponse.json({ error: "Hittar inte kunden." }, { status: 404 });
  const { data: source } = await admin.from("profiles").select("id, email").ilike("email", fromEmail).maybeSingle();
  if (!source) return NextResponse.json({ error: "Hittar inget konto med den e-postadressen." }, { status: 404 });
  if (source.id === target.id) return NextResponse.json({ error: "Det är samma konto." }, { status: 400 });

  if (action === "images") {
    const r = await copyImages(admin, source.id, target.id);
    await logActivity(admin, {
      actorId: check.user.id,
      actorName: check.actorName,
      action: `kopierade bilder från ${source.email}`,
      targetType: "customer",
      targetId: target.id,
      targetLabel: target.full_name || target.email || target.id,
    });
    return NextResponse.json({ ok: true, ...r });
  }

  if (action === "list") {
    const { data: sites } = await admin
      .from("sites")
      .select("id, name, status, created_at")
      .eq("owner_id", source.id)
      .order("created_at", { ascending: true });
    return NextResponse.json({ sites: sites ?? [] });
  }

  const siteId = typeof body?.siteId === "string" ? body.siteId : "";
  const { data: site } = await admin.from("sites").select("id, name, status").eq("id", siteId).eq("owner_id", source.id).maybeSingle();
  if (!site) return NextResponse.json({ error: "Sajten ligger inte på det kontot." }, { status: 404 });

  if (site.status === "live") {
    const { data: liveAlready } = await admin.from("sites").select("id").eq("owner_id", target.id).eq("status", "live").limit(1);
    if (liveAlready && liveAlready.length > 0) {
      return NextResponse.json({ error: "Kunden har redan en publicerad sajt. Sajten flyttades inte." }, { status: 409 });
    }
  }

  // 1. Byt ägare på sajten och det som hör till den
  const upd = await admin.from("sites").update({ owner_id: target.id }).eq("id", site.id);
  if (upd.error) return NextResponse.json({ error: upd.error.message }, { status: 500 });
  for (const table of ["site_assets", "share_links", "site_versions"]) {
    const r = await admin.from(table).update({ owner_id: target.id }).eq("site_id", site.id);
    if (r.error) console.warn(`[import-site] ${table}:`, r.error.message);
  }

  const { copied, skipped, failed } = await copyImages(admin, source.id, target.id);

  await logActivity(admin, {
    actorId: check.user.id,
    actorName: check.actorName,
    action: `flyttade in sajten "${site.name}" från ${source.email}`,
    targetType: "customer",
    targetId: target.id,
    targetLabel: target.full_name || target.email || target.id,
  });

  return NextResponse.json({ ok: true, siteName: site.name, copied, skipped, failed });
}

export const POST = withErrorLog("POST /api/admin/customers/[id]/import-site", POST_handler);
