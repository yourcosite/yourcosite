import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isValidSiteContent, type SiteContent } from "@/lib/contentModel";
import { isSkinId } from "@/lib/skins";
import { THEME_VARIANTS } from "@/lib/themeVariants";
import { pageKind, pageOptions, withoutThemeLayouts } from "@/lib/pageVariants";
import { campaignTemplateById } from "@/lib/campaignPages";
import { withErrorLog } from "@/lib/errorLog";
import { actingOwnerIds } from "@/lib/accountAccess";

// Sparar kundens val i "välj sida för sida": grundstil (id ur
// lib/themeVariants.ts), ett alternativ per sida och en valfri kampanjsida.
// Servern bygger om sidorna själv av id:n, så klienten skickar aldrig innehåll.
async function POST_handler(request: Request) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Inte inloggad.") }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const style = THEME_VARIANTS.find((v) => v.id === body.style);
  if (!style) return NextResponse.json({ error: t("Välj en grundstil först.") }, { status: 400 });
  const picks: Record<string, string> = body.pages && typeof body.pages === "object" ? body.pages : {};

  const { data: site, error: siteError } = await supabase
    .from("sites")
    .select("id, content")
    .in("owner_id", await actingOwnerIds(supabase, user.id))
    .not("content", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (siteError || !site || !isValidSiteContent(site.content)) {
    return NextResponse.json({ error: t("Hittade ingen genererad sajt.") }, { status: 400 });
  }

  // Grundstilen: samma fält som choose-look sätter, men utan layoutfälten för
  // startsidans första sektioner. Layouterna skrivs i sektionerna nedan.
  let content: SiteContent = withoutThemeLayouts(JSON.parse(JSON.stringify(site.content)));
  content.theme.font = style.font;
  content.theme.backgroundMode = style.backgroundMode;
  content.theme.buttonStyle = style.buttonStyle;
  content.theme.headerLayout = style.headerLayout;
  if (isSkinId(style.skin)) content.theme.skin = style.skin;
  else delete content.theme.skin;

  const recorded: Record<string, { kind: string; option: string }> = {};
  for (const page of content.pages.slice()) {
    const wanted = picks[page.path];
    if (typeof wanted !== "string") continue;
    const options = pageOptions(content, page.path, style);
    const chosen = options.find((o) => o.id === wanted) ?? options[0];
    if (!chosen) continue;
    content.pages = content.pages.map((p) => (p.path === page.path ? chosen.page : p));
    recorded[page.path] = { kind: pageKind(page), option: chosen.id };
  }

  const tpl = campaignTemplateById(body.campaign);
  if (tpl && !content.pages.some((p) => p.path === "/kampanj")) {
    content.pages = [...content.pages, tpl.build()];
  }

  content.onboardingPicks = { style: style.id, pages: recorded, ...(tpl ? { campaign: tpl.id } : {}) };
  if (!isValidSiteContent(content)) return NextResponse.json({ error: t("Ändringen blev ogiltig.") }, { status: 400 });

  const { error } = await supabase.from("sites").update({ content }).eq("id", site.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export const POST = withErrorLog("POST /api/sites/choose-pages", POST_handler);
