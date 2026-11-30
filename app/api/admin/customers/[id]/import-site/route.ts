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

// Vilka av filerna i en lista som sajterna faktiskt använder (namnet finns i
// sajtens innehåll, logga/huvudbild eller uppladdade filer).
async function referencedNames(admin: ReturnType<typeof createAdminClient>, ownerId: string, names: string[]): Promise<Set<string>> {
  const { data: sites } = await admin
    .from("sites")
    .select("id, content, logo_url, hero_image_url, inspiration_image_urls")
    .eq("owner_id", ownerId);
  const ids = (sites ?? []).map((x: any) => x.id);
  let blob = JSON.stringify(sites ?? []);
  if (ids.length) {
    const { data: assets } = await admin.from("site_assets").select("file_url, file_name").in("site_id", ids);
    blob += JSON.stringify(assets ?? []);
  }
  const used = new Set<string>();
  for (const n of names) if (blob.includes(n) || blob.includes(encodeURIComponent(n))) used.add(n);
  return used;
}

async function copyImages(admin: ReturnType<typeof createAdminClient>, fromId: string, toId: string, onlyUsed = false) {
  let copied = 0;
  let skipped = 0;
  let failed = 0;
  try {
    const have = new Set(await listFolder(admin, toId));
    let names = await listFolder(admin, fromId);
    if (onlyUsed) {
      const used = await referencedNames(admin, toId, names);
      names = names.filter((n) => used.has(n));
    }
    for (const name of names) {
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
  const action = body?.action === "move" ? "move" : body?.action === "images" ? "images" : body?.action === "cleanup" ? "cleanup" : "list";
  const fromEmail = typeof body?.fromEmail === "string" ? body.fromEmail.trim().toLowerCase() : "";
  if (!fromEmail) return NextResponse.json({ error: "Ange e-postadressen till kontot sajten ligger på." }, { status: 400 });

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("id, email, full_name").eq("id", params.id).single();
  if (!target) return NextResponse.json({ error: "Hittar inte kunden." }, { status: 404 });
  const { data: source } = await admin.from("profiles").select("id, email").ilike("email", fromEmail).maybeSingle();
  if (!source) return NextResponse.json({ error: "Hittar inget konto med den e-postadressen." }, { status: 404 });
  if (source.id === target.id) return NextResponse.json({ error: "Det är samma konto." }, { status: 400 });

  if (action === "cleanup") {
    // Kopior i kundens mapp som också finns i källkontots mapp men som kundens
    // sajter inte använder. Filer kunden laddat upp själv (finns inte i
    // källmappen) rörs inte.
    const theirs = await listFolder(admin, target.id);
    const src = new Set(await listFolder(admin, source.id));
    const copies = theirs.filter((n) => src.has(n));
    const used = await referencedNames(admin, target.id, copies);
    const unused = copies.filter((n) => !used.has(n));
    if (body?.confirm !== true) return NextResponse.json({ ok: true, dryRun: true, toDelete: unused.length, keep: copies.length - unused.length });
    let deleted = 0;
    for (let i = 0; i < unused.length; i += 50) {
      const chunk = unused.slice(i, i + 50).map((n) => `${target.id}/${n}`);
      const { error } = await admin.storage.from("uploads").remove(chunk);
      if (!error) deleted += chunk.length;
    }
    await logActivity(admin, {
      actorId: check.user.id,
      actorName: check.actorName,
      action: `rensade ${deleted} kopierade bilder (från ${source.email})`,
      targetType: "customer",
      targetId: target.id,
      targetLabel: target.full_name || target.email || target.id,
    });
    return NextResponse.json({ ok: true, deleted, failed: unused.length - deleted });
  }

  if (action === "images") {
    const r = await copyImages(admin, source.id, target.id, true);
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

  const { copied, skipped, failed } = await copyImages(admin, source.id, target.id, true);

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
