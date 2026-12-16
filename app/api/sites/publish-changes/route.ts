import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidSiteContent } from "@/lib/contentModel";
import { withErrorLog } from "@/lib/errorLog";
import { actingOwnerIds, canAdmin, roleIn } from "@/lib/accountAccess";
import { saveSiteVersion } from "@/lib/siteVersions";
import { hasUnpublishedChanges } from "@/lib/publicContent";

// Utkast och publicera för en redan publicerad sajt:
//   action "publish": gör arbetskopian (content) till den live-versionen.
//   action "discard": kastar ändringarna och går tillbaka till live-versionen.
//   action "mode" + mode "direct"|"draft": byter hur sajten publiceras.
// Att publicera räknas aldrig som en ändring (det är redigeringarna som räknas).
async function POST_handler(request: Request) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Inte inloggad.") }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const siteId = typeof body.siteId === "string" ? body.siteId : "";
  const action = body.action;
  if (!siteId || !["publish", "discard", "mode"].includes(action)) return NextResponse.json({ error: t("Något gick fel.") }, { status: 400 });

  const { data: site } = await supabase.from("sites").select("*").eq("id", siteId).in("owner_id", await actingOwnerIds(supabase, user.id)).maybeSingle();
  if (!site) return NextResponse.json({ error: t("Hittade inte sajten.") }, { status: 404 });
  if (!canAdmin(await roleIn(supabase, user.id, site.owner_id))) {
    return NextResponse.json({ error: t("Bara kontots ägare och administratörer kan publicera eller ta ner sajten.") }, { status: 403 });
  }
  if (site.status === "pausad") return NextResponse.json({ error: t("Sajten är pausad. Kontakta oss så hjälper vi dig.") }, { status: 403 });
  if (!("publish_mode" in site)) {
    return NextResponse.json({ error: "Databasen saknar kolumnerna för utkast (kör supabase/utkast-publicera.sql)." }, { status: 500 });
  }
  if (!isValidSiteContent(site.content)) return NextResponse.json({ error: t("Sajten är inte färdigbyggd ännu.") }, { status: 400 });

  const admin = createAdminClient();

  if (action === "mode") {
    const mode = body.mode === "draft" ? "draft" : "direct";
    if (mode === (site.publish_mode === "draft" ? "draft" : "direct")) return NextResponse.json({ ok: true, publish_mode: mode, live_content: site.live_content ?? null });
    // Till utkastläge: det som syns nu är live-versionen. Till direktläge: allt i arbetskopian går live.
    const live_content = mode === "draft" ? (site.status === "live" ? (site.live_content && site.publish_mode === "draft" ? site.live_content : site.content) : null) : null;
    const { error } = await admin.from("sites").update({ publish_mode: mode, live_content }).eq("id", site.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, publish_mode: mode, live_content });
  }

  if (site.publish_mode !== "draft") return NextResponse.json({ error: t("Sajten publiceras direkt, det finns inget utkast.") }, { status: 400 });
  if (site.status !== "live") return NextResponse.json({ error: t("Sajten är inte publicerad än.") }, { status: 400 });

  if (action === "publish") {
    const { error } = await admin.from("sites").update({ live_content: site.content }).eq("id", site.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    // Spara också som en version, så att man kan gå tillbaka till exakt det som publicerades.
    await saveSiteVersion(admin, { id: site.id, owner_id: site.owner_id, content: site.content }, "publicerad");
    return NextResponse.json({ ok: true, live_content: site.content });
  }

  // discard
  if (!isValidSiteContent(site.live_content)) return NextResponse.json({ error: t("Det finns ingen publicerad version att gå tillbaka till.") }, { status: 400 });
  if (!hasUnpublishedChanges(site.content, site)) return NextResponse.json({ ok: true, content: site.content });
  await saveSiteVersion(admin, { id: site.id, owner_id: site.owner_id, content: site.content }, "kastade utkast");
  const restored = site.live_content;
  const { error } = await admin.from("sites").update({ content: restored, accent_color: restored.theme?.accentColor ?? site.accent_color, secondary_colors: restored.theme?.secondaryColors ?? site.secondary_colors }).eq("id", site.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, content: restored });
}

export const POST = withErrorLog("POST /api/sites/publish-changes", POST_handler);
