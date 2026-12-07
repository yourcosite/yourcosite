import { saveSiteVersion } from "@/lib/siteVersions";
import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isValidSiteContent, type SiteContent } from "@/lib/contentModel";
import { getCurrentPublishedSite } from "@/lib/supabase/currentSite";
import { withErrorLog } from "@/lib/errorLog";

// Luftigare eller tätare på EN sektion via knapparna i redigeraren (utan AI).
export const dynamic = "force-dynamic";

async function POST_handler(request: Request) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Inte inloggad.") }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const isToggleOpen = ["first", "none", "all"].includes(body.openState);
  // Egen bakgrundsfärg på sektionen: "#RRGGBB", eller null för att ta bort den.
  const isBg = "bgColor" in body && (body.bgColor === null || (typeof body.bgColor === "string" && /^#[0-9a-f]{6}$/i.test(body.bgColor)));
  if (typeof body.pagePath !== "string" || typeof body.sectionId !== "string" || (!isToggleOpen && !isBg && !["compact", "airy", "normal"].includes(body.spacing))) {
    return NextResponse.json({ error: t("Det gick inte att avgöra vilken layout som ska användas.") }, { status: 400 });
  }

  const site = await getCurrentPublishedSite(supabase, user.id, typeof body.siteId === "string" ? body.siteId : null);
  if (site) await saveSiteVersion(supabase, site as any, "edit-section-style");
  if (!site || !isValidSiteContent(site.content)) {
    return NextResponse.json({ error: t("Hittade ingen sajt.") }, { status: 400 });
  }
  const content: SiteContent = JSON.parse(JSON.stringify(site.content));
  const section = content.pages.find((p) => p.path === body.pagePath)?.sections.find((s) => s.id === body.sectionId) as any;
  if (!section || section.type === "hero") {
    return NextResponse.json({ error: t("Hittade inte sektionen på sidan.") }, { status: 400 });
  }
  if (isBg) {
    if (body.bgColor === null) delete section.bgColor;
    else section.bgColor = body.bgColor.toUpperCase();
  } else if (isToggleOpen) {
    if (section.type !== "toggle") return NextResponse.json({ error: t("Hittade inte sektionen på sidan.") }, { status: 400 });
    if (body.openState === "first") delete section.openState;
    else section.openState = body.openState;
  } else if (body.spacing === "normal") delete section.spacing;
  else section.spacing = body.spacing;
  if (!isValidSiteContent(content)) return NextResponse.json({ error: t("Ändringen blev ogiltig.") }, { status: 400 });

  const { error } = await supabase.from("sites").update({ content }).eq("id", site.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ content });
}

export const POST = withErrorLog("POST /api/sites/edit-section-style", POST_handler);
