import { saveSiteVersion } from "@/lib/siteVersions";
import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { HEADER_BUTTON_LAYOUTS, isValidSiteContent, type SiteContent } from "@/lib/contentModel";
import { getCurrentPublishedSite } from "@/lib/supabase/currentSite";
import { setFieldText, setLinkValue, isAllowedLink, setStat, statIndex, HEADER_SECTION_ID } from "@/lib/fieldPath";
import { withErrorLog } from "@/lib/errorLog";

// Manuell textredigering i chattredigeraren: kunden skriver om en enskild
// text själv. Inget går via AI:n.
export const dynamic = "force-dynamic";

async function POST_handler(request: Request) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Inte inloggad.") }, { status: 401 });

  const body = await request.json();
  const siteId = typeof body.siteId === "string" ? body.siteId : null;
  const sel = body.selection;
  const isStat = !!sel && typeof sel.field === "string" && statIndex(sel.field) !== null;
  // Nyckeltal har två delar (siffra och text under) i stället för en text.
  const statValue = typeof body.statValue === "string" ? body.statValue : null;
  const statLabel = typeof body.statLabel === "string" ? body.statLabel : null;
  const text = isStat ? "" : typeof body.text === "string" ? body.text : null;
  const isLink = body.kind === "link";
  if (isStat && (statValue === null || statLabel === null || !statValue.trim() || statValue.length > 40 || statLabel.length > 120)) {
    return NextResponse.json({ error: t("Nyckeltalet saknar siffra eller är för långt.") }, { status: 400 });
  }
  if (text === null || text.length > 5000) {
    return NextResponse.json({ error: t("Texten saknas eller är för lång.") }, { status: 400 });
  }
  if (!sel || typeof sel.pagePath !== "string" || typeof sel.sectionId !== "string" || typeof sel.field !== "string") {
    return NextResponse.json({ error: t("Det gick inte att avgöra vilken text som ska ändras.") }, { status: 400 });
  }

  const site = await getCurrentPublishedSite(supabase, user.id, siteId);
  if (site) await saveSiteVersion(supabase, site as any, "edit-text");
  if (!site || !isValidSiteContent(site.content)) {
    return NextResponse.json({ error: t("Hittade ingen sajt.") }, { status: 400 });
  }

  const content: SiteContent = JSON.parse(JSON.stringify(site.content));

  // Knappen i menyn: text och länk sparas i theme.headerCta.
  if (sel.sectionId === HEADER_SECTION_ID) {
    const cta: NonNullable<SiteContent["theme"]["headerCta"]> = { ...(content.theme.headerCta ?? {}) };
    delete cta.off;
    if (isLink) {
      const value = text.trim();
      if (!isAllowedLink(value, content.pages.map((p) => p.path))) {
        return NextResponse.json({ error: t("Länken måste vara en sida på sajten eller börja med https://.") }, { status: 400 });
      }
      if (value) {
        cta.path = value;
        if (typeof body.newTab === "boolean") cta.newTab = body.newTab;
      } else {
        delete cta.path;
        delete cta.newTab;
      }
    } else {
      const label = text.trim();
      if (label.length > 30) return NextResponse.json({ error: t("Knapptexten får vara högst 30 tecken.") }, { status: 400 });
      if (label) cta.label = label;
      else delete cta.label;
    }
    if (Object.keys(cta).length) content.theme.headerCta = cta;
    else delete content.theme.headerCta;
    // En menyknapp syns bara i header-stilar med knapp.
    const lay = content.theme.headerLayout;
    if (!(HEADER_BUTTON_LAYOUTS as readonly string[]).includes(lay ?? "left")) {
      content.theme.headerLayout = lay === "split" ? "split-button" : lay === "centered-stacked" ? "centered-button" : "left-button";
    }
    if (!isValidSiteContent(content)) return NextResponse.json({ error: t("Ändringen blev ogiltig.") }, { status: 400 });
    const { error: hErr } = await supabase.from("sites").update({ content }).eq("id", site.id);
    if (hErr) return NextResponse.json({ error: hErr.message }, { status: 500 });
    return NextResponse.json({ content });
  }

  const page = content.pages.find((p) => p.path === sel.pagePath);
  const section = page?.sections.find((s) => s.id === sel.sectionId) as any;
  if (!section) return NextResponse.json({ error: t("Hittade inte texten på sidan.") }, { status: 400 });
  if (isLink) {
    const value = text.trim();
    if (!isAllowedLink(value, content.pages.map((p) => p.path))) {
      return NextResponse.json({ error: t("Länken måste vara en sida på sajten eller börja med https://.") }, { status: 400 });
    }
    if (!setLinkValue(section, sel.field, value, typeof body.newTab === "boolean" ? body.newTab : undefined)) {
      return NextResponse.json({ error: t("Det går inte att ändra länken här.") }, { status: 400 });
    }
  } else if (isStat) {
    if (!setStat(section, sel.field, statValue as string, statLabel as string)) {
      return NextResponse.json({ error: t("Hittade inte nyckeltalet.") }, { status: 400 });
    }
  } else if (!setFieldText(section, sel.field, text)) {
    return NextResponse.json({ error: t("Den här texten går inte att ändra för hand.") }, { status: 400 });
  }
  if (!isValidSiteContent(content)) {
    return NextResponse.json({ error: t("Ändringen blev ogiltig.") }, { status: 400 });
  }

  const { error } = await supabase.from("sites").update({ content }).eq("id", site.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ content });
}

export const POST = withErrorLog("POST /api/sites/edit-text", POST_handler);
