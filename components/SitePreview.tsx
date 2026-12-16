"use client";

import RescheduleBlock from "@/components/RescheduleBlock";
import CampaignSlot, { type CampaignRenderButton, type CampaignRenderLink } from "@/components/CampaignLayer";
import { imgProps } from "@/lib/imgSrc";
import { useT } from "@/components/I18nProvider";
import { msg } from "@/lib/i18n/config";
import SiteLanguageMenu, { type SiteLanguageLink } from "@/components/SiteLanguageMenu";
import { SiteLangProvider, useSiteT, useSiteLocale } from "@/components/SiteI18n";
import { useState, useEffect, useRef, useCallback, createContext, useContext, createElement, Fragment } from "react";
import Script from "next/script";
import { HEADER_BUTTON_LAYOUTS } from "@/lib/contentModel";
import type { FixtureItem, FixturesSection, MenuCategory, MenuItem, MenuSection, SiteContent, Section, SocialLink, BackgroundMode, ThemeFont, ButtonStyle, HeaderLayout, FooterLayout, LanguageStyle, HeroLayout, AboutLayout, GridLayout, GridItem, TeamItem, CtaLayout, ContactFormSection, BookingSection, PhotoCredit, SkinId } from "@/lib/contentModel";
import { SKINS } from "@/lib/skins";
import { topLevelPages, childPagesOf } from "@/lib/pageTree";
import { formatWhen } from "@/lib/booking";
import { creditsInUse, creditFromUrl } from "@/lib/stockPhotos";
import { buildEmbedDoc, parseTrustedScript } from "@/lib/embedDoc";
import { socialPlatformLabel, socialPlatformColor } from "@/lib/socialPlatforms";
import { SocialGlyph } from "@/lib/socialIcons";
import { GridIcon, iconsForItems } from "@/lib/gridIcons";
import { parseYouTubeId } from "@/lib/youtube";
import { parseSocialEmbed } from "@/lib/socialEmbed";
import { isArticleLive, type NewsArticle } from "@/lib/newsArticles";

// Varje stilvariant bygger en gradient-"bild" av kundens egna färger istället
// för ett grått platshållarfält. Så fort kunden laddar upp egna foton är det
// här exakt de ytor som byts ut (se lib/assignUploadedImages.ts) — vi lovar
// aldrig AI-genererade bilder, men layouten ska se stor och proffsig ut
// även innan fotona finns.
function artBackground(mode: BackgroundMode, accent: string, secondary: string[]) {
  const c2 = secondary[0] || accent;
  const c3 = secondary[1] || accent;
  if (mode === "dark") {
    return `radial-gradient(circle at 20% 20%, ${accent}33, transparent 55%), radial-gradient(circle at 80% 70%, ${c2}29, transparent 55%), linear-gradient(160deg, #17171A 0%, #221F1C 100%)`;
  }
  if (mode === "warm") {
    return `radial-gradient(circle at 15% 15%, ${accent}3d, transparent 55%), radial-gradient(circle at 85% 80%, ${c3}30, transparent 55%), linear-gradient(160deg, #FBF2EC 0%, #F0E0CF 100%)`;
  }
  return `radial-gradient(circle at 10% 10%, ${accent}35, transparent 55%), radial-gradient(circle at 90% 85%, ${c2}28, transparent 55%), linear-gradient(160deg, #FFFFFF 0%, #F3F2EE 100%)`;
}

// Kundens "Aurora"-referenskod bad uttryckligen om "tonade bakgrunder,
// allt behöver inte vara enfärgade" — en mjuk, riktad färgskiftning
// (kundens accentfärg vid låg opacitet, i ett diagonalt lager ovanpå den
// vanliga bas-färgen) istället för en helt platt palette.bg/bgAlt-yta.
// Generell hjälpfunktion (inte bara för "aurora"-varianten) så fler
// sektioner kan använda samma mjuka toning framöver utan att hitta på en
// ny lösning varje gång. `strong` ger en något tydligare toning — använd
// sparsamt, bara där referensen själv hade en synligt varmare/kallare yta
// (t.ex. en mörk sektion som ska kännas "djupare" än ren svart/grå).
function tonalBg(base: string, accent: string, strong = false) {
  return `linear-gradient(135deg, ${accent}${strong ? "22" : "12"} 0%, transparent 60%), ${base}`;
}

const PALETTES: Record<BackgroundMode, { bg: string; bgAlt: string; text: string; textDim: string; cardBg: string; cardBorder: string }> = {
  light: { bg: "#FFFFFF", bgAlt: "#F7F6F3", text: "#17171A", textDim: "#6E6C68", cardBg: "#FFFFFF", cardBorder: "#ECEAE6" },
  warm: { bg: "#FBF2EC", bgAlt: "#F3E6DA", text: "#3E2A1C", textDim: "#8A6F57", cardBg: "#FFFBF7", cardBorder: "#F0E3DA" },
  dark: { bg: "#17171A", bgAlt: "#1F1F23", text: "#F5F4F1", textDim: "#9E9C97", cardBg: "#232327", cardBorder: "#2E2E33" },
};

type Palette = (typeof PALETTES)[BackgroundMode];

// --- Fri hex-färg på en enskild sektion/ruta/knapp -------------------------
// Kundfeedback: när Millie bad ändra färg på BARA en sektion eller en ruta
// gick det bara att ändra hela sidans (backgroundMode) eller hela sajtens
// (theme.accentColor) färg — inte en enskild yta. lib/contentModel.ts's
// Section.bgColor/GridItem.bgColor/ctaColor-fält (se där) löser det, men till
// skillnad från PALETTES ovan är det en FRI hex-färg kunden/Millie valt, inte
// ett av de tre färdiga lägena — så text/kort/kantfärg måste räknas ut
// automatiskt här istället för att slås upp i en tabell, annars finns risk
// för text som inte går att läsa mot bakgrunden.
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// Färg i växlande ordning (accent, extrafärg 1, extrafärg 2) för punkter och
// ikoner. Är extrafärgen nästan lika ljus som bakgrunden syns inte punkten,
// så då används accentfärgen i stället.
function cycleHue(colors: (string | undefined)[], i: number, accent: string, bg: string): string {
  const c = colors[i % 3] || accent;
  const lum = (hex: string) => { const [r, g, b] = hexToRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  return Math.abs(lum(c) - lum(bg)) < 0.25 ? accent : c;
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    "#" +
    rgb
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// WCAG relativ luminans — avgör om bakgrunden räknas som "mörk" (vit text
// läsbar) eller "ljus" (svart text läsbar).
function relativeLuminance(rgb: [number, number, number]): number {
  const srgb = rgb
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

// Svart eller vit text mot en given hex-bakgrund — den enklaste byggstenen,
// använd direkt av knappar (se CtaPill nedan) som bara behöver EN textfärg,
// inte en hel uppsättning (kort/kant/dämpad text).
function textOn(bgHex: string): string {
  return relativeLuminance(hexToRgb(bgHex)) < 0.45 ? "#F5F4F1" : "#17171A";
}

// Bygger en FULL palette (samma form som PALETTES[mode] ovan) utifrån en fri
// hex-bakgrundsfärg — kort/kant/dämpad-textfärg skuggas/ljusas automatiskt
// från samma bas, istället för att vara fasta värden som i PALETTES.
function buildContrastPalette(bgHex: string): Palette {
  const bgRgb = hexToRgb(bgHex);
  const isDark = relativeLuminance(bgRgb) < 0.45;
  const shadeTowards: [number, number, number] = isDark ? [255, 255, 255] : [0, 0, 0];
  const textRgb: [number, number, number] = isDark ? [245, 244, 241] : [23, 23, 26];
  return {
    bg: bgHex,
    bgAlt: rgbToHex(mixRgb(bgRgb, shadeTowards, isDark ? 0.06 : 0.04)),
    text: rgbToHex(textRgb),
    textDim: rgbToHex(mixRgb(textRgb, bgRgb, 0.4)),
    cardBg: rgbToHex(mixRgb(bgRgb, shadeTowards, isDark ? 0.1 : 0.045)),
    cardBorder: rgbToHex(mixRgb(bgRgb, shadeTowards, isDark ? 0.2 : 0.1)),
  };
}

// Samma idé som buildContrastPalette, men för EN enskild ruta/kort inuti en
// sektion (GridItem.bgColor) — returnerar sektionens egen palette oförändrad
// när rutan inte har en egen färg, så anropsställena (grid-layouterna nedan)
// alltid kan använda resultatet rakt av utan att själva kolla om fältet
// finns.
function itemPalette(bgColor: string | undefined, basePalette: Palette): Palette {
  return bgColor ? buildContrastPalette(bgColor) : basePalette;
}

// Färdig inline-stil för en "ruta" (GridItem) med egen bgColor — kort med
// bakgrund, kant, rundade hörn och automatiskt uträknad textfärg. Används av
// grid-layouterna som INTE redan har en egen bild/kort-komposition (se
// SectionBlockInner nedan) — returnerar undefined när rutan inte har en egen
// färg, så normal (ofärgad) rendering är helt opåverkad.
function gridItemCardStyle(bgColor: string | undefined, basePalette: Palette): React.CSSProperties | undefined {
  if (!bgColor) return undefined;
  const ip = buildContrastPalette(bgColor);
  return {
    background: ip.cardBg,
    border: `1px solid ${ip.cardBorder}`,
    borderRadius: 16,
    padding: "20px 22px",
    color: ip.text,
  };
}

// Fast sökväg för kundens egen integritetspolicy (onboarding steg 5) — en
// "virtuell" sida som INTE finns i content.pages (AI:n väljer den aldrig)
// och därför heller inte dyker upp i huvudmenyn, bara länkad från
// sidfoten — precis som juridiska sidor brukar vara.
const PRIVACY_POLICY_PATH = "/integritetspolicy";

function formatMoney(amount: number, bcp47: string, currency: string): string {
  try {
    return new Intl.NumberFormat(bcp47, { style: "currency", currency, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

type SitePreviewProps = Parameters<typeof SitePreviewInner>[0] & {
  // Sajtens språk och valuta (sites.language / sites.currency). Styr allt
  // som besökaren ser av oss: cookiebanner, bokning, formulär, datum, pris.
  lang?: string | null;
  currency?: string | null;
};

// Bildtexter (alt) per bild-url, se SiteContent.imageAlts. Läses av ImageOrArt.
const ImageAltContext = createContext<Record<string, string> | undefined>(undefined);
// Bildform per bild-url (section.imageShape), se ImageOrArt.
const ImageShapeContext = createContext<Record<string, string> | undefined>(undefined);
type FocusPoint = { x: number; y: number; m?: { x: number; y: number } };
const ImageFocusContext = createContext<Record<string, FocusPoint> | undefined>(undefined);

// Adressen till en sida. basePath "/" betyder att sajten ligger på roten av en
// egen domän (inget prefix); annars är den ett prefix, t.ex. /s/namn.
export function siteHref(basePath: string, p: string): string {
  return basePath === "/" ? p : `${basePath}${p === "/" ? "" : p}`;
}

export default function SitePreview({ lang, currency, ...rest }: SitePreviewProps) {
  return (
    <SiteLangProvider lang={lang} currency={currency}>
      <ImageAltContext.Provider value={rest.content?.imageAlts}>
        <SitePreviewInner {...rest} />
      </ImageAltContext.Provider>
    </SiteLangProvider>
  );
}

function SitePreviewInner({
  content,
  siteName,
  siteId,
  bookingSiteId,
  bookingPreviewSiteId,
  fontOverride,
  backgroundModeOverride,
  buttonStyleOverride,
  headerLayoutOverride,
  heroLayoutOverride,
  aboutLayoutOverride,
  gridLayoutOverride,
  ctaLayoutOverride,
  skinOverride,
  activePath,
  cancelToken,
  basePath,
  languageLinks,
  onNavigate,
  privacyPolicyMode,
  privacyPolicyFileUrl,
  privacyPolicyText,
  newsArticles,
  previewArticle,
  editable,
  selectedImageKey,
  onSelectImage,
  selectedSectionKey,
  onSelectSection,
  selectedFieldKey,
  onSelectField,
  hideChrome,
}: {
  content: SiteContent;
  // Mallgalleriet visar bara själva sektionen, utan sajtens meny och sidfot.
  hideChrome?: boolean;
  siteName?: string;
  // Sajtens id i databasen — bara för vår egen, cookiefria besöksstatistik
  // (PageviewBeacon nedan). Valfri eftersom den bara ska skickas med från
  // den RIKTIGA, publikt nåbara renderingen (se basePath/showCookieBanner),
  // aldrig från /forslag-miniatyrerna eller chattredigerarens egen
  // förhandsvisning — annars skulle ägarens egna klick räknas som besök.
  siteId?: string;
  // Se SectionBlockInner: tillåter riktiga bokningar utan att övrig spårning/formulär sparas.
  bookingSiteId?: string;
  // Redigerarens förhandsvisning: visar sajtens RIKTIGA paket och lediga
  // tider (så ägaren ser det besökaren ser) men sparar ingen bokning.
  bookingPreviewSiteId?: string;
  fontOverride?: ThemeFont;
  backgroundModeOverride?: BackgroundMode;
  // Samma idé som ovan, för knappformen (pill/square/underline) — används
  // av /forslag-miniatyrerna så en stilvariant kan förhandsvisas innan
  // kunden valt den (se lib/themeVariants.ts).
  buttonStyleOverride?: ButtonStyle;
  // Samma idé, för headerns uppbyggnad (vänster/centrerad-staplad/delad) —
  // se lib/themeVariants.ts.
  headerLayoutOverride?: HeaderLayout;
  // Samma idé, men BARA för startsidans hero — se lib/themeVariants.ts och
  // "effectiveFirstSection" nedan. Undersidornas hero-layout (satt av AI:n
  // vid genereringen, se SUBPAGE_HERO_LAYOUT_POOL) påverkas aldrig av den
  // här — bara startsidans allra första sektion.
  heroLayoutOverride?: HeroLayout;
  // Samma idé som heroLayoutOverride, men för startsidans FÖRSTA
  // "about"/"grid"/"cta"-sektion (se SiteTheme.aboutLayout/gridLayout/
  // ctaLayout-kommentaren i lib/contentModel.ts för varför de tillkom —
  // kundfeedback: "exakt samma under hero på alla förslag"). Rör aldrig
  // undersidor, och bara den FÖRSTA sektionen av respektive typ.
  aboutLayoutOverride?: AboutLayout;
  gridLayoutOverride?: GridLayout;
  // Samma idé för skin (färg-/typografipaket, se lib/skins.ts) — null
  // betyder uttryckligen "inget skin" (de klassiska varianterna), till
  // skillnad från undefined som läser sajtens egna theme.skin.
  skinOverride?: SkinId | null;
  ctaLayoutOverride?: CtaLayout;
  // Vilken sida (content.pages[].path) som ska visas — default förstasidan.
  activePath?: string;
  // Kundens avbokningssida (länken i bokningsmejlet), visad i sajtens egen design.
  cancelToken?: string;
  // Satt när sidan ska gå att klicka runt på (se app/webbplats). Utan den
  // (t.ex. i /forslag-miniatyrerna) är menyn bara text, inte länkar, och
  // cookiebannern visas inte (se nedan).
  basePath?: string;
  // Språkvalen på en publicerad sajt med extra språk (huvudspråket först).
  // Saknas eller bara ett språk = ingen språkväljare i menyn.
  languageLinks?: SiteLanguageLink[];
  // Satt av chattredigeraren (/redigera) för sidbyte UTAN full
  // sidladdning (annars tappas chatt-historiken vid varje klick i menyn)
  // — se Header nedan.
  onNavigate?: (path: string) => void;
  // Kundens egen integritetspolicy, satt i onboarding steg 5. "uploaded"
  // länkar sidfoten direkt till filen (ny flik); "generated" renderas som
  // en egen sida på PRIVACY_POLICY_PATH utifrån den sparade texten.
  privacyPolicyMode?: "uploaded" | "generated" | null;
  privacyPolicyFileUrl?: string | null;
  privacyPolicyText?: string | null;
  // Kundens egna nyhetsartiklar (utkast + publicerade, se
  // lib/newsArticles.ts) — behövs för att rendera "newsList"-sektionen
  // och för att hitta rätt artikel när besökaren klickar sig in på en
  // egen läsvy (se newsDetailMatch nedan). Saknas den (t.ex. i
  // /forslag-miniatyrerna) visas "newsList"-sektionen bara tom.
  newsArticles?: NewsArticle[];
  // Visar just den här artikeln i läsvyn, även om den är ett utkast —
  // används av förhandsgranskningsfönstret i chattredigeraren.
  previewArticle?: NewsArticle;
  // Satt av chattredigeraren (/redigera) ENDAST — låter kunden klicka på
  // en bild i förhandsvisningen istället för att beskriva vilken bild de
  // menar i ord (se ImageOrArt/SectionBlock ovan). Aldrig satt från
  // /webbplats, /forhandsgranska, /forslag eller dashboard-miniatyrerna —
  // där ska en klick i förhandsvisningen aldrig göra något annat än det
  // den redan gör (navigera/inget).
  editable?: boolean;
  selectedImageKey?: string | null;
  onSelectImage?: (sel: { key: string; pagePath: string; sectionId: string; kind: "hero" | "gridItem" | "galleryItem"; itemIndex?: number; label: string }) => void;
  // Samma koncept som ovan, för att välja en HEL sektion (text) istället
  // för en enskild bild — se sectionLabel/SectionBlock nedan.
  selectedSectionKey?: string | null;
  onSelectSection?: (sel: { key: string; pagePath: string; sectionId: string; label: string }) => void;
  // Samma koncept igen, fast för ETT ENSKILT textfält (rubrik, brödtext,
  // ett citat …) — se Field/fieldSel ovan.
  selectedFieldKey?: string | null;
  onSelectField?: (sel: { key: string; pagePath: string; sectionId: string; field: string; label: string }) => void;
}) {
  const t = useT();
  const siteImages = siteImagePool(content);
  const isPrivacyPolicyPage =
    activePath === PRIVACY_POLICY_PATH && privacyPolicyMode === "generated" && !!privacyPolicyText;

  // En artikels egen läsvy ligger inte på en egen "sida" i content.pages —
  // det är EXAKT den sökväg som nyhetssidan själv har, plus "/<slug>" (se
  // NewsListSection i lib/contentModel.ts). Hittar vi en sida med en
  // "newsList"-sektion vars path är den direkta föräldern till activePath,
  // och en PUBLICERAD artikel med den slugen, visar vi artikeln istället
  // för sidans vanliga sektioner (se renderingen nedan).
  const newsDetailMatch = (() => {
    if (previewArticle) {
      const pg = content.pages.find((p) => p.sections.some((s) => s.type === "newsList")) || content.pages[0];
      return { page: pg, article: previewArticle };
    }
    if (!activePath || activePath === "/" || isPrivacyPolicyPage) return null;
    for (const p of content.pages) {
      if (!p.sections.some((s) => s.type === "newsList")) continue;
      const prefix = p.path === "/" ? "/" : `${p.path}/`;
      if (!activePath.startsWith(prefix)) continue;
      const slug = activePath.slice(prefix.length);
      if (!slug) continue;
      const article = (newsArticles || []).find((a) => a.slug === slug && isArticleLive(a));
      if (article) return { page: p, article };
    }
    return null;
  })();

  const rawPage = cancelToken
    ? { path: "/avboka", label: "Avboka", sections: [] }
    : isPrivacyPolicyPage
    ? { path: PRIVACY_POLICY_PATH, label: "Integritetspolicy", sections: [] }
    : newsDetailMatch
    ? newsDetailMatch.page
    : content.pages.find((p) => p.path === activePath) || content.pages[0];
  // Kontaktformulär med layout "split-map" har redan en egen karta. Finns
  // även en separat "map"-sektion på samma sida (äldre sajter, innan
  // lib/ensureImageSlots.ts dedupeMaps fanns) döljer vi den extra kartan
  // vid visning, och likaså en andra "map" — innehållet rörs inte.
  const page = (() => {
    const hasFormMap = rawPage.sections.some((s) => s.type === "contactForm" && (s as { layout?: string }).layout === "split-map");
    let seenMap = false;
    const filtered = rawPage.sections.filter((s) => {
      if (s.type !== "map") return true;
      if (hasFormMap || seenMap) return false;
      seenMap = true;
      return true;
    });
    return filtered.length === rawPage.sections.length ? rawPage : { ...rawPage, sections: filtered };
  })();
  const font = fontOverride ?? content.theme.font;
  // Prioritet: en uttrycklig förhandsvisnings-override (t.ex. /forslag, som
  // tvingar fram ett läge oavsett innehåll) vinner alltid. Annars används
  // sidans EGEN bakgrund om kunden bett om en annan bakgrund på just den
  // här sidan (SitePageContent.backgroundMode, se lib/contentModel.ts) —
  // annars sajtens vanliga tema, precis som innan det fältet fanns.
  const skinId = skinOverride !== undefined ? skinOverride : content.theme.skin;
  const skin = skinId ? SKINS[skinId] : undefined;
  // Ett skin tvingar sitt eget läge (ljust/mörkt) — det är hela poängen med
  // det — men en sida kan fortfarande be om ett annat läge (page.backgroundMode)
  // om kunden uttryckligen bett om det.
  const mode = backgroundModeOverride ?? page.backgroundMode ?? skin?.mode ?? content.theme.backgroundMode ?? "light";
  // Saknas den (sajter skapade innan knappform fanns) faller vi tillbaka på
  // "pill" — den ursprungliga, enda formen som fanns innan.
  const buttonShape = buttonStyleOverride ?? content.theme.buttonStyle ?? "pill";
  // Samma princip, för headerns uppbyggnad — se HeaderLayout i
  // lib/contentModel.ts och Header nedan.
  const headerLayout: HeaderLayout = headerLayoutOverride ?? content.theme.headerLayout ?? "left";
  // Knappen i menyn (bara header-stilarna med knapp): kundens val, annars
  // bokningssidan, annars kontaktsidan.
  const headerCta = (() => {
    if (!HEADER_BUTTON_LAYOUTS.includes(headerLayout) || content.theme.headerCta?.off) return null;
    const want = content.theme.headerCta;
    const hasType = (pg: SiteContent["pages"][number], types: string[]) => pg.sections.some((sec) => types.includes(sec.type));
    // Kunden kan låta knappen gå till en egen adress eller ett dokument (https).
    if (want?.path && /^https?:\/\/\S+$/i.test(want.path)) {
      let host = want.path;
      try { host = new URL(want.path).hostname.replace(/^www\./, ""); } catch { /* behåll adressen */ }
      return { path: want.path, label: want.label?.trim() || host, keepInMenu: true, style: want.style, color: want.color, newTab: want.newTab };
    }
    const target =
      (want?.path && content.pages.find((pg) => pg.path === want.path)) ||
      content.pages.find((pg) => hasType(pg, ["booking"])) ||
      content.pages.find((pg) => hasType(pg, ["contactForm", "contact"]) && pg.path !== "/");
    if (!target) return null;
    // Har kunden själv valt text eller sida för knappen ska sidan ÄVEN ligga
    // kvar som vanligt menyval (t.ex. knappen "Boka" och länken "Kontakt" till
    // samma sida). Bara den helautomatiska knappen tar bort dubbletten.
    const custom = !!(want?.path || want?.label?.trim());
    return { path: target.path, label: want?.label?.trim() || target.label, keepInMenu: custom && !want?.hideFromMenu, style: want?.style, color: want?.color, newTab: want?.newTab };
  })();
  const fontClass = font === "serif" ? "font-serif" : "font-sans";
  const accent = skin?.accent ? skin.accent(content.theme.accentColor) : content.theme.accentColor;
  const secondary = content.theme.secondaryColors || [];
  // Skinets palette gäller bara så länge sidan faktiskt visas i skinets eget
  // läge — ber kunden om en annan bakgrund på just en sida används det
  // vanliga färdiga läget istället (annars skulle sidans bakgrund se ut att
  // ignoreras).
  const palette = skin && mode === skin.mode ? skin.palette(content.theme.accentColor) : PALETTES[mode];

  // Startsidans "overlay-bottom"-hero är tänkt att vara en riktig, fullbred
  // "wow"-ingång — då låter vi menyn FLYTA transparent ovanpå bilden
  // (istället för en egen solid stapel ovanför) för ett intryck likt stora
  // hotell-/spa-sajter, med headline och CTA liggande direkt i fotot.
  // Startsidans hero ska kännas igen som en del av kundens valda "känsla"
  // (stilvariant) — varm/luftig/djärv har varsin karaktäristiska hero-typ
  // (se lib/themeVariants.ts). Det gäller BARA startsidans FÖRSTA sektion,
  // och bara när den faktiskt är en hero — undersidornas egna hero-layout
  // (AI-satt vid genereringen, för variation mellan undersidor) rör vi
  // aldrig. Vi klonar bara den ena sektionen (inte hela content) så
  // resten av sidan/sajten är orörd.
  const rawFirstSection = page.sections[0];
  const homeHeroLayout: HeroLayout | undefined =
    page.path === "/" && rawFirstSection?.type === "hero"
      ? heroLayoutOverride ?? content.theme.heroLayout
      : undefined;
  const firstSection =
    homeHeroLayout && rawFirstSection?.type === "hero"
      ? { ...rawFirstSection, layout: homeHeroLayout }
      : rawFirstSection;
  const heroOverriddenSections =
    homeHeroLayout && rawFirstSection?.type === "hero"
      ? [firstSection, ...page.sections.slice(1)]
      : page.sections;

  // Samma princip som hero-overriden ovan, men för startsidans FÖRSTA
  // "about"/"grid"/"cta"-sektion (se SiteTheme.aboutLayout m.fl. i
  // lib/contentModel.ts för bakgrunden). Varje typ hanteras oberoende —
  // en sajt kan ha t.ex. en "about" men ingen "cta" på förstasidan, då
  // rörs bara "about". Hittar funktionen ingen sektion av typen alls
  // (ovanligt, men möjligt) görs ingenting.
  const applyFirstSectionOverride = <T extends Section["type"]>(
    sections: Section[],
    type: T,
    override: string | undefined
  ): Section[] => {
    if (!override || page.path !== "/") return sections;
    const idx = sections.findIndex((s) => s.type === type);
    if (idx === -1) return sections;
    const target = sections[idx] as any;
    if (target.layout === override) return sections;
    const next = sections.slice();
    next[idx] = { ...target, layout: override };
    return next;
  };
  const pageSections = [
    ["about", aboutLayoutOverride ?? content.theme.aboutLayout] as const,
    ["grid", gridLayoutOverride ?? content.theme.gridLayout] as const,
    ["cta", ctaLayoutOverride ?? content.theme.ctaLayout] as const,
  ].reduce(
    (acc, [type, override]) => applyFirstSectionOverride(acc, type, override),
    heroOverriddenSections
  );
  const headerGlass = !!content.theme.headerGlass;
  const heroLay = firstSection?.type === "hero" ? firstSection.layout || "centered" : "";
  const overlayHeader =
    (page.path === "/" && heroLay === "overlay-bottom") ||
    (headerGlass && (heroLay === "overlay-bottom" || heroLay === "fade-bottom" || heroLay === "beam") && !!(firstSection as any)?.imageUrl);
  const restSections = overlayHeader ? pageSections.slice(1) : pageSections;

  // Sektionen direkt under hero fick annars ALLTID samma mekaniska
  // grå/vit-växling (jämnt/udda sektionsindex) — vilket i praktiken innebar
  // att nästan varje sajt fick exakt samma "hero, sen en grå ruta"-känsla
  // rakt av. Den här stabila (inte slumpad vid varje visning — den måste ge
  // samma resultat i chattredigeraren som på den publicerade sajten) men
  // per-SIDA varierande förskjutningen gör att ungefär hälften av
  // sidorna/sajterna istället får en vit (inte grå) sektion direkt efter
  // hero. Baseras på sidans path, inte sajtens övriga innehåll, så den
  // håller sig stabil även när Millie ändrar texten på sidan.
  let altSeed = 0;
  for (let i = 0; i < page.path.length; i++) altSeed = (altSeed * 31 + page.path.charCodeAt(i)) >>> 0;
  const altOffset = altSeed % 2;
  // Färgen på sektionen direkt efter första sektionen (samma regel som
  // SectionBlock använder för sin bakgrund) — hero fade-bottom tonar mot den.
  const nextAfterFirst = overlayHeader ? restSections[0] : restSections[1];
  const nextBgForHero: string | undefined = nextAfterFirst
    ? (nextAfterFirst as { bgColor?: string }).bgColor ?? ((1 + altOffset) % 2 === 1 ? palette.bgAlt : undefined)
    : undefined;

  // Cookiebannern ska synas automatiskt på en RIKTIG sajt (alla sidor,
  // besökaren klickar runt) men aldrig i de små, icke-interaktiva
  // /forslag-miniatyrerna (sex stycken på samma skärm samtidigt) — basePath
  // är satt precis när förhandsvisningen är den klickbara, "riktiga"
  // varianten (se app/webbplats), så den används som villkor här. Samma
  // villkor styr om Google Analytics/Meta Pixel och vår egen
  // besöksräkning över huvud taget kan bli aktuella (se nedan) — ingen
  // anledning att ladda in spårning i en miniatyr eller i kundens egen
  // redigeringsvy.
  const showCookieBanner = !!basePath;

  // Cookie-samtycket ägs här (inte i CookieBanner) eftersom
  // TrackingScripts nedan också behöver veta det — båda ska reagera
  // direkt när besökaren klickar "Alla cookies", utan omladdning.
  const [cookieChoice, setCookieChoice] = useState<"pending" | "necessary" | "all">("pending");
  useEffect(() => {
    if (!showCookieBanner) return;
    try {
      const saved = window.localStorage.getItem("yc_cookie_consent");
      if (saved === "all" || saved === "necessary") setCookieChoice(saved);
    } catch {
      // Privat läge/blockerad lagring — bannern visas då varje gång,
      // spårning förblir avstängd tills besökaren uttryckligen godkänner
      // den i just den här sessionen.
    }
  }, [showCookieBanner]);
  const decideCookies = (value: "all" | "necessary") => {
    try {
      window.localStorage.setItem("yc_cookie_consent", value);
    } catch {
      // Se kommentaren ovan — valet gäller då bara den här sidvisningen.
    }
    setCookieChoice(value);
    // Låter sektioner som bäddar in tredjepartsflöden (SocialFeedBlock) reagera direkt.
    try { window.dispatchEvent(new Event("yc-cookie-consent")); } catch {}
  };
  useEffect(() => {
    if (!showCookieBanner) return;
    const onChange = () => {
      try {
        const saved = window.localStorage.getItem("yc_cookie_consent");
        if (saved === "all" || saved === "necessary") setCookieChoice(saved);
      } catch {}
    };
    window.addEventListener("yc-cookie-consent", onChange);
    return () => window.removeEventListener("yc-cookie-consent", onChange);
  }, [showCookieBanner]);

  // Kampanjytor (lib/campaigns.ts): knappar och länkar följer sajtens knappstil
  // och sidnavigering.
  const campaignButton: CampaignRenderButton = (link, color, children) => (
    <CtaPill accent={accent} colorOverride={color} link={link || undefined} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} size="sm">
      {children}
    </CtaPill>
  );
  const campaignLink: CampaignRenderLink = (link, props, children) => (
    <CtaLink link={link} basePath={basePath} onNavigate={onNavigate} className={props.className ?? ""} style={props.style}>
      {children}
    </CtaLink>
  );
  const campaignProps = {
    // Bara på en riktig sajt eller i redigeraren, inte i miniatyrerna.
    campaigns: basePath || editable ? content.campaigns : undefined,
    pagePath: page.path,
    accent,
    editable: !!editable,
    renderButton: campaignButton,
    renderLink: campaignLink,
  };

  return (
    // "@container": gör att alla @3xl:-klasser nedan (ersätter de gamla
    // md:-klasserna) mäter mot DEN HÄR rutans egen bredd istället för hela
    // webbläsarfönstret. Annars gissade layouten fel i chattredigerarens
    // smalare förhandsvisningsruta (/redigera) — en bred/högupplöst skärm
    // kunde trigga "stor skärm"-layouten (höga hero-bilder, datormeny)
    // trots att rutan själv var mycket smalare än fönstret, vilket klippte
    // bilder hårt med object-cover och gav en "inzoomad", instängd känsla
    // istället för den tänkta breda, maffiga bilden. På den riktiga,
    // publika sajten (där rutan alltid är lika bred som fönstret) ger detta
    // exakt samma resultat som förut.
    <div
      className={`${fontClass} @container`}
      data-ycs-skin={skin ? skin.id : undefined}
      data-ycs-space={content.theme.sectionSpacing}
      style={{
        background: palette.bg,
        color: palette.text,
        // Enterslag i kundens texter blir radbrytningar (annars flyter allt ihop).
        whiteSpace: "pre-line",
        ...(skin
          ? ({
              "--ycs-hf": skin.headingFont,
              "--ycs-hw": skin.headingWeight,
              "--ycs-tr": skin.headingTracking,
              "--ycs-tt": skin.headingUppercase ? "uppercase" : "none",
              "--ycs-hs": skin.headingItalic ? "italic" : "normal",
              "--ycs-bf": skin.bodyFont || "inherit",
              ...(skin.bodyFont ? { fontFamily: skin.bodyFont } : {}),
            } as React.CSSProperties)
          : {}),
        // Rubrikskalan = skinnets egen skala x kundens justering (Millie,
        // "gör rubrikerna större"). Sätts även utan skin.
        ...(skin || content.theme.headingScale
          ? ({
              "--ycs-ts": (skin?.typeScale ?? 1) * (content.theme.headingScale ?? 1),
            } as React.CSSProperties)
          : {}),
      }}
    >
      {!hideChrome && <CampaignSlot slot="bar" {...campaignProps} />}
      <div className={overlayHeader ? "relative" : undefined}>
        {!hideChrome && (
        <Header
          siteName={siteName}
          logoUrl={content.logoUrl}
          logoBg={content.theme.logoBg}
          pages={content.pages}
          palette={palette}
          activePath={page.path}
          basePath={basePath}
          onNavigate={onNavigate}
          languageLinks={content.theme.languageStyle === "hidden" ? undefined : languageLinks}
          languageStyle={content.theme.languageStyle === "hidden" ? undefined : content.theme.languageStyle}
          overlay={overlayHeader}
          glass={headerGlass && overlayHeader}
          ctaEditable={editable}
          ctaSelected={selectedFieldKey === `${page.path}::header::cta`}
          onSelectCta={() => onSelectField?.({ key: `${page.path}::header::cta`, pagePath: page.path, sectionId: "__header__", field: "ctaLabel", label: "menyknappen" })}
          layout={headerLayout}
          cta={headerCta}
          accent={accent}
          buttonShape={buttonShape}
        />
        )}
        {overlayHeader && firstSection && (
          <div className={`contents ycs-blk${(firstSection as any).fadeBottom || (firstSection as any).fadeTop ? " ycs-fadewrap" : ""}`} data-ycs-align={firstSection.textAlign ?? content.theme.textAlign}>
          <SectionBlock
            section={firstSection}
            accent={accent}
            secondary={secondary}
            mode={mode}
            palette={palette}
            alt={false}
            socialLinks={content.socialLinks}
            buttonShape={buttonShape}
            heroEmphasis
            nextBg={nextBgForHero}
            siteImages={siteImages}
            basePath={basePath}
            siteId={siteId}
            bookingSiteId={bookingSiteId}
            bookingPreviewSiteId={bookingPreviewSiteId}
            onNavigate={onNavigate}
            pagePath={page.path}
            editable={editable}
            selectedImageKey={selectedImageKey}
            onSelectImage={onSelectImage}
            selectedSectionKey={selectedSectionKey}
            onSelectSection={onSelectSection}
            selectedFieldKey={selectedFieldKey}
            onSelectField={onSelectField}
          />
          {(firstSection as any).fadeTop && (
            <div
              aria-hidden="true"
              className="ycs-fade absolute inset-x-0 top-0 h-[140px] @3xl:h-[200px] pointer-events-none"
              style={{ background: `linear-gradient(0deg, transparent 0%, ${palette.bg} 100%)` }}
            />
          )}
          {(firstSection as any).fadeBottom && (
            <div
              aria-hidden="true"
              className="ycs-fade absolute inset-x-0 bottom-0 h-[140px] @3xl:h-[200px] pointer-events-none"
              style={{ background: `linear-gradient(180deg, transparent 0%, ${nextBgForHero ?? palette.bg} 100%)` }}
            />
          )}
          </div>
        )}
      </div>
      {!hideChrome && <CampaignSlot slot="top" {...campaignProps} />}
      {cancelToken ? (
        <CancelBookingBlock token={cancelToken} palette={palette} accent={accent} shape={buttonShape} />
      ) : isPrivacyPolicyPage ? (
        <PrivacyPolicyBlock text={privacyPolicyText!} palette={palette} />
      ) : newsDetailMatch ? (
        <NewsArticleDetail
          article={newsDetailMatch.article}
          listPath={newsDetailMatch.page.path}
          palette={palette}
          basePath={basePath}
          onNavigate={onNavigate}
        />
      ) : restSections.length === 0 ? (
        // En nyss skapad sida (via "Sidor" i redigeraren) har inget
        // innehåll än — precis som den tomma nyhetslistan (se newsList
        // nedan) visar vi en vänlig platshållartext istället för en helt
        // tom yta mellan header och sidfot, tills kunden bett Millie
        // fylla den.
        <div className="px-10 py-24 text-center" style={{ color: palette.textDim }}>
          <p className="text-[14.5px]">{t("Den här sidan har inget innehåll än — berätta för Millie vad den ska handla om.")}</p>
        </div>
      ) : (
        restSections.map((section, i) => (
          <div
            key={section.id}
            style={(section as any).fadeBottom || (section as any).fadeTop ? { position: "relative" } : undefined}
            className={`${section.type === "hero" ? "ycs-blk" : "ycs-sec ycs-blk"}${(section as any).fadeBottom || (section as any).fadeTop ? " ycs-fadewrap" : ""}`}
            data-ycs-sp={section.type === "hero" ? undefined : section.spacing}
            data-ycs-align={section.textAlign ?? content.theme.textAlign}
          >
          <SectionBlock
            section={section}
            accent={accent}
            secondary={secondary}
            mode={mode}
            palette={palette}
            alt={((overlayHeader ? i + 1 : i) + altOffset) % 2 === 1}
            socialLinks={content.socialLinks}
            buttonShape={buttonShape}
            // Startsidans första sektion är besökarens allra första intryck —
            // ska kännas som en "wow"-ingång. Gäller bara hero överst på "/".
            heroEmphasis={!overlayHeader && page.path === "/" && i === 0}
            nextBg={i === 0 && !overlayHeader ? nextBgForHero : undefined}
            siteImages={siteImages}
            basePath={basePath}
            siteId={siteId}
            bookingSiteId={bookingSiteId}
            bookingPreviewSiteId={bookingPreviewSiteId}
            onNavigate={onNavigate}
            pagePath={page.path}
            editable={editable}
            selectedImageKey={selectedImageKey}
            onSelectImage={onSelectImage}
            selectedSectionKey={selectedSectionKey}
            onSelectSection={onSelectSection}
            selectedFieldKey={selectedFieldKey}
            onSelectField={onSelectField}
            newsArticles={newsArticles}
          />
          {(section as any).fadeTop && (() => {
            const pv = i > 0 ? restSections[i - 1] : undefined;
            const pvIdx = (overlayHeader ? i + 1 : i) - 1;
            const pvAlt = (pvIdx + altOffset) % 2 === 1;
            const from = pv ? ((pv as { bgColor?: string }).bgColor ?? (pvAlt ? palette.bgAlt : palette.bg)) : palette.bg;
            return (
              <div
                aria-hidden="true"
                className="ycs-fade absolute inset-x-0 top-0 h-[120px] @3xl:h-[160px] pointer-events-none"
                style={{ background: `linear-gradient(0deg, transparent 0%, ${from} 100%)` }}
              />
            );
          })()}
          {(section as any).fadeBottom && (() => {
            const nx = restSections[i + 1];
            const nxAlt = (((overlayHeader ? i + 1 : i) + 1) + altOffset) % 2 === 1;
            const to = nx ? ((nx as { bgColor?: string }).bgColor ?? (nxAlt ? palette.bgAlt : palette.bg)) : palette.bg;
            return (
              <div
                aria-hidden="true"
                className="ycs-fade absolute inset-x-0 bottom-0 h-[120px] @3xl:h-[160px] pointer-events-none"
                style={{ background: `linear-gradient(180deg, transparent 0%, ${to} 100%)` }}
              />
            );
          })()}
          </div>
        ))
      )}
      {!hideChrome && <CampaignSlot slot="bottom" {...campaignProps} />}
      {!hideChrome && (
      <Footer
        siteName={content.footerName || siteName}
        logoUrl={content.logoUrl}
          logoBg={content.theme.logoBg}
        pages={content.pages}
        activePath={page.path}
        palette={palette}
        socialLinks={content.socialLinks}
        basePath={basePath}
        onNavigate={onNavigate}
        privacyPolicyMode={privacyPolicyMode}
        privacyPolicyFileUrl={privacyPolicyFileUrl}
        photoCredits={creditsInUse(content)}
        layout={content.theme.footerLayout}
        accent={accent}
      />
      )}
      {!hideChrome && <CampaignSlot slot="float" {...campaignProps} cookieOpen={showCookieBanner && cookieChoice === "pending"} />}
      {showCookieBanner && cookieChoice === "pending" && (
        <CookieBanner
          palette={palette}
          policyHref={
            privacyPolicyMode === "generated" && basePath
              ? siteHref(basePath, PRIVACY_POLICY_PATH)
              : privacyPolicyMode === "uploaded"
              ? privacyPolicyFileUrl || undefined
              : undefined
          }
          onDecide={decideCookies}
        />
      )}
      {showCookieBanner && cookieChoice === "all" && (
        <TrackingScripts gaMeasurementId={content.gaMeasurementId} metaPixelId={content.metaPixelId} />
      )}
      {showCookieBanner && siteId && <PageviewBeacon siteId={siteId} path={page.path} />}
    </div>
  );
}

// Minimal "markdown-lite"-rendering av den genererade policytexten (se
// lib/privacyPolicyTemplate.ts) — bara "## "-rubriker och
// tomrad-separerade stycken, det är allt mallen någonsin producerar.
// Kundens egen avbokningssida (länken i bokningsmejlet) i sajtens design:
// menyn, färgerna, typsnitten och sidfoten är sajtens egna.
function CancelBookingBlock({ token, palette, accent, shape = "pill" }: { token: string; palette: Palette; accent: string; shape?: ButtonStyle }) {
  const t = useSiteT();
  const { bcp47 } = useSiteLocale();
  const btn = ctaShapeProps(shape, accent, { textColor: palette.text });
  const [info, setInfo] = useState<{ packageName: string; startsAt: string; durationMin: number; status: string; siteName: string; timezone: string; locked?: boolean; minHours?: number; canReschedule?: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [moved, setMoved] = useState("");

  useEffect(() => {
    fetch(`/api/public/booking/cancel?token=${encodeURIComponent(token)}`)
      .then(async (r) => ({ ok: r.ok, data: await r.json() }))
      .then(({ ok, data }) => {
        if (!ok) return setError(data.error || t("Hittade ingen bokning."));
        setInfo({ ...data.booking, siteName: data.siteName, timezone: data.timezone, locked: data.locked, minHours: data.minHours, canReschedule: data.canReschedule });
        if (data.booking.status === "cancelled") setDone(true);
      })
      .catch(() => setError(t("Kunde inte hämta bokningen.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const cancel = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/public/booking/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const data = await res.json();
      if (!res.ok) setError(data.error || t("Kunde inte avboka."));
      else setDone(true);
    } catch {
      setError(t("Kunde inte avboka just nu."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-6 @3xl:px-14 py-16 @3xl:py-24 flex justify-center">
      <div className="w-full max-w-[520px] rounded-2xl p-7 @3xl:p-9" style={{ background: palette.cardBg, border: `1px solid ${palette.cardBorder}` }}>
        <h1 className="font-heading text-[26px] @3xl:text-[32px] mb-4">{done ? t("Bokningen är avbokad") : t("Avboka din tid")}</h1>
        {!info && !error && <p className="text-[14.5px]" style={{ color: palette.textDim }}>{t("Hämtar din bokning …")}</p>}
        {info && (
          <div className="text-[15px] mb-6">
            <div className="font-semibold">{info.packageName}</div>
            <div style={{ color: palette.textDim }}>{formatWhen(new Date(info.startsAt), info.timezone, bcp47)} · {info.durationMin} min</div>
          </div>
        )}
        {moved ? (
          <p className="text-[14.5px] leading-relaxed" style={{ color: palette.textDim }}>{t("Tiden är ombokad till {tid}. En ny bekräftelse är skickad till din e-post.", { tid: formatWhen(new Date(moved), info?.timezone || "Europe/Stockholm", bcp47) })}</p>
        ) : done ? (
          <p className="text-[14.5px] leading-relaxed" style={{ color: palette.textDim }}>{t("Tiden är avbokad och ett mejl är skickat. Välkommen att boka en ny tid när det passar.")}</p>
        ) : info?.locked ? (
          <p className="text-[14.5px] leading-relaxed" style={{ color: palette.textDim }}>{t("Det är för sent att avboka eller boka om själv (senast {n} timmar före tiden). Kontakta oss direkt så hjälper vi dig.", { n: info.minHours ?? 0 })}</p>
        ) : (
          info && (
            <div className="flex flex-col gap-6">
              {info.canReschedule && (
                <RescheduleBlock token={token} timezone={info.timezone} bcp47={bcp47} t={t} btnClassName={`disabled:opacity-60 ${btn.className}`} btnStyle={btn.style} dimColor={palette.textDim} borderColor={palette.cardBorder} onDone={(s) => setMoved(s)} />
              )}
              <div>
                {info.canReschedule && <p className="text-[13px] mb-2" style={{ color: palette.textDim }}>{t("Eller avboka tiden helt:")}</p>}
                <button type="button" onClick={cancel} disabled={busy} className={`disabled:opacity-60 ${btn.className}`} style={btn.style}>
                  {busy ? t("Avbokar …") : t("Ja, avboka tiden")}
                </button>
              </div>
            </div>
          )
        )}
        {error && <p className="text-[13.5px] font-semibold mt-4" style={{ color: "#C0392B" }}>{error}</p>}
      </div>
    </div>
  );
}

function PrivacyPolicyBlock({ text, palette }: { text: string; palette: Palette }) {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="px-8 @3xl:px-14 py-14 max-w-[720px] mx-auto">
      {blocks.map((block, i) =>
        block.startsWith("## ") ? (
          <h2 key={i} className="font-heading text-[22px] mt-9 mb-3 first:mt-0">
            {block.slice(3)}
          </h2>
        ) : (
          <p key={i} className="text-[14.5px] leading-relaxed mb-3" style={{ color: palette.textDim }}>
            {block}
          </p>
        )
      )}
    </div>
  );
}

// Läsvyn för EN artikel — öppnas när activePath pekar på
// "<nyhetssidans path>/<slug>" för en publicerad artikel (se
// newsDetailMatch i SitePreview ovan). Artiklar lever i sin egen tabell
// (site_news_articles), inte i content.pages, så den här vyn renderas
// direkt i SitePreview istället för att gå via den vanliga
// sektions-switchen i SectionBlockInner.
function NewsArticleDetail({
  article,
  listPath,
  palette,
  basePath,
  onNavigate,
}: {
  article: NewsArticle;
  listPath: string;
  palette: Palette;
  basePath?: string;
  onNavigate?: (path: string) => void;
}) {
  const t = useSiteT();
  const { bcp47 } = useSiteLocale();
  const paragraphs = article.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const publishedDate = article.published_at
    ? new Date(article.published_at).toLocaleDateString(bcp47, { year: "numeric", month: "long", day: "numeric" })
    : null;
  return (
    <div className="px-8 @3xl:px-14 py-14 max-w-[720px] mx-auto">
      <CtaLink
        link={listPath}
        basePath={basePath}
        onNavigate={onNavigate}
        className="text-[13px] font-semibold mb-6 inline-block"
        style={{ color: palette.textDim }}
      >
        {t("← Alla nyheter")}
      </CtaLink>
      {article.image_url && (
        <div className={`rounded-2xl overflow-hidden ${creditFromUrl(article.image_url) ? "mb-2" : "mb-8"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={article.image_url} alt={article.title} className="w-full h-auto object-cover" {...imgProps(article.image_url)} />
        </div>
      )}
      {(() => {
        // Stockbild från Unsplash — fotografen ska anges (licensen).
        const credit = creditFromUrl(article.image_url);
        return credit ? (
          <div className="text-[11.5px] mb-8" style={{ color: palette.textDim }}>
            {t("Foto:")}{" "}
            <a href={credit.profileUrl} target="_blank" rel="noopener noreferrer" className="underline">{credit.name}</a>{" "}
            {t("på")}{" "}
            <a href="https://unsplash.com/?utm_source=YourCoSite&utm_medium=referral" target="_blank" rel="noopener noreferrer" className="underline">{t("Unsplash")}</a>
          </div>
        ) : null;
      })()}
      <h1 className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(36px*var(--ycs-ts,1))] leading-tight mb-2">{article.title}</h1>
      {publishedDate && (
        <div className="text-[13px] mb-7" style={{ color: palette.textDim }}>
          {publishedDate}
        </div>
      )}
      {paragraphs.map((p, i) => (
        <p key={i} className="text-[15px] leading-relaxed mb-4" style={{ color: palette.textDim }}>
          {p}
        </p>
      ))}
    </div>
  );
}

// Enkel cookiebanner, visas automatiskt (se showCookieBanner ovan) tills
// besökaren gjort ett val — valet (och var det faktiskt sparas i
// localStorage) ägs av SitePreview, inte här, eftersom TrackingScripts
// också behöver känna till det, se cookieChoice ovan.
function CookieBanner({
  palette,
  policyHref,
  onDecide,
}: {
  palette: Palette;
  policyHref?: string;
  onDecide: (value: "all" | "necessary") => void;
}) {
  const t = useSiteT();
  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-30 flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 sm:px-8"
      style={{ background: palette.cardBg, borderTop: `1px solid ${palette.cardBorder}`, boxShadow: "0 -8px 24px rgba(0,0,0,0.08)" }}
    >
      <p className="text-[12.5px] leading-relaxed max-w-[560px]" style={{ color: palette.textDim }}>
        {t("Vi använder cookies för att ge dig en bättre upplevelse.")}{" "}
        {policyHref && (
          <a href={policyHref} target={policyHref.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="underline" style={{ color: palette.text }}>
            {t("Läs mer i vår integritetspolicy")}
          </a>
        )}
      </p>
      <div className="flex items-center gap-2.5 flex-shrink-0">
        <button
          type="button"
          onClick={() => onDecide("necessary")}
          className="text-[12.5px] font-semibold px-4 py-2 rounded-lg border"
          style={{ borderColor: palette.cardBorder, color: palette.text }}
        >
          {t("Endast nödvändiga")}
        </button>
        <button
          type="button"
          onClick={() => onDecide("all")}
          className="text-[12.5px] font-semibold px-4 py-2 rounded-lg bg-accent text-accent-ink"
        >
          {t("Acceptera alla")}
        </button>
      </div>
    </div>
  );
}

// Kundens egen Google Analytics/Meta Pixel (se SiteContent.gaMeasurementId
// i lib/contentModel.ts) — renderas bara efter att besökaren uttryckligen
// godkänt "Alla cookies" (se cookieChoice ovan), aldrig innan. Så fort
// kunden kopplar ett ID (sajtinställningarna i chattredigeraren, eller
// genom att be Millie om det) börjar de dyka upp här automatiskt, utan
// någon ytterligare kod.
function TrackingScripts({ gaMeasurementId, metaPixelId }: { gaMeasurementId?: string; metaPixelId?: string }) {
  return (
    <>
      {gaMeasurementId && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`} strategy="afterInteractive" />
          <Script id="yc-ga-init" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${gaMeasurementId}');`}
          </Script>
        </>
      )}
      {metaPixelId && (
        <>
          <Script id="yc-meta-pixel-init" strategy="afterInteractive">
            {`!function(f,b,e,v,n,t,s)
              {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
              n.callMethod.apply(n,arguments):n.queue.push(arguments)};
              if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
              n.queue=[];t=b.createElement(e);t.async=!0;
              t.src=v;s=b.getElementsByTagName(e)[0];
              s.parentNode.insertBefore(t,s)}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', '${metaPixelId}');
              fbq('track', 'PageView');`}
          </Script>
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img height="1" width="1" style={{ display: "none" }} src={`https://www.facebook.com/tr?id=${encodeURIComponent(metaPixelId)}&ev=PageView&noscript=1`} alt="" />
          </noscript>
        </>
      )}
    </>
  );
}

// Vårt eget, cookiefria sidvisningsräknare — se app/api/analytics/track och
// /statistik (kundportalen). Till skillnad från GA/Pixel ovan kräver den
// INGET samtycke: ingen cookie, inget sparat besökar-id, bara en siffra
// per sida och dag i vår egen databas. "fire and forget" — misslyckas
// anropet (nätverk nere, adblocker) stör det aldrig besökarens sidvisning.
function PageviewBeacon({ siteId, path }: { siteId: string; path: string }) {
  useEffect(() => {
    fetch("/api/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId,
        path,
        referrer: document.referrer || undefined,
        // Kampanjlänkar (?utm_source=facebook&utm_campaign=jul) visas under Kampanjer.
        utm: (() => {
          try {
            const q = new URLSearchParams(location.search);
            const src = q.get("utm_source");
            const camp = q.get("utm_campaign");
            return src ? (camp ? `${src} / ${camp}` : src) : undefined;
          } catch {
            return undefined;
          }
        })(),
      }),
      keepalive: true,
    }).catch(() => {});
  }, [siteId, path]);
  return null;
}

function Header({
  siteName,
  logoUrl,
  logoBg,
  pages,
  palette,
  activePath,
  basePath,
  onNavigate,
  overlay,
  glass,
  ctaEditable,
  ctaSelected,
  onSelectCta,
  layout = "left",
  cta = null,
  accent = "#C6FF5E",
  buttonShape = "pill",
  languageLinks,
  languageStyle = "globe",
}: {
  languageLinks?: SiteLanguageLink[];
  languageStyle?: Exclude<LanguageStyle, "hidden">;
  cta?: { path: string; label: string; keepInMenu?: boolean; style?: ButtonStyle; color?: string; newTab?: boolean } | null;
  // Redigeraren: menyknappen går att markera (fältet "headerCta").
  ctaEditable?: boolean;
  ctaSelected?: boolean;
  onSelectCta?: () => void;
  accent?: string;
  buttonShape?: ButtonStyle;
  siteName?: string;
  logoUrl?: string;
  logoBg?: string;
  pages: SiteContent["pages"];
  palette: Palette;
  activePath?: string;
  basePath?: string;
  // Satt av chattredigeraren (/redigera) istället för basePath — sidbyte
  // ska där ske utan en full sidladdning (annars tappas chatt-historiken),
  // så menyn blir klickbara knappar som uppdaterar activePath i
  // förälderns state istället för en vanlig länk.
  onNavigate?: (path: string) => void;
  // true när headern "flyter" transparent ovanpå startsidans fullbreda
  // hero-bild (se overlay-bottom-layouten i SitePreview) istället för att
  // vara en egen solid stapel ovanför — det där "wow"-intrycket kunden
  // efterfrågade, med menyn indragen i själva bilden.
  overlay?: boolean;
  // Halvgenomskinlig mörk stapel (headerGlass) i stället för gradienten.
  glass?: boolean;
  // Headerns uppbyggnad — se HeaderLayout i lib/contentModel.ts, bunden
  // till sajtens stilvariant (lib/themeVariants.ts). "left" om inget annat
  // anges, samma som innan den här axeln fanns.
  layout?: HeaderLayout;
}) {
  const t = useSiteT();
  const [menuOpen, setMenuOpen] = useState(false);
  const homeHref = (p: string) => (basePath ? siteHref(basePath, p) : "#");
  const linkColor = (active: boolean) =>
    overlay ? (active ? "#FFFFFF" : "rgba(255,255,255,0.8)") : active ? palette.text : palette.textDim;
  const hamburgerColor = overlay ? "#FFFFFF" : palette.text;

  const logoInner = logoUrl ? (
    // Loggan är kundens egen bild — ska vara ett tydligt kännetecken i
    // headern, inte en liten ikon. ~3x tidigare storlek (h-8 → h-24).
    // Ovanpå en foto-hero får den en ljus platta bakom sig så den
    // alltid syns oavsett hur ljus/mörk loggan själv är.
    <div
      className={`min-w-0 ${logoBg ? "rounded-lg px-3 py-1.5" : overlay && !glass ? "bg-white/90 rounded-lg px-3 py-1.5" : ""}`}
      style={logoBg ? { background: logoBg } : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl}
        alt={siteName || t("Logga")}
        className={overlay && !glass ? "h-12 @3xl:h-16 object-contain" : "h-20 @3xl:h-24 object-contain"}
        // Aldrig bredare än platsen: en bred logga fick annars knuffa ut
        // hamburgarmenyn ur bild på mobil.
        style={{ maxWidth: overlay && !glass ? "min(220px, 100%)" : "min(320px, 100%)" }}
      />
    </div>
  ) : (
    <span className={`font-heading italic text-[19px] ${overlay ? "text-white" : ""}`}>
      {siteName || t("Ditt företag")}
    </span>
  );
  // Loggan (eller sajtnamnet) länkar alltid till startsidan: knapp i
  // redigeraren, riktig länk på en publicerad sida, annars bara bilden.
  const logoEl = onNavigate ? (
    <button type="button" onClick={() => onNavigate("/")} className="block text-left min-w-0 max-w-full" aria-label={siteName || t("Startsida")}>
      {logoInner}
    </button>
  ) : basePath ? (
    <a href={homeHref("/")} className="block min-w-0 max-w-full" aria-label={siteName || t("Startsida")}>
      {logoInner}
    </a>
  ) : (
    logoInner
  );

  // Tak på antal länkar i toppmenyn — höjt från 5 till 8 (matchar
  // footerns gräns nedan) så en nytillagd sida inte "försvinner" ur
  // menyn bara därför att sajten redan hade fem sidor sedan onboardingen.
  // En menylänk, samma tre-vägs logik som innan: knapp i chattredigeraren,
  // riktig <a> på en publicerad sida, annars bara text (miniatyrerna).
  // Vanlig <a> istället för next/link — ett klick ska alltid ge en helt
  // färsk sidladdning (next/link kunde återanvända en cachad navigering).
  const renderNavLink = (p: SiteContent["pages"][number], style: React.CSSProperties, className?: string, afterClick?: () => void) =>
    onNavigate ? (
      <button
        key={p.path}
        type="button"
        className={className}
        onClick={() => {
          onNavigate(p.path);
          afterClick?.();
        }}
        style={style}
      >
        {p.label}
      </button>
    ) : basePath ? (
      <a key={p.path} href={homeHref(p.path)} className={className} onClick={afterClick} style={style}>
        {p.label}
      </a>
    ) : (
      <span key={p.path} className={className} style={style}>
        {p.label}
      </span>
    );

  // Alla huvudsidor visas (inget tak) — många val flyttar menyn till
  // hamburgaren, se nedan. Undersidor visas i en rullgardin under sin
  // huvudsida.
  // Med en helautomatisk knapp i menyn tas knappens sida bort ur länkraden
  // (den syns som knappen istället). Har kunden anpassat knappen ligger sidan
  // kvar som vanligt menyval också.
  const topPages = topLevelPages(pages).filter((p) => !cta || cta.keepInMenu || p.path !== cta.path);
  const minimal = layout === "minimal";
  const pill = layout === "pill-bar";
  // Många menyval ger trångt bredvid loggan. Ju fler huvudsidor, desto
  // bredare ruta krävs innan hela menyn visas — annars ersätts den av
  // hamburgarmenyn. Klasserna skrivs ut i sin helhet (Tailwind hittar dem
  // bara så).
  const navCount = topPages.length + (cta ? 1 : 0);
  const showNav = minimal
    ? "hidden"
    : navCount <= 4 ? "hidden @3xl:flex" : navCount <= 6 ? "hidden @4xl:flex" : navCount <= 9 ? "hidden @5xl:flex" : "hidden";
  const hideBurger = minimal ? "" : navCount <= 4 ? "@3xl:hidden" : navCount <= 6 ? "@4xl:hidden" : navCount <= 9 ? "@5xl:hidden" : "";
  const navGap = navCount <= 4 ? "gap-7" : "gap-5";
  const navLinksEl = topPages.map((p) => {
    const children = childPagesOf(p.path, pages);
    const activeHere = p.path === activePath || children.some((c) => c.path === activePath);
    const pillActive = overlay ? { background: "rgba(255,255,255,0.25)", color: "#FFFFFF" } : { background: palette.text, color: palette.bg };
    const pillStyle = (a: boolean) => (pill ? { color: linkColor(a), ...(a ? pillActive : {}) } : { color: linkColor(a) });
    const pillClass = pill ? "px-4 py-2 rounded-full whitespace-nowrap" : undefined;
    if (children.length === 0) return renderNavLink(p, pillStyle(activeHere), pillClass);
    return (
      <span key={p.path} className="relative group inline-flex items-center">
        {renderNavLink(p, pillStyle(activeHere), pillClass)}
        <span className="ml-1 text-[9px]" style={{ color: linkColor(activeHere) }} aria-hidden="true">▾</span>
        <span className="absolute left-0 top-full pt-3 hidden group-hover:block group-focus-within:block z-30">
          <span
            className="flex flex-col min-w-[180px] rounded-lg py-2 shadow-[0_12px_24px_rgba(0,0,0,0.15)]"
            style={{ background: palette.cardBg, border: `1px solid ${palette.cardBorder}` }}
          >
            {children.map((c) =>
              renderNavLink(c, { color: c.path === activePath ? palette.text : palette.textDim }, "px-4 py-2 text-left whitespace-nowrap")
            )}
          </span>
        </span>
      </span>
    );
  });

  // Hamburgarmeny — syns bara under brytpunkten, fäller ut en enkel lista
  // med sidorna. Container-query (@3xl, se tailwind.config.ts) istället
  // för md: — menyn ska reagera på RUTANS egen bredd, inte hela fönstrets,
  // annars blir den felaktigt "desktop" i t.ex. den smalare
  // webbläsarrutan i /redigera trots gott om utrymme i fönstret.
  const burgerButton = (
    <button
      type="button"
      onClick={() => setMenuOpen((v) => !v)}
      aria-label={menuOpen ? t("Stäng meny") : t("Öppna meny")}
      aria-expanded={menuOpen}
      className={`${hideBurger} flex flex-col items-center justify-center gap-[5px] w-9 h-9 flex-shrink-0`}
    >
      <span
        className="block w-[18px] h-[2px] rounded-full transition-transform"
        style={{ background: hamburgerColor, transform: menuOpen ? "translateY(3.5px) rotate(45deg)" : undefined }}
      />
      <span
        className="block w-[18px] h-[2px] rounded-full transition-transform"
        style={{ background: hamburgerColor, transform: menuOpen ? "translateY(-3.5px) rotate(-45deg)" : undefined }}
      />
    </button>
  );
  // Språkväljaren sitter ihop med hamburgaren (som finns i alla menystilar) och
  // syns alltid, även när hela menyn ryms i bredd.
  const hamburgerBtn =
    languageLinks && languageLinks.length > 1 ? (
      <span className="flex items-center gap-0.5 flex-shrink-0">
        <SiteLanguageMenu variant={languageStyle} links={languageLinks} color={hamburgerColor} menuBg={palette.cardBg} menuBorder={palette.cardBorder} menuText={palette.text} />
        {burgerButton}
      </span>
    ) : (
      burgerButton
    );

  // Utfällbar mobilpanel — positioneras "absolute" mot HELA headern (den
  // yttersta div:en i varje layout-gren nedan är alltid en positionerad
  // förälder, se outerBase), oavsett om headern i övrigt är en eller två
  // rader.
  const mobileMenuEl = menuOpen && (
    <div
      className={`${hideBurger} absolute top-full left-0 right-0 z-20 flex flex-col py-2 shadow-[0_12px_24px_rgba(0,0,0,0.12)]`}
      style={{ background: palette.cardBg, borderBottom: `1px solid ${palette.cardBorder}` }}
    >
      {topPages.map((p) => (
        <div key={p.path} className="flex flex-col">
          {renderNavLink(
            p,
            { color: p.path === activePath ? palette.text : palette.textDim },
            "px-8 py-3 text-[14px] font-semibold text-left",
            () => setMenuOpen(false)
          )}
          {childPagesOf(p.path, pages).map((c) =>
            renderNavLink(
              c,
              { color: c.path === activePath ? palette.text : palette.textDim },
              "pl-12 pr-8 py-2 text-[13px] font-semibold text-left",
              () => setMenuOpen(false)
            )
          )}
        </div>
      ))}
    </div>
  );

  // OBS: "relative"/"absolute" väljs som ETT ENDA uttryck, aldrig båda
  // klasserna samtidigt — Tailwinds genererade CSS-ordning låter annars
  // "relative" vinna över "absolute" oavsett klassordning i strängen,
  // vilket en gång redan orsakade en osynlig hero-bild (se ImageOrArt).
  const outerBase = overlay ? "absolute top-0 left-0 right-0 z-10" : "relative";
  const outerStyle = glass
    ? { background: "rgba(8,8,10,0.2)", backdropFilter: "blur(3px)", WebkitBackdropFilter: "blur(3px)" }
    : overlay
    ? { background: "linear-gradient(180deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.25) 55%, rgba(0,0,0,0) 100%)" }
    : { borderBottom: `1px solid ${palette.cardBorder}` };

  const ctaEl = cta ? (
    <FieldBadge editable={ctaEditable} selected={ctaSelected} onSelect={onSelectCta}>
      <CtaPill accent={accent} link={cta.path} newTab={cta.newTab} basePath={basePath} onNavigate={onNavigate} shape={cta.style ?? buttonShape} colorOverride={cta.color} size="sm" textColor={overlay ? "#FFFFFF" : palette.text}>
        {cta.label}
      </CtaPill>
    </FieldBadge>
  ) : null;
  const ctaAndBurger = (
    <div className="flex items-center gap-2 @3xl:gap-3 justify-end flex-shrink-0">
      {ctaEl}
      {hamburgerBtn}
    </div>
  );
  const pillBoxStyle = overlay
    ? { background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.3)", backdropFilter: "blur(8px)" }
    : { background: palette.bgAlt, border: `1px solid ${palette.cardBorder}` };

  if (layout === "left-button") {
    return (
      <div className={`${outerBase} flex items-center justify-between gap-6 px-5 @3xl:px-12 py-4`} style={outerStyle}>
        <div className="flex items-center gap-2.5 min-w-0">{logoEl}</div>
        <div className="flex items-center gap-7 flex-shrink-0">
          <nav className={`${showNav} items-center justify-end flex-wrap ${navGap} gap-y-1 text-[13px] font-semibold min-w-0`}>{navLinksEl}</nav>
          {ctaAndBurger}
        </div>
        {mobileMenuEl}
      </div>
    );
  }

  if (layout === "split-button") {
    return (
      <div className={`${outerBase} flex items-center justify-between gap-3 @3xl:grid @3xl:grid-cols-[1fr_auto_1fr] @3xl:gap-6 px-5 @3xl:px-12 py-4`} style={outerStyle}>
        <div className="flex items-center gap-2.5 min-w-0">{logoEl}</div>
        <nav className={`${showNav} items-center justify-center flex-wrap ${navGap} gap-y-1 text-[13px] font-semibold justify-self-center`}>{navLinksEl}</nav>
        <div className="@3xl:col-start-3 flex-shrink-0">{ctaAndBurger}</div>
        {mobileMenuEl}
      </div>
    );
  }

  if (layout === "centered-button") {
    return (
      <div className={`${outerBase} px-5 @3xl:px-12 py-5`} style={outerStyle}>
        <div className="flex items-center justify-between gap-3 @3xl:grid @3xl:grid-cols-[1fr_auto_1fr]">
          <div className="hidden @3xl:block" />
          <div className="@3xl:justify-self-center min-w-0">{logoEl}</div>
          {ctaAndBurger}
        </div>
        <nav className={`${showNav} items-center justify-center flex-wrap ${navGap} gap-y-2 text-[13px] font-semibold mt-3`}>{navLinksEl}</nav>
        {mobileMenuEl}
      </div>
    );
  }

  if (layout === "pill-bar") {
    return (
      <div className={`${outerBase} flex items-center justify-between gap-3 @3xl:grid @3xl:grid-cols-[1fr_auto_1fr] @3xl:gap-6 px-5 @3xl:px-12 py-4`} style={outerStyle}>
        <div className="flex items-center gap-2.5 min-w-0">{logoEl}</div>
        <nav className={`${showNav} items-center justify-center flex-wrap gap-1 text-[13px] font-semibold justify-self-center rounded-full p-1.5`} style={pillBoxStyle}>
          {navLinksEl}
        </nav>
        <div className="@3xl:col-start-3 flex-shrink-0">{ctaAndBurger}</div>
        {mobileMenuEl}
      </div>
    );
  }

  if (layout === "minimal") {
    return (
      <div className={`${outerBase} flex items-center justify-between gap-6 px-5 @3xl:px-12 py-4`} style={outerStyle}>
        <div className="flex items-center gap-2.5 min-w-0">{logoEl}</div>
        {ctaAndBurger}
        {mobileMenuEl}
      </div>
    );
  }

  if (layout === "centered-stacked") {
    // Loggan centrerad på en egen rad, menyn centrerad på raden under —
    // grid med symmetriska yttre kolumner (1fr/auto/1fr) håller loggan
    // visuellt centrerad oavsett om hamburgarknappen syns eller ej.
    return (
      <div className={`${outerBase} px-5 @3xl:px-12 py-5`} style={outerStyle}>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center">
          <div />
          <div className="justify-self-center">{logoEl}</div>
          <div className="justify-self-end">{hamburgerBtn}</div>
        </div>
        <nav className={`${showNav} items-center justify-center flex-wrap ${navGap} gap-y-2 text-[13px] font-semibold mt-3`}>
          {navLinksEl}
        </nav>
        {mobileMenuEl}
      </div>
    );
  }

  if (layout === "split") {
    // Logga vänster, menyn centrerad i mitten (inte högerjusterad som i
    // "left") — samma symmetriska 1fr/auto/1fr-grid som ovan, fast på en
    // enda rad.
    return (
      <div className={`${outerBase} grid grid-cols-[1fr_auto_1fr] items-center gap-6 px-5 @3xl:px-12 py-4`} style={outerStyle}>
        <div className="flex items-center gap-2.5">{logoEl}</div>
        <nav className={`${showNav} items-center justify-center flex-wrap ${navGap} gap-y-1 text-[13px] font-semibold justify-self-center`}>
          {navLinksEl}
        </nav>
        <div className="flex justify-end">{hamburgerBtn}</div>
        {mobileMenuEl}
      </div>
    );
  }

  // "left" (standard) — logga vänster, meny höger, som innan den här
  // stilaxeln fanns.
  return (
    <div className={`${outerBase} flex items-center justify-between gap-10 px-5 @3xl:px-12 py-4`} style={outerStyle}>
      <div className="flex items-center gap-2.5 flex-shrink-0">{logoEl}</div>
      <nav className={`${showNav} items-center justify-end flex-wrap ${navGap} gap-y-1 text-[13px] font-semibold min-w-0`}>{navLinksEl}</nav>
      {hamburgerBtn}
      {mobileMenuEl}
    </div>
  );
}

function Footer({
  siteName,
  logoUrl,
  logoBg,
  pages,
  activePath,
  palette,
  socialLinks,
  basePath,
  onNavigate,
  privacyPolicyMode,
  privacyPolicyFileUrl,
  photoCredits,
  layout = "centered",
  accent,
}: {
  photoCredits?: PhotoCredit[];
  siteName?: string;
  logoUrl?: string;
  logoBg?: string;
  // Hela sajtens sidlista — sidfotsmenyn visar samma sidor som
  // huvudmenyn (se Header ovan), så besökaren alltid kan ta sig vidare
  // härifrån också, inte bara via toppen av sidan.
  pages: SiteContent["pages"];
  activePath?: string;
  palette: Palette;
  socialLinks?: SocialLink[];
  basePath?: string;
  onNavigate?: (path: string) => void;
  privacyPolicyMode?: "uploaded" | "generated" | null;
  privacyPolicyFileUrl?: string | null;
  layout?: FooterLayout;
  accent?: string;
}) {
  const t = useSiteT();
  // "uploaded" länkar rakt till kundens egen fil (ny flik); "generated" går
  // till den genererade sidan på /integritetspolicy. Finns ingen policy
  // alls (mode null/ej satt) visas ingen länk — det finns inget att länka
  // till.
  // Utan basePath (redigeraren, miniatyrer) får en genererad policy aldrig bli
  // en vanlig länk till "/integritetspolicy": den adressen är YourCoSites EGEN
  // policy. I redigeraren öppnas kundens policy i stället inne i förhandsvisningen.
  const policyHref =
    privacyPolicyMode === "uploaded"
      ? privacyPolicyFileUrl || undefined
      : privacyPolicyMode === "generated" && basePath
      ? siteHref(basePath, "/integritetspolicy")
      : undefined;
  const policyInPreview = privacyPolicyMode === "generated" && !basePath && !!onNavigate;
  const homeHref = (p: string) => (basePath ? siteHref(basePath, p) : "#");
  const linkClass = "text-[12.5px] font-semibold";

  // "band" = sidfoten som en yta i accentfärgen, "dark" = alltid mörk. Båda
  // får en egen, läsbar palett (text, dämpad text och kantlinje räknas ut
  // från ytans färg) i stället för sajtens.
  // Bandets textfärg väljs efter bästa kontrast mot accentfärgen (en ljus
  // accent som koppar ska få mörk text, inte vit).
  const bandPalette = (hex: string): Palette => {
    const base = buildContrastPalette(hex);
    const L = relativeLuminance(hexToRgb(hex));
    const darkText = (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? [23, 23, 26] as [number, number, number] : [255, 255, 255] as [number, number, number];
    const toward = darkText[0] === 255 ? [255, 255, 255] as [number, number, number] : [0, 0, 0] as [number, number, number];
    const bgRgb = hexToRgb(hex);
    return { ...base, text: rgbToHex(darkText), textDim: rgbToHex(mixRgb(darkText, bgRgb, 0.22)), cardBorder: rgbToHex(mixRgb(bgRgb, toward, 0.28)) };
  };
  const p: Palette = layout === "band" && accent ? bandPalette(accent) : layout === "dark" ? buildContrastPalette("#17171A") : palette;
  const tinted = p !== palette;

  // Sidfotsmenyn — samma sidor, samma tre-vägs länklogik som huvudmenyn
  // (onNavigate i chattredigeraren, riktig <a href> på en publicerad sida,
  // annars bara text i /forslag-miniatyrerna).
  const menuLinks = topLevelPages(pages).map((pg) => {
    const color = pg.path === activePath ? p.text : p.textDim;
    return onNavigate ? (
      <button key={pg.path} type="button" onClick={() => onNavigate(pg.path)} className={`${linkClass} text-left`} style={{ color }}>
        {pg.label}
      </button>
    ) : basePath ? (
      <a key={pg.path} href={homeHref(pg.path)} className={linkClass} style={{ color }}>
        {pg.label}
      </a>
    ) : (
      <span key={pg.path} className={linkClass} style={{ color }}>
        {pg.label}
      </span>
    );
  });

  // Loggan. På en mörk eller färgad yta får en logga utan egen platta en vit
  // platta, annars kan en mörk logga försvinna.
  const logoEl = (size: "big" | "small") => {
    if (!logoUrl) return null;
    const plate = logoBg || (tinted ? "#FFFFFF" : undefined);
    const inner = (
      <div className={plate ? "rounded-lg px-3 py-1.5" : ""} style={plate ? { background: plate } : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoUrl}
          alt={siteName || t("Logga")}
          className={size === "big" ? "h-14 @3xl:h-16 max-w-[220px] @3xl:max-w-[280px] object-contain" : "h-10 @3xl:h-12 max-w-[180px] @3xl:max-w-[220px] object-contain"}
        />
      </div>
    );
    return onNavigate ? (
      <button type="button" onClick={() => onNavigate("/")} aria-label={siteName || t("Startsida")}>{inner}</button>
    ) : basePath ? (
      <a href={homeHref("/")} aria-label={siteName || t("Startsida")}>{inner}</a>
    ) : (
      inner
    );
  };

  const copyEl = (
    <span className="flex items-center gap-x-4 gap-y-3 flex-wrap justify-center">
      <span>
        {siteName || t("Ditt företag")} ·{" "}
        <a href="https://www.yourcosite.com" target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2">
          {t("Byggd med YourCoSite")}
        </a>
      </span>
      {policyInPreview && (
        <button type="button" onClick={() => onNavigate!("/integritetspolicy")} className="underline">
          {t("Integritetspolicy")}
        </button>
      )}
      {policyHref && (
        <a href={policyHref} target={privacyPolicyMode === "uploaded" ? "_blank" : undefined} rel="noopener noreferrer" className="underline">
          {t("Integritetspolicy")}
        </a>
      )}
    </span>
  );

  const social = socialLinks && socialLinks.length > 0 ? <SocialIcons socialLinks={socialLinks} palette={p} /> : null;

  // pb lite större än pt — den nedersta raden låg annars väldigt nära
  // sajtens absoluta nederkant (ingenting kommer efter den).
  const bottomRow = (withSocial: boolean) => (
    <div
      className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 @3xl:px-12 pt-6 pb-8 text-[12px]"
      style={{ borderTop: `1px solid ${p.cardBorder}`, color: p.textDim }}
    >
      {copyEl}
      {withSocial && social}
    </div>
  );

  let body: React.ReactNode;
  if (layout === "columns") {
    body = (
      <>
        <div className="grid gap-8 @3xl:grid-cols-[1.3fr_1fr_auto] px-5 @3xl:px-12 py-10 items-start">
          <div className="flex flex-col items-start gap-3">
            {logoEl("small")}
            <div className="text-[14px] font-bold" style={{ color: p.text }}>{siteName || t("Ditt företag")}</div>
          </div>
          <nav className="flex flex-col items-start gap-2.5">{menuLinks}</nav>
          {social}
        </div>
        {bottomRow(false)}
      </>
    );
  } else if (layout === "split") {
    body = (
      <>
        <div className="flex flex-col @3xl:flex-row @3xl:items-center @3xl:justify-between gap-6 px-5 @3xl:px-12 py-8">
          <div className="flex-shrink-0">
            {logoUrl ? logoEl("small") : <div className="text-[15px] font-bold" style={{ color: p.text }}>{siteName || t("Ditt företag")}</div>}
          </div>
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 @3xl:justify-end">{menuLinks}</nav>
        </div>
        {bottomRow(true)}
      </>
    );
  } else if (layout === "minimal") {
    body = (
      <div
        className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 @3xl:px-12 py-6 text-[12px]"
        style={{ borderTop: `1px solid ${p.cardBorder}`, color: p.textDim }}
      >
        {copyEl}
        {social}
      </div>
    );
  } else {
    // "centered" (standard), "band" och "dark": menyn centrerad, loggan större
    // och centrerad under (kundönskemål), sedan den nedersta raden.
    body = (
      <>
        <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 px-5 @3xl:px-12 py-5 text-[12.5px]">{menuLinks}</nav>
        {logoUrl && <div className="flex justify-center px-5 @3xl:px-12 pb-6 pt-1">{logoEl("big")}</div>}
        {bottomRow(true)}
      </>
    );
  }

  return (
    <div style={tinted ? { background: p.bg, color: p.text } : undefined}>
      {body}
      {/* Unsplashs licens: fotografen ska anges med länk till deras profil. */}
      {photoCredits && photoCredits.length > 0 && (
        <div className="px-8 @3xl:px-12 pb-6 text-[11px] text-center" style={{ color: p.textDim }}>
          {t("Foto:")}{" "}
          {photoCredits.map((c, i) => (
            <span key={c.profileUrl}>
              {i > 0 && ", "}
              <a href={c.profileUrl} target="_blank" rel="noopener noreferrer" className="underline">{c.name}</a>
            </span>
          ))}{" "}
          {t("på")}{" "}
          <a href="https://unsplash.com/?utm_source=YourCoSite&utm_medium=referral" target="_blank" rel="noopener noreferrer" className="underline">{t("Unsplash")}</a>
        </div>
      )}
    </div>
  );
}

// Kundens egna sociala medier-länkar (satta i kod från onboarding steg 2,
// aldrig valda av AI:n). Rund badge i plattformens egen färg med en
// igenkännbar logotyp-glyf för varje plattform.
function SocialIcons({ socialLinks, palette }: { socialLinks: SocialLink[]; palette: Palette }) {
  return (
    <div className="flex items-center gap-2">
      {socialLinks.map((s, i) => (
        <a
          key={i}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
          title={socialPlatformLabel(s.platform)}
          aria-label={socialPlatformLabel(s.platform)}
          className="w-8 h-8 rounded-full flex items-center justify-center text-white flex-shrink-0"
          style={{ background: socialPlatformColor(s.platform) }}
        >
          <SocialGlyph id={s.platform} size={15} />
        </a>
      ))}
    </div>
  );
}

// Hero-bildens "toning" — en lätt, färgad gradient ovanpå fotot som gör att
// varje stilvariants hero känns som sin EGEN känsla, inte bara samma foto
// med olika knappar/meny runtom (kundönskemål: "vi varierar bildens
// redigering med toning"). "light"/luftig får ingen toning alls (ren,
// luftig känsla, fotot ska stå för sig själv) — "warm" lägger en varm,
// krämig gradient och "dark" en kall, mörk gradient, båda milda nog att
// fungera ovanpå EGNA kundfoton (inte bara vår genererade "art"-platshållare).
// pointer-events-none + absolute inset-0: rent dekorativt, ska aldrig
// fånga klick som är tänkta för bilden under (se samma princip vid
// overlay-bottoms mörkläggningslager nedan).
function HeroTint({ mode }: { mode: BackgroundMode }) {
  if (mode === "warm") {
    return (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: "linear-gradient(160deg, rgba(201,122,74,0.22) 0%, rgba(74,46,24,0.10) 100%)",
          mixBlendMode: "multiply",
        }}
      />
    );
  }
  if (mode === "dark") {
    return (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: "linear-gradient(160deg, rgba(12,14,20,0.30) 0%, rgba(0,0,0,0.12) 100%)",
          mixBlendMode: "multiply",
        }}
      />
    );
  }
  return null;
}

// "fill" = true när boxen själv ska vara absolut positionerad och fylla sin
// förälder (t.ex. startsidans fullbreda "overlay-bottom"-hero), istället för
// att ha en egen explicit höjd. VIKTIGT: måste vara en egen prop, inte bara
// skickas in via className som "absolute inset-0" — Tailwind låter annars
// klassen "relative" (som boxen alltid har som grundklass) vinna över
// "absolute" oavsett vilken ordning klasserna står i, så boxen (och bilden i
// den) kollapsade till 0 pixlars höjd och blev osynlig. Det var den faktiska
// orsaken till att startsidans hero-bild aldrig syntes.
// selectable/selected/onSelect: bara satta när förhandsvisningen körs INUTI
// chattredigeraren (se SitePreview-proppen "editable" nedan) — låter kunden
// klicka direkt på en bild i förhandsvisningen istället för att beskriva
// den i ord ("byt bilden på A2…"). Det löste en verklig förväxlingsrisk:
// ett otydligt "byt bilden" i chatten gav AI:n inget sätt att veta VILKEN
// bild på sidan kunden menade (se selection-fältet i app/api/sites/edit).
// Förstoring av galleribilder på den riktiga sajten: mörk fullskärmsvy med
// pilar, tangentbord (vänster/höger/Esc) och svep på mobil. Bara bilder som
// faktiskt finns går att bläddra bland.
function GalleryLightbox({
  images,
  start,
  onClose,
}: {
  images: { url: string; caption?: string }[];
  start: number;
  onClose: () => void;
}) {
  const t = useSiteT();
  const [i, setI] = useState(start);
  const touchX = useRef<number | null>(null);
  const n = images.length;
  const go = useCallback((d: number) => setI((v) => (v + d + n) % n), [n]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [go, onClose]);
  const cur = images[i];
  if (!cur) return null;
  const btn = "absolute top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center text-[22px] text-white";
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center"
      style={{ background: "rgba(8,8,10,0.92)" }}
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex flex-col items-center max-w-[94vw] max-h-[92vh]" onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cur.url} alt={cur.caption || ""} className="max-w-[94vw] max-h-[82vh] object-contain rounded-md" />
        <div className="mt-3 text-center text-white/85 text-[13.5px] min-h-[20px]">
          {cur.caption}
          {n > 1 && <span className="ml-3 text-white/50 text-[12px]">{i + 1} / {n}</span>}
        </div>
      </div>
      <button type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label={t("Stäng")} className="absolute top-4 right-4 w-11 h-11 rounded-full flex items-center justify-center text-[22px] text-white" style={{ background: "rgba(255,255,255,0.14)" }}>
        ×
      </button>
      {n > 1 && (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label={t("Föregående bild")} className={`${btn} left-3`} style={{ background: "rgba(255,255,255,0.14)" }}>‹</button>
          <button type="button" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label={t("Nästa bild")} className={`${btn} right-3`} style={{ background: "rgba(255,255,255,0.14)" }}>›</button>
        </>
      )}
    </div>
  );
}

// Håller förstoringsläget för ett galleri. Barnet får en open(i)-funktion att
// koppla på bilderna. I redigeraren (enabled = false) händer inget: där
// markerar ett klick bilden i stället.
function GalleryView({
  items,
  enabled,
  children,
}: {
  items: { imageUrl?: string; caption?: string }[];
  enabled: boolean;
  children: (open: ((i: number) => void) | undefined) => React.ReactNode;
}) {
  const [at, setAt] = useState<number | null>(null);
  const shown = items.map((it, idx) => ({ idx, url: it.imageUrl, caption: it.caption })).filter((x): x is { idx: number; url: string; caption: string | undefined } => !!x.url);
  const open = enabled ? (idx: number) => { const pos = shown.findIndex((x) => x.idx === idx); if (pos >= 0) setAt(pos); } : undefined;
  return (
    <>
      {children(open)}
      {at !== null && <GalleryLightbox images={shown.map((x) => ({ url: x.url, caption: x.caption }))} start={at} onClose={() => setAt(null)} />}
    </>
  );
}

// Betrodda bokningssystem (se TRUSTED_EMBED_HOSTS i lib/embedDoc.ts) körs direkt
// på sidan: deras widget bygger en egen ram som blockeras inuti den isolerade
// sandlådan. Skriptet läggs in i rutan så att widgeten hamnar just här.
function TrustedScriptEmbed({ spec }: { spec: { src: string; attrs: Record<string, string> } }) {
  const ref = useRef<HTMLDivElement>(null);
  // Nyckeln är stabil mellan renderingar. Annars laddas widgeten om vid varje
  // liten ändring i förhandsvisningen och leverantören blockerar för många anrop (429).
  const key = JSON.stringify([spec.src, spec.attrs]);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const { attrs } = JSON.parse(key)[1] ? { attrs: JSON.parse(key)[1] as Record<string, string> } : { attrs: {} };
    box.innerHTML = "";
    const el = document.createElement("script");
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    box.appendChild(el);
    return () => { box.innerHTML = ""; };
  }, [key]);
  return <div ref={ref} style={{ minHeight: 120 }} />;
}

// Isolerad ram för kundens inbäddade kod (sektionen "embed"). Sandlådan har
// INTE allow-same-origin, så koden körs utan åtkomst till vår sajt, vår
// inloggning eller några av våra cookies. Höjden följer innehållet via
// postMessage, om inte kunden satt en fast höjd.
function EmbedFrame({ id, code, height, title }: { id: string; code: string; height?: number; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(height || 400);
  const doc = buildEmbedDoc(code, id);
  useEffect(() => {
    if (height) { setH(height); return; }
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      const d = e.data as { ycsEmbed?: string; h?: number } | null;
      if (d && d.ycsEmbed === id.replace(/[^a-zA-Z0-9_-]/g, "") && typeof d.h === "number") {
        setH(Math.min(4000, Math.max(80, Math.ceil(d.h))));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [id, height]);
  return (
    <iframe
      ref={ref}
      title={title}
      srcDoc={doc}
      sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals"
      loading="lazy"
      referrerPolicy="no-referrer"
      style={{ width: "100%", height: h, border: 0, display: "block" }}
    />
  );
}

// Spelschema och resultat (sektionen "fixtures"). Lagnamn och motståndare är
// kundens egna texter; bara etiketterna (Kommande, Resultat, Hemma ...) översätts.
function fixtureResult(f: FixtureItem): "W" | "D" | "L" | null {
  if (f.status !== "played" || typeof f.ourScore !== "number" || typeof f.theirScore !== "number") return null;
  return f.ourScore > f.theirScore ? "W" : f.ourScore < f.theirScore ? "L" : "D";
}

function FixturesView({
  section,
  palette,
  accent,
  sectionBg,
  editable,
}: {
  section: FixturesSection;
  palette: { text: string; textDim: string; cardBg: string; cardBorder: string; bgAlt: string };
  accent: string;
  sectionBg?: string;
  editable?: boolean;
}) {
  const t = useSiteT();
  const { bcp47 } = useSiteLocale();
  const layout = section.layout || "list";
  const items = (Array.isArray(section.items) ? section.items : []).filter((f) => f && typeof f.date === "string" && f.opponent);
  const team = (section.teamName || "").trim();
  // Matcher vars datum har passerat hamnar under "Spelade matcher", även om
  // resultatet inte är inlagt än. Uppskjutna matcher räknas som kommande.
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const isPast = (f: FixtureItem) => !!fixtureResult(f) || (f.date < todayStr && f.status !== "postponed");
  const played = items.filter(isPast).sort((a, b) => ((a.date + (a.time || "")) < (b.date + (b.time || "")) ? 1 : -1));
  const upcoming = items.filter((f) => !isPast(f)).sort((a, b) => ((a.date + (a.time || "")) < (b.date + (b.time || "")) ? -1 : 1));
  const withResult = played.filter((f) => fixtureResult(f));
  const fmtDate = (d: string) => {
    try {
      return new Intl.DateTimeFormat(bcp47, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
    } catch { return d; }
  };
  const year = (d: string) => d.slice(0, 4);
  const sumW = withResult.filter((f) => fixtureResult(f) === "W").length;
  const sumD = withResult.filter((f) => fixtureResult(f) === "D").length;
  const sumL = withResult.filter((f) => fixtureResult(f) === "L").length;
  const gf = withResult.reduce((n, f) => n + (f.ourScore || 0), 0);
  const ga = withResult.reduce((n, f) => n + (f.theirScore || 0), 0);
  const ourName = team || t("Vi");
  const BADGE: Record<string, { label: string; bg: string; fg: string }> = {
    W: { label: t("V"), bg: "#16a34a", fg: "#fff" },
    D: { label: t("O"), bg: "#9ca3af", fg: "#fff" },
    L: { label: t("F"), bg: "#dc2626", fg: "#fff" },
  };
  const BADGE_TITLE: Record<string, string> = { W: t("Vinst"), D: t("Oavgjort"), L: t("Förlust") };

  const matchup = (f: FixtureItem) => {
    const a = f.home ? ourName : f.opponent;
    const b = f.home ? f.opponent : ourName;
    return (
      <>
        <span className={f.home ? "font-semibold" : ""}>{a}</span>
        <span style={{ color: palette.textDim }}> – </span>
        <span className={f.home ? "" : "font-semibold"}>{b}</span>
      </>
    );
  };
  const scoreText = (f: FixtureItem) => (f.home ? `${f.ourScore}–${f.theirScore}` : `${f.theirScore}–${f.ourScore}`);
  const meta = (f: FixtureItem) =>
    [f.competition, f.home ? t("Hemma") : t("Borta"), f.venue].filter(Boolean).join(" · ");
  const statusPill = (f: FixtureItem) =>
    f.status === "cancelled" || f.status === "postponed" ? (
      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: "#fee2e2", color: "#991b1b" }}>
        {f.status === "cancelled" ? t("Inställd") : t("Uppskjuten")}
      </span>
    ) : null;

  const dateBox = (f: FixtureItem) => {
    const d = new Date(`${f.date}T00:00:00Z`);
    const day = isNaN(d.getTime()) ? "" : String(d.getUTCDate());
    let mon = "";
    try { mon = new Intl.DateTimeFormat(bcp47, { month: "short", timeZone: "UTC" }).format(d); } catch {}
    return (
      <div className="flex-shrink-0 w-12 text-center rounded-lg py-1.5" style={{ background: palette.bgAlt }} title={`${fmtDate(f.date)} ${year(f.date)}`}>
        <div className="text-[17px] font-bold leading-none" style={{ color: accent }}>{day}</div>
        <div className="text-[10.5px] uppercase tracking-wide mt-1" style={{ color: palette.textDim }}>{mon}</div>
      </div>
    );
  };

  const row = (f: FixtureItem) => {
    const r = fixtureResult(f);
    const dim = f.status === "cancelled" || f.status === "postponed";
    return (
      <div key={f.id} className={layout === "cards" ? "rounded-xl border p-4 flex flex-col gap-2" : "flex items-center gap-3 rounded-xl border px-3 py-3"} style={{ borderColor: palette.cardBorder, background: palette.cardBg, opacity: dim ? 0.75 : 1 }}>
        {layout === "cards" ? (
          <>
            <div className="flex items-center justify-between gap-2 text-[12px]" style={{ color: palette.textDim }}>
              <span>{fmtDate(f.date)}{f.time ? ` · ${f.time}` : ""}</span>
              {statusPill(f)}
              {r && <span className="font-bold text-[11px] w-6 h-6 rounded-full flex items-center justify-center" style={{ background: BADGE[r].bg, color: BADGE[r].fg }} title={BADGE_TITLE[r]}>{BADGE[r].label}</span>}
            </div>
            <div className="text-[15px] leading-snug">{matchup(f)}</div>
            {r && <div className="font-bold tabular-nums text-[26px] leading-none">{scoreText(f)}</div>}
            <div className="text-[12px]" style={{ color: palette.textDim }}>{meta(f)}</div>
            {f.note && <div className="text-[12px]" style={{ color: palette.textDim }}>{f.note}</div>}
          </>
        ) : (
          <>
            {dateBox(f)}
            <div className="flex-1 min-w-0">
              <div className="text-[14.5px] leading-snug">{matchup(f)}</div>
              <div className="text-[12px] mt-0.5" style={{ color: palette.textDim }}>
                {[f.time, meta(f), f.note].filter(Boolean).join(" · ")}
              </div>
            </div>
            {statusPill(f)}
            {r && (
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="font-bold text-[18px] tabular-nums">{scoreText(f)}</span>
                <span className="font-bold text-[11px] w-6 h-6 rounded-full flex items-center justify-center" style={{ background: BADGE[r].bg, color: BADGE[r].fg }} title={BADGE_TITLE[r]}>{BADGE[r].label}</span>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const list = (arr: FixtureItem[]) => (
    <div className={layout === "cards" ? "grid gap-3 grid-cols-1 @xl:grid-cols-2 @3xl:grid-cols-3" : "flex flex-col gap-2"}>{arr.map(row)}</div>
  );
  const heading = (txt: string) => <h3 className="text-[13px] font-bold uppercase tracking-wider mb-3 mt-8 first:mt-0" style={{ color: palette.textDim }}>{txt}</h3>;

  return (
    <div className="px-6 @3xl:px-10 py-14 max-w-[900px] mx-auto" style={{ background: sectionBg }}>
      <h2 className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] text-center mb-2">{section.heading}</h2>
      {section.intro && <p className="text-center text-[14px] mb-8 max-w-[560px] mx-auto" style={{ color: palette.textDim }}>{section.intro}</p>}
      {items.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed p-8 text-[14px] text-center mt-6" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
          {t("Inga matcher inlagda än.")}
        </div>
      ) : (
        <>
          {withResult.length > 0 && (
            <div className="grid grid-cols-4 gap-2 mb-8 text-center">
              {[
                { v: sumW, l: t("Vinster") },
                { v: sumD, l: t("Oavgjorda") },
                { v: sumL, l: t("Förluster") },
                { v: `${gf}–${ga}`, l: t("Mål") },
              ].map((x) => (
                <div key={x.l} className="rounded-xl border py-3" style={{ borderColor: palette.cardBorder, background: palette.cardBg }}>
                  <div className="font-bold tabular-nums text-[21px] leading-none" style={{ color: accent }}>{x.v}</div>
                  <div className="text-[11px] mt-1.5" style={{ color: palette.textDim }}>{x.l}</div>
                </div>
              ))}
            </div>
          )}
          {upcoming.length > 0 && (<>{heading(t("Kommande matcher"))}{list(upcoming)}</>)}
          {played.length > 0 && (<>{heading(t("Spelade matcher"))}{list(played)}</>)}
        </>
      )}
    </div>
  );
}

// Restaurangmeny (sektionen "menu"): fyra uppställningar. Texterna är kundens
// egna (rättsnamn, beskrivningar, priser) — bara teckenförklaringen för
// kostmärkena översätts (sajtens chrome).
const MENU_TAG_LABEL: Record<string, { short: string; label: string }> = {
  v: { short: "V", label: msg("Vegetarisk") },
  vg: { short: "VG", label: msg("Vegansk") },
  gf: { short: "GF", label: msg("Glutenfri") },
  lf: { short: "LF", label: msg("Laktosfri") },
  hot: { short: "🌶", label: msg("Stark") },
};

function MenuView({
  section,
  palette,
  accent,
  sectionBg,
}: {
  section: MenuSection;
  palette: { text: string; textDim: string; cardBg: string; cardBorder: string };
  accent: string;
  sectionBg?: string;
}) {
  const t = useSiteT();
  const cats: MenuCategory[] = (Array.isArray(section.categories) ? section.categories : []).filter((c) => c && Array.isArray(c.items));
  const [tab, setTab] = useState(0);
  const layout = section.layout || "classic";
  const usedTags = Array.from(new Set(cats.flatMap((c) => c.items.flatMap((i) => i.tags || [])))).filter((x) => MENU_TAG_LABEL[x]);

  const badges = (item: MenuItem) =>
    item.tags && item.tags.length > 0 ? (
      <span className="inline-flex gap-1 ml-2 align-middle">
        {item.tags.filter((x) => MENU_TAG_LABEL[x]).map((x) => (
          <span
            key={x}
            title={t(MENU_TAG_LABEL[x].label)}
            className="inline-flex items-center justify-center rounded-full text-[9.5px] font-bold leading-none px-1.5 py-[3px]"
            style={{ border: `1px solid ${accent}`, color: accent }}
          >
            {MENU_TAG_LABEL[x].short}
          </span>
        ))}
      </span>
    ) : null;

  const heading = (
    <>
      <h2 className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3 text-center">{section.heading}</h2>
      {section.intro && <p className="text-[15px] text-center max-w-[560px] mx-auto mb-2" style={{ color: palette.textDim }}>{section.intro}</p>}
    </>
  );
  const footer = (
    <>
      {usedTags.length > 0 && (
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-8 text-[12px]" style={{ color: palette.textDim }}>
          {usedTags.map((x) => (
            <span key={x}>
              <span className="font-bold" style={{ color: accent }}>{MENU_TAG_LABEL[x].short}</span> {t(MENU_TAG_LABEL[x].label)}
            </span>
          ))}
        </div>
      )}
      {section.note && <p className="text-[12.5px] italic text-center max-w-[620px] mx-auto mt-4" style={{ color: palette.textDim }}>{section.note}</p>}
    </>
  );
  const empty = cats.length === 0;
  const wrap = (inner: React.ReactNode, max = "max-w-[1000px]") => (
    <div className={`px-6 @3xl:px-10 py-16 ${max} mx-auto`} style={{ background: sectionBg }}>
      {heading}
      <div className="mt-8">{empty ? null : inner}</div>
      {!empty && footer}
    </div>
  );

  const catTitle = (c: MenuCategory, center = false) => (
    <div className={`mb-4 ${center ? "text-center" : ""}`}>
      <h3 className="font-heading text-[22px] pb-2" style={{ borderBottom: center ? "none" : `2px solid ${accent}` }}>{c.name}</h3>
      {c.description && <p className="text-[13.5px] mt-1.5" style={{ color: palette.textDim }}>{c.description}</p>}
    </div>
  );

  if (layout === "elegant") {
    return wrap(
      <div className="flex flex-col gap-12 text-center">
        {cats.map((c, ci) => (
          <div key={ci}>
            <h3 className="font-heading text-[24px] tracking-wide">{c.name}</h3>
            <div className="mx-auto my-3 h-px w-12" style={{ background: accent }} />
            {c.description && <p className="text-[13.5px] mb-4 italic" style={{ color: palette.textDim }}>{c.description}</p>}
            <div className="flex flex-col gap-5">
              {c.items.map((it, i) => (
                <div key={i}>
                  <div className="font-heading text-[17px]">{it.name}{badges(it)}</div>
                  {it.description && <div className="text-[13.5px] mt-0.5 max-w-[460px] mx-auto" style={{ color: palette.textDim }}>{it.description}</div>}
                  {it.price && <div className="text-[14px] mt-1 font-semibold" style={{ color: accent }}>{it.price}</div>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>,
      "max-w-[720px]"
    );
  }

  if (layout === "cards") {
    return wrap(
      <div className="flex flex-col gap-10">
        {cats.map((c, ci) => (
          <div key={ci}>
            {catTitle(c)}
            <div className="grid grid-cols-1 @xl:grid-cols-2 @3xl:grid-cols-3 gap-3">
              {c.items.map((it, i) => (
                <div key={i} className="rounded-xl p-4" style={{ background: palette.cardBg, border: `1px solid ${palette.cardBorder}` }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="font-heading text-[16px]">{it.name}{badges(it)}</div>
                    {it.price && <div className="text-[14px] font-semibold flex-shrink-0" style={{ color: accent }}>{it.price}</div>}
                  </div>
                  {it.description && <div className="text-[13px] mt-1.5" style={{ color: palette.textDim }}>{it.description}</div>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (layout === "tabs") {
    const idx = Math.min(tab, Math.max(0, cats.length - 1));
    const c = cats[idx];
    return wrap(
      <div>
        <div className="flex flex-wrap justify-center gap-2 mb-8" role="tablist">
          {cats.map((cc, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === idx}
              onClick={(e) => { e.stopPropagation(); setTab(i); }}
              className="px-4 py-1.5 rounded-full text-[13.5px] font-semibold"
              style={i === idx ? { background: accent, color: "#FFFFFF" } : { border: `1px solid ${palette.cardBorder}`, color: palette.text }}
            >
              {cc.name}
            </button>
          ))}
        </div>
        {c && (
          <div className="max-w-[720px] mx-auto">
            {c.description && <p className="text-[13.5px] mb-4 text-center" style={{ color: palette.textDim }}>{c.description}</p>}
            {c.items.map((it, i) => (
              <div key={i} className="py-3.5" style={{ borderTop: i === 0 ? "none" : `1px solid ${palette.cardBorder}` }}>
                <div className="flex items-baseline gap-3">
                  <div className="font-heading text-[17px]">{it.name}{badges(it)}</div>
                  <div className="flex-1 border-b border-dotted translate-y-[-4px] opacity-40" style={{ borderColor: palette.textDim }} />
                  {it.price && <div className="text-[15px] font-semibold" style={{ color: accent }}>{it.price}</div>}
                </div>
                {it.description && <div className="text-[13.5px] mt-1" style={{ color: palette.textDim }}>{it.description}</div>}
              </div>
            ))}
          </div>
        )}
      </div>,
      "max-w-[860px]"
    );
  }

  // classic
  return wrap(
    <div className="flex flex-col gap-12">
      {cats.map((c, ci) => (
        <div key={ci}>
          {catTitle(c)}
          <div className="grid grid-cols-1 @3xl:grid-cols-2 gap-x-12 gap-y-5">
            {c.items.map((it, i) => (
              <div key={i}>
                <div className="flex items-baseline gap-3">
                  <div className="font-heading text-[17px]">{it.name}{badges(it)}</div>
                  <div className="flex-1 border-b border-dotted translate-y-[-4px] opacity-40" style={{ borderColor: palette.textDim }} />
                  {it.price && <div className="text-[15px] font-semibold flex-shrink-0" style={{ color: accent }}>{it.price}</div>}
                </div>
                {it.description && <div className="text-[13.5px] mt-1" style={{ color: palette.textDim }}>{it.description}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Rörlig fotomosaik (hero "mosaic" och uppmaning "mosaic-glass"): kolumner av
// foton som glider långsamt åt olika håll. Bilderna dubbleras så rörelsen
// loopar sömlöst. Rörelsen stängs av för den som valt minskad rörelse.
const MOSAIC_RATIOS = ["4 / 5", "1 / 1", "3 / 4", "5 / 4", "4 / 5", "1 / 1"];
function PhotoMosaic({ urls, cols = 3, art, className, tileRadius = 10, gap = 12, speed = 70, fade }: { urls: string[]; cols?: number; art: string; className?: string; tileRadius?: number; gap?: number; speed?: number; fade?: boolean }) {
  const mask = "linear-gradient(180deg, transparent 0%, #000 16%, #000 84%, transparent 100%)";
  const per = 5;
  const pool = urls.length ? urls : [];
  const columns = Array.from({ length: cols }, (_, c) =>
    Array.from({ length: per }, (_, r) => (pool.length ? pool[(c + r * cols) % pool.length] : "")),
  );
  return (
    <div className={`${className?.includes("absolute") ? "" : "relative"} overflow-hidden ${className || ""}`} aria-hidden="true" style={fade ? { WebkitMaskImage: mask, maskImage: mask } : undefined}>
      <style>{`
        @keyframes ycs-mos-up{from{transform:translateY(0)}to{transform:translateY(-50%)}}
        @keyframes ycs-mos-down{from{transform:translateY(-50%)}to{transform:translateY(0)}}
        .ycs-mos-col{will-change:transform}
        @media (prefers-reduced-motion: reduce){.ycs-mos-col{animation:none!important}}
      `}</style>
      <div className="absolute inset-0 flex" style={{ gap }}>
        {columns.map((tiles, c) => (
          <div key={c} className="flex-1 min-w-0 overflow-hidden" style={{ paddingTop: c % 2 === 1 ? 0 : 0 }}>
            <div
              className="ycs-mos-col"
              style={{ animation: `${c % 2 === 0 ? "ycs-mos-up" : "ycs-mos-down"} ${speed + c * 14}s linear infinite` }}
            >
              {[0, 1].map((copy) =>
                tiles.map((u, r) => (
                  <div
                    key={`${copy}-${r}`}
                    className="w-full overflow-hidden"
                    style={{
                      aspectRatio: MOSAIC_RATIOS[(r + c * 2) % MOSAIC_RATIOS.length],
                      marginBottom: gap,
                      borderRadius: tileRadius,
                      background: art,
                    }}
                  >
                    {u && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={u} alt="" loading="lazy" className="w-full h-full object-cover block" {...imgProps(u)} />
                    )}
                  </div>
                )),
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Alla bilder som sajten redan använder, utan dubbletter, för mosaiklayouterna.
export function siteImagePool(content: SiteContent): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (u: unknown) => {
    if (typeof u === "string" && u && !seen.has(u)) { seen.add(u); out.push(u); }
  };
  for (const page of content.pages) {
    for (const s of page.sections as any[]) {
      add(s.imageUrl);
      (s.collageImageUrls || []).forEach(add);
      (s.imageUrls || []).forEach(add);
      for (const key of ["items", "testimonials", "quotes"]) {
        if (Array.isArray(s[key])) s[key].forEach((it: any) => add(it?.imageUrl));
      }
    }
  }
  return out;
}

function ImageOrArt({
  imageUrl,
  art,
  className,
  dark,
  fill,
  selectable,
  selected,
  onSelect,
  natural,
  onOpen,
  lazy,
  children,
}: {
  children?: React.ReactNode;
  imageUrl?: string;
  art: string;
  className?: string;
  dark?: boolean;
  fill?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  // Bilden behåller sina egna proportioner (murverksgalleriet).
  natural?: boolean;
  // Klick på bilden på den riktiga sajten (förstoring i galleriet).
  onOpen?: () => void;
  // Ladda bilden först när den är nära synlig (långa gallerier).
  lazy?: boolean;
}) {
  const t = useT();
  const imageAlts = useContext(ImageAltContext);
  const imgAlt = (imageUrl && imageAlts?.[imageUrl]) || "";
  const focus = useContext(ImageFocusContext);
  const fp = imageUrl ? focus?.[imageUrl] : undefined;
  const shapeMap = useContext(ImageShapeContext);
  const shape = !fill && imageUrl ? shapeMap?.[imageUrl] : undefined;
  const shapeStyle: React.CSSProperties =
    shape === "rounded" ? { borderRadius: 28 }
    : shape === "oval" ? { borderRadius: "50%" }
    : shape === "circle" ? { borderRadius: "50%", aspectRatio: "1 / 1" }
    : shape === "soft" ? { WebkitMaskImage: "radial-gradient(closest-side, #000 62%, transparent 100%)", maskImage: "radial-gradient(closest-side, #000 62%, transparent 100%)", background: "transparent" }
    : {};
  const openable = !selectable && !!onOpen && !!imageUrl;
  const fieldEdit = useContext(FieldEditContext);
  return (
    <div
      className={`${fill ? "absolute inset-0" : "relative"} overflow-hidden group ${selectable ? "cursor-pointer" : ""} ${openable ? "cursor-zoom-in" : ""} ${className || ""}`}
      style={{ background: art, ...shapeStyle, outline: selected ? "3px solid #C6FF5E" : undefined, outlineOffset: selected ? "-3px" : undefined }}
      onClick={selectable ? (e) => { e.stopPropagation(); onSelect?.(); } : openable ? (e) => { e.stopPropagation(); onOpen?.(); } : undefined}
      onKeyDown={openable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(); } } : undefined}
      tabIndex={openable ? 0 : undefined}
      role={selectable || openable ? "button" : undefined}
      aria-pressed={selectable ? !!selected : undefined}
    >
      {imageUrl && natural && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={imgAlt} loading="lazy" className="block w-full h-auto" {...imgProps(imageUrl)} />
      )}
      {imageUrl && !natural && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt={imgAlt} loading={lazy ? "lazy" : undefined} className={`absolute inset-0 w-full h-full object-cover${fp?.m ? " [object-position:var(--fp-m)] @3xl:[object-position:var(--fp-d)]" : ""}`} style={fp ? (fp.m ? ({ "--fp-d": `${fp.x}% ${fp.y}%`, "--fp-m": `${fp.m.x}% ${fp.m.y}%` } as React.CSSProperties) : { objectPosition: `${fp.x}% ${fp.y}%` }) : undefined} {...imgProps(imageUrl)} />
          {dark && <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.18)" }} />}
        </>
      )}
      {!imageUrl && children}
      {selectable && (
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity ${
            selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
          style={{ background: selected ? "rgba(12,16,4,0.28)" : "rgba(12,16,4,0.38)" }}
        >
          <span
            className="text-[12px] font-bold px-3 py-1.5 rounded-full"
            style={{ background: selected ? "#C6FF5E" : "#FFFFFF", color: "#0C1004" }}
          >
            {selected ? t("✓ Vald") : t("Klicka för att välja")}
          </span>
        </div>
      )}
      {selectable && selected && imageUrl && fieldEdit?.canRemove && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); fieldEdit.onRemove(); }}
          aria-label={t("Ta bort")}
          title={t("Ta bort")}
          className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full flex items-center justify-center shadow-md"
          style={{ background: "#D64545", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" /></svg>
        </button>
      )}
    </div>
  );
}

// Gör en CTA-knapp/text klickbar om sektionen har en ctaLink, enligt samma
// mönster som Header redan använder för menyn: onNavigate (chattredigeraren,
// ingen sidladdning) går först, annars en riktig <a href> mot basePath (en
// publicerad sida), annars en ren <span> — exakt som innan ctaLink fanns.
function CtaLink({
  link,
  newTab,
  basePath,
  onNavigate,
  className,
  style,
  children,
}: {
  link?: string;
  // Kundens val: true = nytt fönster, false = samma. Saknas det gäller
  // som förut: egna sidor i samma fönster, externa adresser i ett nytt.
  newTab?: boolean;
  basePath?: string;
  onNavigate?: (path: string) => void;
  className: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  if (!link) {
    return <span className={className} style={style}>{children}</span>;
  }
  const isExternal = /^https?:\/\//i.test(link);
  const opensNew = newTab ?? isExternal;
  if (onNavigate && !isExternal) {
    return (
      <button type="button" onClick={() => onNavigate(link)} className={className} style={style}>
        {children}
      </button>
    );
  }
  const href = isExternal ? link : basePath ? siteHref(basePath, link) : "#";
  return (
    <a href={href} target={opensNew ? "_blank" : undefined} rel={opensNew ? "noopener noreferrer" : undefined} className={className} style={style}>
      {children}
    </a>
  );
}

// Tre knappformer, valda per stilvariant (se lib/themeVariants.ts) —
// bestämmer hur varje call-to-action-knapp på sajten ser ut, inte bara
// hero-knappen. "pill"/"square" är fyllda (samma som den ursprungliga,
// enda formen som fanns innan), "underline" är en nedtonad textlänk med en
// accentfärgad linje under — håller textfärgen i sajtens vanliga bläckton
// (textColor) istället för accentfärgen själv, så den alltid är läsbar
// oavsett hur ljus/mörk kundens valda accentfärg råkar vara.
function CtaPill({
  accent,
  children,
  link,
  newTab,
  basePath,
  onNavigate,
  shape = "pill",
  textColor,
  colorOverride,
  size,
}: {
  accent: string;
  children: React.ReactNode;
  link?: string;
  newTab?: boolean;
  basePath?: string;
  onNavigate?: (path: string) => void;
  shape?: ButtonStyle;
  textColor?: string;
  // Fri hex-färg på JUST DEN HÄR knappen (Millie, se t.ex.
  // HeroSection.ctaColor i lib/contentModel.ts) — oberoende av sajtens
  // vanliga accentfärg. Till skillnad från accent (alltid en av kundens
  // egna, redan väl avvägda märkesfärger, därför den hårdkodade mörka
  // textfärgen nedan) kan colorOverride vara VILKEN hex som helst, så
  // textfärgen räknas ut automatiskt (se textOn) istället för att anta att
  // den alltid är ljus nog för mörk text.
  colorOverride?: string;
  // "sm" = den lilla knappen i menyn.
  size?: "sm";
}) {
  const props = ctaShapeProps(shape, accent, { textColor, colorOverride, size });
  return (
    <CtaLink link={link} newTab={newTab} basePath={basePath} onNavigate={onNavigate} className={props.className} style={props.style}>
      {children}
    </CtaLink>
  );
}

// Knappens utseende (form, fyllning, kantlinje) per knappstil. Delas av alla
// knappar på sajten — CtaPill ovan och formulärens skicka-knappar — så att en
// ändrad knappstil slår igenom överallt.
function ctaShapeProps(
  shape: ButtonStyle,
  accent: string,
  opts: { textColor?: string; colorOverride?: string; size?: "sm" } = {}
): { className: string; style: React.CSSProperties } {
  const { textColor, colorOverride, size } = opts;
  const fill = colorOverride || accent;
  if (shape === "underline") {
    // Texten sitter på SIDANS bakgrund (inte ovanpå fyllningen): bara linjen
    // under har knappens färg, texten är alltid den vanliga bläcktonen.
    return {
      className: `inline-flex items-center font-semibold uppercase tracking-[0.07em] pb-1 border-b-2 ${size === "sm" ? "text-[12px] whitespace-nowrap" : "text-[13.5px]"}`,
      style: { borderColor: fill, color: textColor, background: "transparent" },
    };
  }
  const sizeCls = size === "sm" ? "text-[13px] px-5 py-2.5" : "text-[14px] px-7 py-3.5";
  if (shape === "soft") {
    return {
      className: `inline-block font-semibold whitespace-nowrap rounded-xl ${sizeCls}`,
      style: textColor === "#FFFFFF"
        ? { background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.55)", backdropFilter: "blur(6px)", color: "#FFFFFF" }
        : { background: `color-mix(in srgb, ${fill} 20%, transparent)`, border: `1px solid color-mix(in srgb, ${fill} 45%, transparent)`, color: textColor },
    };
  }
  if (shape === "outline") {
    return {
      className: `inline-block font-semibold whitespace-nowrap rounded-full ${sizeCls}`,
      style: { background: "transparent", border: `1.5px solid ${textColor === "#FFFFFF" ? "#FFFFFF" : fill}`, color: textColor },
    };
  }
  return {
    className: `inline-block font-semibold whitespace-nowrap ${sizeCls} ${shape === "square" ? "rounded-md" : shape === "rounded" ? "rounded-xl" : "rounded-full"}`,
    style: {
      background: shape === "gradient" ? `linear-gradient(135deg, ${fill}, color-mix(in srgb, ${fill} 70%, transparent))` : fill,
      // Utan egen färg: mörk text — utom på riktigt mörka accentfärger.
      color: colorOverride ? textOn(colorOverride) : relativeLuminance(hexToRgb(fill)) < 0.18 ? "#F5F4F1" : "#17171A",
    },
  };
}

// Beskrivs i SitePreview-kommentaren nedan (samma "editable"-koncept) —
// pekar exakt ut en bild i innehållsmodellen, se ImageSelection i
// app/api/sites/edit/route.ts (samma form, hålls i synk för hand).
type ImageSelection = {
  pagePath: string;
  sectionId: string;
  kind: "hero" | "gridItem" | "galleryItem";
  itemIndex?: number;
  label: string;
};

// Samma idé, fast för ETT ENSKILT textfält (rubrik, brödtext, ett citat …)
// istället för en hel sektion — "field" matchar EXAKT fältnamnet i
// innehållsmodellen (lib/contentModel.ts), t.ex. "headline" eller
// "items.1.title" för en rad i en lista, så /api/sites/edit kan peka
// Claude rakt på rätt JSON-nod utan att behöva gissa.
type FieldSelection = {
  pagePath: string;
  sectionId: string;
  field: string;
  label: string;
};

function snippet(text: string, max = 44): string {
  const t = (text || "").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

// Gör att den markerade texten/knappen får små redigeringsknappar (penna,
// länk) direkt i förhandsvisningen. Sätts bara av chattredigeraren
// (/redigera); överallt annars är den null och inget extra visas.
export type FieldEditActions = {
  canEditText: boolean;
  onEditText: () => void;
  canEditLink: boolean;
  onEditLink: () => void;
  canTestLink: boolean;
  onTestLink: () => void;
  canPickIcon: boolean;
  onPickIcon: () => void;
  // Papperskorg bredvid pennan: tar bort det markerade (EditorView frågar först).
  canRemove: boolean;
  onRemove: () => void;
  // Markerade ord i en text kan göras till en länk.
  canLinkSelection: boolean;
  onLinkSelection: (text: string) => void;
};
export const FieldEditContext = createContext<FieldEditActions | null>(null);

// Tunt klickbart omslag runt ETT textfält — samma grundmönster som
// ImageOrArt (hover visar "Klicka för att välja", vald visar en bock),
// fast ritat som en ram runt texten istället för ovanpå en bild. "as"
// väljer vilken tagg själva texten renderas med (h1/h2/p/div …) så
// typografin blir exakt densamma som innan fältet blev klickbart.
// Gör e-postadresser och telefonnummer i vanlig text klickbara (mailto:/tel:).
const CONTACT_RE = /([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})|(\+?\d[\d\s().-]{6,}\d)/g;
function linkifyContact(text: string): React.ReactNode {
  if (!text || (!text.includes("@") && !/\d{3}/.test(text))) return text;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  CONTACT_RE.lastIndex = 0;
  while ((m = CONTACT_RE.exec(text))) {
    const raw = m[0];
    let href: string | null = null;
    if (m[1]) href = `mailto:${raw}`;
    else {
      const digits = raw.replace(/[^\d]/g, "");
      if (digits.length >= 7 && digits.length <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) href = `tel:${raw.replace(/[^+\d]/g, "")}`;
    }
    if (!href) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<a key={m.index} href={href} className="underline decoration-1 underline-offset-2 hover:opacity-80" style={{ color: "inherit" }}>{raw}</a>);
    last = m.index + raw.length;
  }
  if (out.length === 0) return text;
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
// Länkar inne i en text: [orden](mål). Målet är en sida på sajten (/kontakt),
// en webbadress, mailto: eller tel:. Allt annat visas som vanlig text, så ett
// felaktigt mål aldrig blir en farlig länk.
export const InlineLinkContext = createContext<{ basePath?: string; onNavigate?: (path: string) => void; editing?: boolean }>({});
const INLINE_LINK_RE = /\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g;
const SAFE_LINK_TARGET = /^(\/[^\s]*|https?:\/\/\S+|mailto:\S+|tel:\S+)$/i;
function InlineLink({ label, target }: { label: string; target: string }) {
  const ctx = useContext(InlineLinkContext);
  const cls = "underline decoration-1 underline-offset-2 hover:opacity-80";
  if (ctx.editing) return <span className={cls} style={{ color: "inherit" }} title={target}>{label}</span>;
  const external = /^(https?:|mailto:|tel:)/i.test(target);
  if (!external && ctx.onNavigate) {
    return <button type="button" onClick={() => ctx.onNavigate?.(target)} className={cls} style={{ color: "inherit", font: "inherit" }}>{label}</button>;
  }
  const href = external ? target : ctx.basePath ? siteHref(ctx.basePath, target) : "#";
  const newTab = /^https?:/i.test(target);
  return <a href={href} target={newTab ? "_blank" : undefined} rel={newTab ? "noopener noreferrer" : undefined} className={cls} style={{ color: "inherit" }}>{label}</a>;
}
function renderInlineLinks(text: string, plain: (s: string) => React.ReactNode): React.ReactNode {
  if (!text.includes("](")) return plain(text);
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  INLINE_LINK_RE.lastIndex = 0;
  while ((m = INLINE_LINK_RE.exec(text))) {
    if (!SAFE_LINK_TARGET.test(m[2])) continue;
    if (m.index > last) out.push(<Fragment key={`t${m.index}`}>{plain(text.slice(last, m.index))}</Fragment>);
    out.push(<InlineLink key={`l${m.index}`} label={m[1]} target={m[2]} />);
    last = m.index + m[0].length;
  }
  if (out.length === 0) return plain(text);
  if (last < text.length) out.push(<Fragment key="tend">{plain(text.slice(last))}</Fragment>);
  return <>{out}</>;
}
function linkifyChildren(node: React.ReactNode): React.ReactNode {
  if (typeof node === "string") return renderInlineLinks(node, linkifyContact);
  if (Array.isArray(node)) return node.map((c, i) => <Fragment key={i}>{linkifyChildren(c)}</Fragment>);
  return node;
}

type FieldProps = {
  editable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  as?: keyof JSX.IntrinsicElements;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
};
function Field(props: FieldProps) {
  if (!props.editable) {
    const Plain = props.as ?? "div";
    return <Plain className={props.className} style={props.style}>{linkifyChildren(props.children)}</Plain>;
  }
  return <FieldEditable {...props} />;
}
// Redigerbar variant, egen komponent så att dess hooks inte hamnar efter en tidig return.
function FieldEditable({
  selected,
  onSelect,
  as: Tag = "div",
  className,
  style,
  children,
}: FieldProps) {
  const t = useT();
  const Inner = Tag;
  const edit = useContext(FieldEditContext);
  // Ord som kunden markerat med musen i den här texten (för "Gör till länk").
  const [pickedWords, setPickedWords] = useState("");
  return (
    <div
      className="relative group/fld cursor-pointer"
      onMouseUp={() => {
        const sel = typeof window !== "undefined" ? window.getSelection() : null;
        const txt = sel && !sel.isCollapsed ? sel.toString().trim() : "";
        setPickedWords(txt && !txt.includes("\n") && txt.length <= 200 ? txt : "");
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
    >
      <Inner className={className} style={style}>
        {typeof children === "string" ? renderInlineLinks(children, (s) => s) : children}
      </Inner>
      <div
        className={`pointer-events-none absolute -inset-1 rounded transition-opacity ${
          selected ? "opacity-100" : "opacity-0 group-hover/fld:opacity-100"
        }`}
        style={{ outline: selected ? "2px solid #4A90D9" : "2px dashed #4A90D9", outlineOffset: "1px" }}
      />
      {selected && edit?.canRemove && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); edit.onRemove(); }}
          aria-label={t("Ta bort")}
          title={t("Ta bort")}
          className="absolute -top-4 right-4 z-10 w-7 h-7 rounded-full flex items-center justify-center shadow-md"
          style={{ background: "#D64545", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" /></svg>
        </button>
      )}
      {selected && edit?.canLinkSelection && pickedWords && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); const w = pickedWords; setPickedWords(""); edit.onLinkSelection(w); }}
          className="absolute -top-4 left-0 z-10 text-[11px] font-semibold rounded-full px-2.5 py-1 shadow-md whitespace-nowrap"
          style={{ background: "#4A90D9", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
        >
          {t("Gör orden till en länk")}
        </button>
      )}
      {selected && edit?.canEditText && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            edit.onEditText();
          }}
          aria-label={t("Ändra texten")}
          title={t("Ändra texten själv")}
          className="absolute -top-4 -right-4 z-10 w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-bold shadow-md"
          style={{ background: "#4A90D9", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
        >
          ✎
        </button>
      )}
    </div>
  );
}

// Klickbart omslag runt en ikon i ett rutnät: markerar ikonen och visar en
// liten knapp som öppnar ikonväljaren i redigeraren.
function IconField({ selected, onSelect, children }: { selected?: boolean; onSelect: () => void; children: React.ReactNode }) {
  const t = useT();
  const edit = useContext(FieldEditContext);
  return (
    <span
      className="relative inline-flex group/icn cursor-pointer"
      onClick={(e) => { e.stopPropagation(); onSelect(); }}
    >
      {children}
      <span
        className={`pointer-events-none absolute -inset-1.5 rounded-lg transition-opacity ${selected ? "opacity-100" : "opacity-0 group-hover/icn:opacity-100"}`}
        style={{ outline: selected ? "2px solid #4A90D9" : "2px dashed #4A90D9", outlineOffset: "1px" }}
      />
      {selected && edit?.canPickIcon && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); edit.onPickIcon(); }}
          className="absolute left-1/2 -translate-x-1/2 top-full mt-3 z-10 text-[11px] font-semibold rounded-full px-2.5 py-1 shadow-md whitespace-nowrap"
          style={{ background: "#4A90D9", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
        >
          {t("Byt ikon")}
        </button>
      )}
    </span>
  );
}

// Samma idé som Field, fast för en KNAPPTEXT (CtaPill/CtaLink) — en knapp
// gör redan något när man klickar på den (navigerar till länken, eller
// inget om den saknar länk), så att lägga Fields klick-för-att-markera
// direkt på knappen skulle krocka med det och göra det omöjligt att
// testa länken. Istället läggs en liten, alltid svagt synlig
// pennknapp i hörnet — klickar man DEN markeras knapptexten, klickar
// man knappen själv gör den precis vad den alltid gjort. Alltid svagt
// synlig (inte bara vid hover) så den går att upptäcka på mobil också,
// där det inte finns någon hover-status.
function FieldBadge({
  editable,
  selected,
  onSelect,
  children,
}: {
  editable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const edit = useContext(FieldEditContext);
  if (!editable) return <>{children}</>;
  return (
    // onClick (utan stopPropagation) på själva KNAPPEN (CtaPill/CtaLink)
    // skulle annars bubbla vidare upp till sektionens egen
    // klicka-för-att-välja (SectionBlock) och sätta en sektionsmarkering
    // EFTER att knappens egen onNavigate redan hunnit nollställa
    // markeringen i samma klick — nettot blev att man navigerade dit man
    // skulle, men satt kvar med en spökmarkering på den gamla sidan.
    // Stoppar bubblingen här, oavsett om klicket landade på knappen eller
    // pennan.
    <span
      className="relative inline-block group/ctafld"
      onClick={(e) => e.stopPropagation()}
      // Ett klick på själva knappen/länken markerar den (istället för att
      // följa länken) — precis som en vanlig text. Redigeringsknapparna
      // under den markerade knappen undantas.
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest?.("[data-fieldedit]")) return;
        e.preventDefault();
        e.stopPropagation();
        onSelect?.();
      }}
    >
      {children}
      <span
        className={`pointer-events-none absolute -inset-1.5 rounded-full transition-opacity ${
          selected ? "opacity-100" : "opacity-0 group-hover/ctafld:opacity-100"
        }`}
        style={{ outline: selected ? "2px solid #4A90D9" : "2px dashed #4A90D9", outlineOffset: "2px" }}
      />
      {selected && (edit?.canEditText || edit?.canEditLink || edit?.canTestLink || edit?.canRemove) && (
        <span data-fieldedit className="absolute left-1/2 -translate-x-1/2 top-full mt-2.5 z-10 flex gap-1.5 whitespace-nowrap">
          {edit?.canEditText && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); edit.onEditText(); }}
              className="text-[11px] font-semibold rounded-full px-2.5 py-1 shadow-md"
              style={{ background: "#4A90D9", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
            >
              {t("Text")}
            </button>
          )}
          {edit?.canEditLink && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); edit.onEditLink(); }}
              className="text-[11px] font-semibold rounded-full px-2.5 py-1 shadow-md"
              style={{ background: "#4A90D9", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
            >
              {t("Länk")}
            </button>
          )}
          {edit?.canRemove && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); edit.onRemove(); }}
              className="text-[11px] font-semibold rounded-full px-2.5 py-1 shadow-md"
              style={{ background: "#D64545", color: "#FFFFFF", border: "2px solid #FFFFFF" }}
            >
              {t("Ta bort")}
            </button>
          )}
          {edit?.canTestLink && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); edit.onTestLink(); }}
              className="text-[11px] font-semibold rounded-full px-2.5 py-1 shadow-md"
              style={{ background: "#FFFFFF", color: "#17171A", border: "2px solid #4A90D9" }}
            >
              {t("↗ Testa länken")}
            </button>
          )}
        </span>
      )}
    </span>
  );
}

// Bokningsflödet på sajten (BookingSection): välj paket, välj dag och tid,
// fyll i uppgifter. Egen toppnivåkomponent av samma skäl som
// ContactFormBlock (eget tillstånd får inte tappas vid omrendering). På den
// riktiga sajten (active) hämtas paket och lediga tider från
// /api/public/booking; i redigerarens förhandsvisning visas ett exempel så
// ägaren ser hur det blir, utan att något sparas.
type BookingPkg = { id: string; name: string; description?: string | null; duration_min: number; price_sek?: number | null; image_url?: string | null };

function demoBookingData(t: (k: string) => string): { packages: BookingPkg[]; availability: Record<string, string[]> } {
  const availability: Record<string, string[]> = {};
  const base = new Date();
  base.setUTCHours(0, 0, 0, 0);
  let added = 0;
  for (let i = 2; added < 6 && i < 20; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const key = d.toISOString().slice(0, 10);
    availability[key] = [9, 10, 13, 14].map((h) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h - 1)).toISOString());
    added++;
  }
  return {
    packages: [
      { id: "demo-1", name: t("Första samtalet"), description: t("Vi går igenom era behov."), duration_min: 30, price_sek: 0 },
      { id: "demo-2", name: t("Fördjupning"), description: t("Tid för en grundlig genomgång."), duration_min: 60, price_sek: 1200 },
    ],
    availability,
  };
}

function BookingBlock({
  palette,
  accent,
  shape = "pill",
  siteId,
  active,
}: {
  section: BookingSection;
  palette: Palette;
  accent: string;
  shape?: ButtonStyle;
  siteId?: string;
  active: boolean;
}) {
  const t = useSiteT();
  const formBtn = ctaShapeProps(shape, accent, { textColor: palette.text });
  const { bcp47, currency, lang: siteLang } = useSiteLocale();
  const demo = !siteId; // saknar datakälla: visa exempel
  const preview = !!siteId && !active; // riktiga paket/tider, men ingen bokning sparas
  const [packages, setPackages] = useState<BookingPkg[] | null>(demo ? demoBookingData(t).packages : null);
  const [tz, setTz] = useState("Europe/Stockholm");
  const [terms, setTerms] = useState<string | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [pkg, setPkg] = useState<BookingPkg | null>(null);
  const [avail, setAvail] = useState<Record<string, string[]> | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [monthKey, setMonthKey] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [hp, setHp] = useState("");
  const [requireEmail, setRequireEmail] = useState(true);
  const [requirePhone, setRequirePhone] = useState(true);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState<{ startsAt: string; packageName: string; emailSent: boolean } | null>(null);

  useEffect(() => {
    if (demo) return;
    fetch(`/api/public/booking?siteId=${siteId}`)
      .then((r) => r.json())
      .then((d) => {
        setPackages(d.packages || []);
        setTerms(typeof d.terms === "string" && d.terms.trim() ? d.terms : null);
        if (d.timezone) setTz(d.timezone);
        setRequireEmail(d.requireEmail !== false);
        setRequirePhone(d.requirePhone !== false);
      })
      .catch(() => setPackages([]));
  }, [demo, siteId]);

  const choosePkg = async (p: BookingPkg) => {
    setPkg(p);
    setDate("");
    setTime("");
    setError("");
    setMonthKey("");
    setAvail(null);
    if (demo) return setAvail(demoBookingData(t).availability);
    try {
      const d = await (await fetch(`/api/public/booking?siteId=${siteId}&packageId=${p.id}`)).json();
      setAvail(d.availability || {});
      if (d.timezone) setTz(d.timezone);
    } catch {
      setAvail({});
    }
  };

  const fmtDay = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Intl.DateTimeFormat(bcp47, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(Date.UTC(y, m - 1, d)));
  };
  const fmtTime = (iso: string) => new Intl.DateTimeFormat(bcp47, { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const fmtLong = (iso: string) =>
    new Intl.DateTimeFormat(bcp47, { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkg || !time) return;
    setError("");
    if (demo || preview) {
      setConfirmed({ startsAt: time, packageName: pkg.name, emailSent: false });
      setStatus("sent");
      return;
    }
    setStatus("sending");
    try {
      const res = await fetch("/api/public/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, packageId: pkg.id, startsAt: time, name, email, phone, message, website: hp, acceptTerms, language: siteLang }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || t("Det gick inte att boka just nu."));
        setStatus("error");
        if (d.taken) choosePkg(pkg); // ladda om lediga tider
        return;
      }
      setConfirmed({ startsAt: d.booking.startsAt, packageName: d.booking.packageName, emailSent: !!d.emailSent });
      setStatus("sent");
    } catch {
      setError(t("Det gick inte att boka just nu. Försök igen."));
      setStatus("error");
    }
  };

  const card = { background: palette.cardBg, borderColor: palette.cardBorder, color: palette.text };
  const inputClass = "w-full px-4 py-3 rounded-xl border text-[14px] outline-none";
  const inputStyle = { borderColor: palette.cardBorder, background: palette.cardBg, color: palette.text };
  const stepTitle = "text-[12px] font-semibold tracking-[0.08em] uppercase mb-2.5";

  if (status === "sent" && confirmed) {
    return (
      <div className="rounded-2xl border p-6 text-center" style={card}>
        <div className="text-[18px] font-semibold mb-1.5">{t("Tack, din bokning är klar!")}</div>
        <div className="text-[14px]" style={{ color: palette.textDim }}>
          {confirmed.packageName} · {fmtLong(confirmed.startsAt)}
        </div>
        <div className="text-[13px] mt-3" style={{ color: palette.textDim }}>
          {demo || preview ? t("Det här är en förhandsvisning, ingen bokning har sparats.") : confirmed.emailSent ? t("En bekräftelse är skickad till din e-post.") : !email.trim() ? t("Spara gärna tiden.") : t("Spara gärna tiden. Bekräftelsemejlet kunde inte skickas just nu.")}
        </div>
      </div>
    );
  }

  if (packages === null) {
    return <div className="text-center text-[14px]" style={{ color: palette.textDim }}>{t("Hämtar bokningen …")}</div>;
  }
  if (packages.length === 0) {
    return (
      <div className="rounded-2xl border p-6 text-center text-[14px]" style={{ ...card, color: palette.textDim }}>
        {preview
          ? t("Du har inga synliga paket än. Lägg upp dem under Bokningar, så visas de här precis som besökarna ser dem.")
          : t("Det finns inga bokningsbara tider just nu. Kom gärna tillbaka snart.")}
      </div>
    );
  }

  const dayKeys = avail ? Object.keys(avail).filter((k) => (avail[k] || []).length > 0).sort() : [];
  const freeDays = new Set(dayKeys);
  const firstMonth = dayKeys.length ? dayKeys[0].slice(0, 7) : "";
  const lastMonth = dayKeys.length ? dayKeys[dayKeys.length - 1].slice(0, 7) : "";
  const curMonth = monthKey && monthKey >= firstMonth && monthKey <= lastMonth ? monthKey : firstMonth;
  const shiftMonth = (mk: string, d: number) => {
    const [y, m] = mk.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + d, 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const [cy, cm] = (curMonth || "2000-01").split("-").map(Number);
  const monthStart = new Date(Date.UTC(cy, cm - 1, 1));
  const daysInMonth = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  const lead = (monthStart.getUTCDay() + 6) % 7; // veckan börjar på måndag
  const monthTitle = new Intl.DateTimeFormat(bcp47, { timeZone: "UTC", month: "long", year: "numeric" }).format(monthStart);
  const weekdayLabels = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(bcp47, { timeZone: "UTC", weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + i)))
  );
  const cap = (x: string) => x.charAt(0).toLocaleUpperCase(bcp47) + x.slice(1);
  const fmtDayLong = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Intl.DateTimeFormat(bcp47, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(Date.UTC(y, m - 1, d)));
  };

  return (
    <div className="flex flex-col gap-6 text-left">
      {demo && (
        <div className="text-[12px] rounded-lg px-3 py-2 border border-dashed" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
          {t("Exempel: så här ser bokningen ut för besökarna. Era egna paket och tider lägger ni upp under Bokningar.")}
        </div>
      )}
      {preview && (
        <div className="text-[12px] rounded-lg px-3 py-2 border border-dashed" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
          {t("Förhandsvisning: det här är dina riktiga paket och lediga tider, så som besökarna ser dem. Ingen bokning sparas härifrån.")}
        </div>
      )}
      <div>
        <div className={stepTitle} style={{ color: palette.textDim }}>{t("1. Välj tjänst")}</div>
        <div className="grid gap-2.5 @3xl:grid-cols-2">
          {packages.map((p) => {
            const on = pkg?.id === p.id;
            return (
              <button
                type="button"
                key={p.id}
                onClick={() => choosePkg(p)}
                className={`rounded-xl border text-left overflow-hidden ${p.image_url ? "" : "p-4"}`}
                style={{ ...card, borderColor: on ? accent : palette.cardBorder, boxShadow: on ? `0 0 0 1.5px ${accent}` : undefined }}
              >
                {p.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt={p.name} className="w-full h-36 object-cover block" loading="lazy" {...imgProps(p.image_url, "480px")} />
                )}
                <div className={p.image_url ? "p-4" : ""}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-[14.5px]">{p.name}</span>
                  {p.price_sek != null && <span className="text-[13.5px] font-semibold">{p.price_sek === 0 ? t("Gratis") : formatMoney(p.price_sek, bcp47, currency)}</span>}
                </div>
                <div className="text-[12.5px] mt-0.5" style={{ color: palette.textDim }}>{p.duration_min} {t("minuter")}</div>
                {p.description && <div className="text-[13px] mt-1.5" style={{ color: palette.textDim }}>{p.description}</div>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {pkg && (
        <div>
          <div className={stepTitle} style={{ color: palette.textDim }}>{t("2. Välj dag och tid")}</div>
          {avail === null ? (
            <div className="text-[13.5px]" style={{ color: palette.textDim }}>{t("Hämtar lediga tider …")}</div>
          ) : dayKeys.length === 0 ? (
            <div className="text-[13.5px]" style={{ color: palette.textDim }}>{t("Det finns inga lediga tider för den här tjänsten just nu.")}</div>
          ) : (
            <div className="rounded-xl border p-4 @3xl:p-5 grid gap-5 @3xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" style={card}>
              {/* Kalender: lediga dagar markerade, som i de flesta bokningssystem */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <button type="button" aria-label={t("Föregående månad")} disabled={curMonth <= firstMonth} onClick={() => setMonthKey(shiftMonth(curMonth, -1))} className="w-8 h-8 rounded-full border flex items-center justify-center disabled:opacity-30" style={{ borderColor: palette.cardBorder }}>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
                  </button>
                  <div className="text-[14.5px] font-semibold">{cap(monthTitle)}</div>
                  <button type="button" aria-label={t("Nästa månad")} disabled={curMonth >= lastMonth} onClick={() => setMonthKey(shiftMonth(curMonth, 1))} className="w-8 h-8 rounded-full border flex items-center justify-center disabled:opacity-30" style={{ borderColor: palette.cardBorder }}>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {weekdayLabels.map((w, i) => (
                    <div key={i} className="text-[11px] font-semibold uppercase tracking-wide pb-1" style={{ color: palette.textDim }}>{w}</div>
                  ))}
                  {Array.from({ length: lead }).map((_, i) => <div key={`b${i}`} />)}
                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const key = `${curMonth}-${String(i + 1).padStart(2, "0")}`;
                    const free = freeDays.has(key);
                    const on = date === key;
                    return (
                      <button
                        type="button"
                        key={key}
                        disabled={!free}
                        onClick={() => { setDate(key); setTime(""); }}
                        aria-pressed={on}
                        className="aspect-square rounded-full text-[13.5px] flex items-center justify-center disabled:cursor-default"
                        style={{
                          background: on ? accent : free ? `color-mix(in srgb, ${accent} 14%, transparent)` : "transparent",
                          color: on ? "#fff" : free ? palette.text : palette.textDim,
                          fontWeight: free ? 700 : 400,
                          opacity: free ? 1 : 0.45,
                        }}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tider för vald dag i en egen ruta bredvid (under på smal skärm) */}
              <div className="rounded-lg border p-4 @3xl:border-0 @3xl:border-l @3xl:rounded-none @3xl:pl-5 @3xl:py-0 @3xl:pr-0" style={{ borderColor: palette.cardBorder }}>
                {date ? (
                  <>
                    <div className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: palette.textDim }}>{t("Lediga tider")}</div>
                    <div className="text-[15px] font-semibold mb-3">{cap(fmtDayLong(date))}</div>
                    <div className="grid grid-cols-3 @3xl:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pr-1">
                      {(avail[date] || []).map((iso) => {
                        const on = time === iso;
                        return (
                          <button
                            type="button"
                            key={iso}
                            onClick={() => setTime(iso)}
                            className="py-2.5 rounded-lg border text-[13.5px] font-semibold"
                            style={{ background: on ? accent : palette.cardBg, color: on ? "#fff" : palette.text, borderColor: on ? accent : palette.cardBorder }}
                          >
                            {fmtTime(iso)}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="h-full min-h-[96px] flex items-center justify-center text-center text-[13.5px]" style={{ color: palette.textDim }}>
                    {t("Välj en dag för att se lediga tider")}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {pkg && time && (
        <form onSubmit={submit} className="flex flex-col gap-3">
        <input type="text" name="website" value={hp} onChange={(e) => setHp(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} />
          <div className={stepTitle} style={{ color: palette.textDim }}>{t("3. Dina uppgifter")}</div>
          <div className="text-[13.5px] font-semibold">{pkg.name} · {fmtLong(time)}</div>
          <input type="text" placeholder={t("Namn")} required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} style={inputStyle} />
          <input type="email" placeholder={requireEmail ? t("E-post (hit skickas bekräftelsen)") : t("E-post (valfritt, hit skickas bekräftelsen)")} required={requireEmail} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} style={inputStyle} />
          <input type="tel" placeholder={requirePhone ? t("Telefon") : t("Telefon (valfritt)")} required={requirePhone} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} style={inputStyle} />
          <textarea placeholder={t("Meddelande (valfritt)")} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} className={`${inputClass} resize-none`} style={inputStyle} />
          {terms && (
            <div className="rounded-xl border p-3.5" style={{ borderColor: palette.cardBorder, background: palette.cardBg }}>
              <div className="text-[12px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: palette.textDim }}>{t("Villkor")}</div>
              <div className="whitespace-pre-line text-[13px] leading-relaxed max-h-[180px] overflow-y-auto pr-1" style={{ color: palette.text }}>{terms}</div>
              <label className="flex items-start gap-2.5 mt-3 text-[13.5px] font-semibold cursor-pointer">
                <input type="checkbox" required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 w-4 h-4 flex-shrink-0" style={{ accentColor: accent }} />
                <span>{t("Jag har läst och godkänner villkoren")}</span>
              </label>
            </div>
          )}
          {error && <div className="text-[13px] font-semibold" style={{ color: "#c0392b" }}>{error}</div>}
          <button type="submit" disabled={status === "sending"} className={`self-start disabled:opacity-60 ${formBtn.className}`} style={formBtn.style}>
            {status === "sending" ? t("Bokar …") : t("Boka tiden")}
          </button>
        </form>
      )}
      {error && !time && <div className="text-[13px] font-semibold" style={{ color: "#c0392b" }}>{error}</div>}
    </div>
  );
}

// Det RIKTIGA, ifyllbara kontaktformuläret (ContactFormSection) — en egen
// toppnivåkomponent (inte en nästlad funktion inne i SectionBlockInner)
// eftersom den har sitt eget useState för fälten/skickat-status: en
// nästlad komponent skulle få en NY komponent-identitet varje render av
// den omgivande sektionen och tappa sitt tillstånd (bli "osänt" igen) vid
// varje orelaterad omrendering av sidan.
function ContactFormBlock({
  section,
  palette,
  accent,
  shape = "pill",
  pagePath,
  siteId,
  active,
  editable,
  selected,
  onSelect,
}: {
  section: ContactFormSection;
  palette: Palette;
  accent: string;
  shape?: ButtonStyle;
  pagePath?: string;
  siteId?: string;
  // true bara på den RIKTIGA, publikt nåbara sajten (se siteId-kommentaren
  // i SectionBlockInner) — annars sparas inget skarpt vid "Skicka", bara
  // en lokal bekräftelse (för att kunna visa/testa utseendet i
  // chattredigeraren och /forslag-miniatyrerna).
  active: boolean;
  editable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const t = useSiteT();
  const formBtn = ctaShapeProps(shape, accent, { textColor: palette.text });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [hp, setHp] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !siteId) {
      setStatus("sent");
      return;
    }
    setStatus("sending");
    try {
      const res = await fetch("/api/public/form-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, pagePath, sectionId: section.id, name, email, message, website: hp }),
      });
      if (!res.ok) throw new Error("fel");
      setStatus("sent");
      setName("");
      setEmail("");
      setMessage("");
    } catch {
      setStatus("error");
    }
  };

  if (status === "sent") {
    return (
      <div
        className="rounded-2xl border p-6 text-center text-[14px]"
        style={{ background: palette.cardBg, borderColor: palette.cardBorder, color: palette.textDim }}
      >
        {t("Tack, ditt meddelande har skickats!")}
      </div>
    );
  }

  const inputClass = "w-full px-4 py-3 rounded-xl border text-[14px] outline-none";
  const inputStyle = { borderColor: palette.cardBorder, background: palette.cardBg, color: palette.text };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
        <input type="text" name="website" value={hp} onChange={(e) => setHp(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} />
      <input
        type="text"
        placeholder={t("Namn")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={inputClass}
        style={inputStyle}
      />
      <input
        type="email"
        placeholder={t("E-post")}
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className={inputClass}
        style={inputStyle}
      />
      <textarea
        placeholder={t("Meddelande")}
        required
        rows={4}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className={`${inputClass} resize-none`}
        style={inputStyle}
      />
      <FieldBadge editable={editable} selected={selected} onSelect={onSelect}>
        <button
          type="submit"
          disabled={status === "sending"}
          className={`disabled:opacity-60 ${formBtn.className}`}
          style={formBtn.style}
        >
          {status === "sending" ? "Skickar…" : section.submitLabel || "Skicka"}
        </button>
      </FieldBadge>
      {status === "error" && (
        <p className="text-[12.5px] text-center" style={{ color: "#C0392B" }}>
          {t("Något gick fel — försök igen.")}
        </p>
      )}
    </form>
  );
}

// Läsbar svensk etikett för en HEL sektion (inte en enskild bild) — visas i
// hover-/val-pillen nedan och skickas som selection.label till
// /api/sites/edit, så kunden kan klicka på t.ex. rubriken eller
// brödtexten i en sektion ("Om oss", en hero osv.) istället för att behöva
// beskriva i ord vilken del av sidan de menar — samma grundidé som
// bild-markeringen ovan, fast för text/hela sektionen.
// Facebook-flöde, Instagram-inlägg eller flödestjänst (Behold, Elfsight,
// SnapWidget) — se lib/socialEmbed.ts för vad som får visas. Allt detta
// sätter tredjepartscookies hos besökaren, så på den RIKTIGA sajten
// (gated = true) visas det först när besökaren godkänt "Alla cookies" i
// cookiebannern; tills dess en snygg platshållare. I redigeraren och
// förhandsvisningar visas flödet direkt så kunden ser vad besökarna får.
function loadScriptOnce(src: string, module = false) {
  if (typeof document === "undefined") return;
  if (document.querySelector(`script[src="${src}"]`)) return;
  const el = document.createElement("script");
  el.src = src;
  el.async = true;
  if (module) el.type = "module";
  document.head.appendChild(el);
}

function SocialFeedBlock({
  source,
  height,
  title,
  palette,
  gated,
}: {
  source: string;
  height?: number;
  title: string;
  palette: Palette;
  gated: boolean;
}) {
  const t = useSiteT();
  const embed = parseSocialEmbed(source);
  const [consent, setConsent] = useState(!gated);
  useEffect(() => {
    if (!gated) {
      setConsent(true);
      return;
    }
    const read = () => {
      try {
        setConsent(window.localStorage.getItem("yc_cookie_consent") === "all");
      } catch {
        setConsent(false);
      }
    };
    read();
    window.addEventListener("yc-cookie-consent", read);
    return () => window.removeEventListener("yc-cookie-consent", read);
  }, [gated]);

  useEffect(() => {
    if (!consent || !embed) return;
    if (embed.kind === "behold") loadScriptOnce("https://w.behold.so/widget.js", true);
    if (embed.kind === "elfsight") loadScriptOnce("https://elfsightcdn.com/platform.js");
  }, [consent, embed?.kind]);

  const box = (children: React.ReactNode) => (
    <div className="mx-auto w-full flex flex-col items-center gap-4">{children}</div>
  );
  const note = (text: string) => (
    <div className="text-[13px] text-center rounded-2xl border px-6 py-8 w-full" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
      {text}
    </div>
  );

  if (!embed) return note("Länken eller koden känns inte igen. Be Millie om hjälp att lägga in Facebook eller Instagram.");
  if (embed.kind === "instagramProfile") {
    return note("Ett helt Instagram-flöde kräver en flödestjänst, till exempel Behold, Elfsight eller SnapWidget. Klistra in koden därifrån, eller länka till enskilda inlägg.");
  }

  const kindLabel = embed.kind === "facebook" ? "Facebook" : "Instagram";
  if (!consent) {
    return (
      <div className="text-center rounded-2xl border px-6 py-9 w-full" style={{ borderColor: palette.cardBorder, background: palette.cardBg }}>
        <div className="text-[14px] font-semibold mb-1.5" style={{ color: palette.text }}>{t("{kind}-flödet visas när du godkänt cookies", { kind: kindLabel })}</div>
        <div className="text-[12.5px] mb-4 max-w-[420px] mx-auto" style={{ color: palette.textDim }}>
          {t("Flödet hämtas från {kind} och sätter deras cookies. Godkänn alla cookies för att se det direkt.", { kind: kindLabel })}
        </div>
        <button
          type="button"
          onClick={() => {
            try { window.localStorage.setItem("yc_cookie_consent", "all"); } catch {}
            try { window.dispatchEvent(new Event("yc-cookie-consent")); } catch {}
            setConsent(true);
          }}
          className="text-[12.5px] font-semibold px-4 py-2 rounded-lg bg-accent text-accent-ink"
        >
          {t("Godkänn och visa")}
        </button>
      </div>
    );
  }

  if (embed.kind === "facebook") {
    const h = Math.min(1000, Math.max(300, Math.round(height || 700)));
    const src =
      "https://www.facebook.com/plugins/page.php?href=" +
      encodeURIComponent(embed.pageUrl) +
      `&tabs=timeline&width=500&height=${h}&small_header=true&adapt_container_width=true&hide_cover=false&show_facepile=false`;
    return box(
      <iframe
        src={src}
        title={title}
        width="500"
        height={h}
        style={{ border: "none", overflow: "hidden", maxWidth: "100%", width: 500, background: "#fff", borderRadius: 12 }}
        loading="lazy"
        allow="encrypted-media"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }
  if (embed.kind === "instagramPosts") {
    return box(
      <div className="flex flex-wrap justify-center gap-5 w-full">
        {embed.codes.map((c) => (
          <iframe
            key={c}
            src={`https://www.instagram.com/p/${c}/embed`}
            title={`${title} ${c}`}
            width="400"
            height="520"
            style={{ border: "1px solid " + palette.cardBorder, maxWidth: "100%", width: 400, background: "#fff", borderRadius: 12 }}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ))}
      </div>
    );
  }
  if (embed.kind === "snapwidget") {
    return box(
      <iframe
        src={`https://snapwidget.com/embed/${embed.widgetId}`}
        title={title}
        className="snapwidget-widget"
        style={{ border: "none", overflow: "hidden", width: "100%", height: 480 }}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }
  if (embed.kind === "behold") {
    return box(<div className="w-full">{createElement("behold-widget", { "feed-id": embed.feedId })}</div>);
  }
  // elfsight
  return box(<div className="w-full">{createElement("div", { className: `elfsight-app-${embed.appId}`, "data-elfsight-app-lazy": "" })}</div>);
}

// Fältbeskrivningar som skickas till fieldSel — msg() registrerar nycklarna.
const FIELD_DESC_KEYS = [msg("rubriken"), msg("brödtexten"), msg("knapptexten"), msg("förtexten"), msg("texten i rutan"), msg("rubriken i rutan"), msg("citatet"), msg("namnet"), msg("adressen"), msg("den kursiva raden"), msg("telefonnumret"), msg("e-postadressen"), msg("bildtexten"), msg("texten"), msg("svaret"), msg("introtexten"), msg("frågan"), msg("nyckeltalet")];
void FIELD_DESC_KEYS;

function sectionLabel(section: Section, te: ReturnType<typeof useT>): string {
  const h = "heading" in section ? (section as { heading?: string }).heading ?? "" : "";
  switch (section.type) {
    case "hero":
      return section.headline ? te("hero-sektionen (“{h}”)", { h: section.headline }) : te("hero-sektionen");
    case "map":
      return h ? te("kartsektionen “{h}”", { h }) : te("kartsektionen");
    case "video":
      return h ? te("videosektionen “{h}”", { h }) : te("videosektionen");
    case "image":
      return te("bildsektionen");
    case "social":
      return h ? te("flödessektionen “{h}”", { h }) : te("flödessektionen");
    case "newsList":
      return te("nyhetssektionen “{h}”", { h });
    case "mosaic":
      return te("fotomosaiken");
    case "booking":
      return te("bokningssektionen “{h}”", { h });
    case "fixtures":
      return h ? te("matchsektionen “{h}”", { h }) : te("matchsektionen");
    case "menu":
      return h ? te("menysektionen “{h}”", { h }) : te("menysektionen");
    case "embed":
      return h ? te("inbäddningen “{h}”", { h }) : te("inbäddningen");
    case "about": case "grid": case "testimonials": case "cta": case "contact": case "gallery": case "team": case "faq": case "toggle": case "contactForm":
      return te("sektionen “{h}”", { h });
    default:
      return te("den här sektionen");
  }
}

function SectionBlockInner({
  section,
  accent,
  secondary,
  mode,
  palette: basePalette,
  alt,
  socialLinks,
  buttonShape: buttonShapeSite,
  heroEmphasis,
  nextBg,
  basePath,
  siteId,
  bookingSiteId,
  bookingPreviewSiteId,
  onNavigate,
  pagePath,
  editable,
  selectedImageKey,
  onSelectImage,
  selectedFieldKey,
  onSelectField,
  newsArticles,
  siteImages,
}: {
  section: Section;
  // Sajtens egna foton, till mosaiklayouterna (hero "mosaic", uppmaning "mosaic-glass").
  siteImages?: string[];
  accent: string;
  secondary: string[];
  mode: BackgroundMode;
  palette: Palette;
  alt: boolean;
  socialLinks?: SocialLink[];
  // Sajtens knappform (pill/square/underline, se lib/themeVariants.ts) —
  // vidarebefordras bara till CtaPill-anropen nedan.
  buttonShape: ButtonStyle;
  // true för startsidans första sektion — ger hero-layouterna en större,
  // mer dramatisk bild/rubrik oavsett vilken layout AI:n valt.
  heroEmphasis?: boolean;
  // Bakgrundsfärg på sektionen direkt under (bara satt när den skiljer sig från sidans bakgrund) — hero fade-bottom tonar ut mot den.
  nextBg?: string;
  // Vidarebefordras bara till CTA-knappen (se CtaLink) — samma
  // basePath/onNavigate som Header redan använder för menyn.
  basePath?: string;
  // Sajtens id i databasen — bara för att veta VART ett riktigt
  // kontaktformulär-inskick ska sparas (se ContactFormBlock nedan). Satt
  // ENDAST på den riktiga, publikt nåbara renderingen (se
  // SitePreview-kommentaren om siteId högre upp), aldrig i
  // chattredigerarens egen förhandsvisning eller /forslag-miniatyrerna —
  // annars skulle ett testklick i förhandsvisningen spara en skarp rad i
  // kundens formulärsvar.
  siteId?: string;
  // Satt på delade förhandsvisningar: där får besökaren göra RIKTIGA
  // bokningar (som sparas i kalendern) fast inget annat sparas.
  bookingSiteId?: string;
  // Redigerarens förhandsvisning: visar sajtens RIKTIGA paket och lediga
  // tider (så ägaren ser det besökaren ser) men sparar ingen bokning.
  bookingPreviewSiteId?: string;
  onNavigate?: (path: string) => void;
  // Vilken sida sektionen tillhör — bara satt när editable (se nedan),
  // skickas med i selection-objektet så /api/sites/edit vet vilken sida
  // den markerade bilden ligger på.
  pagePath?: string;
  // Klicka-för-att-välja-bild, bara aktivt i chattredigeraren (/redigera)
  // — se SitePreview-proppen med samma namn.
  editable?: boolean;
  selectedImageKey?: string | null;
  onSelectImage?: (sel: ImageSelection & { key: string }) => void;
  selectedFieldKey?: string | null;
  onSelectField?: (sel: FieldSelection & { key: string }) => void;
  // Bara använt av "newsList" nedan — se NewsArticleDetail-kommentaren
  // för varför artiklarna inte ligger i content.pages.
  newsArticles?: NewsArticle[];
}) {
  const t = useSiteT();
  const te = useT();
  // Sektionens EGEN fria hex-bakgrundsfärg (Millie, se Section.bgColor i
  // lib/contentModel.ts) — satt via chattredigeraren, oberoende av sidans
  // (SitePageContent.backgroundMode) eller sajtens (theme.backgroundMode)
  // läge. `palette` skuggas här till den uträknade kontrastsäkra varianten
  // (se buildContrastPalette ovan) — ALLA `palette.xxx`-användningar längre
  // ner i den här funktionen (kort/text/kantfärger, i varenda layout-gren)
  // får då automatiskt rätt färger utan att varje gren behöver ändras för
  // sig, precis som innan den här funktionen fick en egen `bgColor`.
  // En egen knappstil på just den här sektionen (section.ctaStyle) går före sajtens.
  const buttonShape: ButtonStyle = (section as { ctaStyle?: ButtonStyle }).ctaStyle ?? buttonShapeSite;
  const sectionBgColor = (section as { bgColor?: string }).bgColor;
  const palette = sectionBgColor ? buildContrastPalette(sectionBgColor) : basePalette;
  const sectionBg = sectionBgColor ?? (alt ? palette.bgAlt : undefined);
  const art = artBackground(mode, accent, secondary);

  // Stabil nyckel för en bild inom sidan — hero finns högst en gång per
  // sektion, grid-rutor är index-adresserade (ingen egen id i
  // lib/contentModel.ts).
  const heroKey = `${pagePath}::hero::${section.id}`;
  const gridItemKey = (i: number) => `${pagePath}::grid::${section.id}::${i}`;
  const heroSelection: (ImageSelection & { key: string }) | undefined =
    editable && pagePath
      ? { key: heroKey, pagePath, sectionId: section.id, kind: "hero", label: "hero-bilden" }
      : undefined;
  const gridItemSelection = (i: number, title: string): (ImageSelection & { key: string }) | undefined =>
    editable && pagePath
      ? { key: gridItemKey(i), pagePath, sectionId: section.id, kind: "gridItem", itemIndex: i, label: `bilden i rutan "${title}"` }
      : undefined;
  // Samma idé, för en bild i ett bildspel/galleri (gallery-sektionen) —
  // bildrutorna saknar egen titel att peka ut med, så etiketten räknar
  // bara upp vilken bild i galleriet det är.
  const galleryItemKey = (i: number) => `${pagePath}::gallery::${section.id}::${i}`;
  const galleryItemSelection = (i: number): (ImageSelection & { key: string }) | undefined =>
    editable && pagePath
      ? { key: galleryItemKey(i), pagePath, sectionId: section.id, kind: "galleryItem", itemIndex: i, label: `bild ${i + 1} i galleriet` }
      : undefined;

  // Foto på en person i personsektionen (team) — samma bildtyp som
  // galleriet, adresserad med index i sektionens items.
  const teamItemSelection = (i: number, name: string): (ImageSelection & { key: string }) | undefined =>
    editable && pagePath
      ? { key: `${pagePath}::team::${section.id}::${i}`, pagePath, sectionId: section.id, kind: "galleryItem", itemIndex: i, label: `fotot på ${name || `person ${i + 1}`}` }
      : undefined;

  // field matchar EXAKT egenskapsnamnet i innehållsmodellen (se
  // FieldSelection-kommentaren ovan) — "items.1.title" för rad 2 i en
  // lista, annars bara fältnamnet rakt av. desc är den svenska
  // människoläsbara delen av etiketten ("rubriken", "brödtexten" …).
  const fieldSel = (field: string, text: string | undefined, desc: string, itemIndex?: number): (FieldSelection & { key: string }) | undefined => {
    if (!editable || !pagePath || !text) return undefined;
    const fullField = itemIndex !== undefined ? `items.${itemIndex}.${field}` : field;
    return {
      key: `${pagePath}::field::${section.id}::${fullField}`,
      pagePath,
      sectionId: section.id,
      field: fullField,
      label: `${te(desc)} (“${snippet(text)}”)`,
    };
  };

  // Nyckeltal (stats) är index-adresserade som "stats.0", "stats.1" …;
  // hela talet (värde + etikett) markeras som ett fält.
  const statField = (i: number, stat: { value: string; label: string }) => {
    const sel = fieldSel(`stats.${i}`, `${stat.value} ${stat.label}`, "nyckeltalet");
    return {
      selected: !!sel && selectedFieldKey === sel.key,
      onSelect: () => { sel && onSelectField?.(sel); },
    };
  };
  // "Läs mer →"-länken (about image-full/image-stats: ctaLink, grid-rutor: link).
  const readMoreField = (field: string, desc: string, itemIndex?: number, label?: string) => {
    const sel = fieldSel(field, `${label || "Läs mer"} →`, desc, itemIndex);
    return {
      editable,
      selected: !!sel && selectedFieldKey === sel.key,
      onSelect: () => { sel && onSelectField?.(sel); },
    };
  };

  // Bara använd av "faq" nedan — vilken fråga som är utfälld just nu.
  // Ligger ovillkorat här (inte i case "faq") eftersom React Hooks måste
  // anropas i samma ordning varje render, oavsett sektionstyp.
  const [faqOpenIndex, setFaqOpenIndex] = useState<number | null>(0);
  // Bara använd av "toggle" nedan — vilka rutor som är utfällda (flera samtidigt).
  const [toggleOpen, setToggleOpen] = useState<Record<number, boolean>>({});
  // Bara använd av toggle-layouten "tabs": vald flik och vilka flikar som har "Läs mer" öppet.
  const [tabIdx, setTabIdx] = useState(0);
  const [tabMore, setTabMore] = useState<Record<number, boolean>>({});
  // Bara använd av "newsList" nedan — vilken kategori besökaren filtrerat
  // till (null = alla). Samma skäl som ovan till att den ligger ovillkorat.
  const [newsCategoryFilter, setNewsCategoryFilter] = useState<string | null>(null);
  // Bara använd av testimonials-layouten "carousel-arrows" nedan — vilket
  // citat som visas just nu. Samma skäl som ovan till att den ligger
  // ovillkorat (React Hooks måste anropas i samma ordning varje render).
  const [testimonialIndex, setTestimonialIndex] = useState(0);

  // Sektioner som INTE själva sätter en explicit textfärg litar på den
  // ÄRVDA färgen från sidans rot-div (SitePreview-funktionens
  // style={{color: palette.text}}, se den riktiga PALETTES-varianten
  // högre upp). Det funkar fint så länge sektionen använder sidans egen
  // bakgrund — men har sektionen en egen, fri bgColor (se ovan) kan den
  // ärvda textfärgen vara helt fel (t.ex. mörk text på en mörk bgColor,
  // osynlig). Hela switchen nedan görs därför till en IIFE och resultatet
  // slås in i en egen <div style={{color: palette.text}}> ENDAST när
  // bgColor är satt — annars är det exakt sammaträd som innan (ingen
  // extra div, ingen risk att påverka befintlig layout).
  const node = (() => {
  switch (section.type) {
    case "hero": {
      const layout = section.layout || "centered";

      if (layout === "collage") {
        // Finjusterat efter kundens exakta referenskod (en statisk
        // HTML/CSS-fil kundens ChatGPT hade genererat från samma
        // referensbild): huvudfotot tar ca 58% av bredden och nästan
        // hela höjden, men är INTE flush mot högerkanten (en marginal
        // kvar där, som i referensen) — istället för föregående version
        // där det var 60/80 flush mot kanten. Ett andra, mindre foto
        // (ca 32% bredd) ligger nere till vänster med en ram i SIDANS
        // EGEN bakgrundsfärg (inte vit som tidigare) så det ser
        // "urklippt" mot bakgrunden ut, exakt som i referenskoden. Och i
        // nedre högra hörnet ligger inte längre ett tredje foto — i
        // referensen är det ett flytande TEXTKORT (en kort checklista),
        // så den rutan återanvänder hero-stats istället för en bild.
        // Den gamla toppvänster-bilden (collageA) är inte med längre i
        // den här kompositionen.
        const [, collageB] = section.collageImageUrls || [];
        const stats = section.stats || [];
        return (
          // Extra marginal NEDÅT (mer än uppåt) — kunden tyckte nästa
          // sektion kom för nära bildkollaget. Bara den här layouten
          // påverkas, inte heroens övriga lägen.
          <div className="grid @3xl:grid-cols-2 gap-10 @3xl:gap-16 items-center px-8 @3xl:px-14 pt-14 @3xl:pt-20 pb-20 @3xl:pb-28">
            <div className={`relative ${heroEmphasis ? "h-[400px] @3xl:h-[520px]" : "h-[320px] @3xl:h-[420px]"}`}>
              {/* Varje ruta i kollaget är EN EGEN absolut-positionerad och
                  -storlekssatt wrapper, med ImageOrArt i "fill"-läge
                  INUTI den — ImageOrArt sätter alltid sin egen "relative"
                  som grundklass, och den vinner över en "absolute" som
                  bara skickas in via className (se kommentaren vid
                  ImageOrArt-definitionen ovan) oavsett klassordning, så
                  positioneringen måste läggas på en egen wrapper istället. */}
              <div className="absolute right-[6%] top-0 w-[58%] h-[92%]">
                <ImageOrArt
                  imageUrl={section.imageUrl}
                  art={art}
                  fill
                  className="rounded-2xl shadow-[0_26px_52px_rgba(0,0,0,0.22)]"
                  selectable={editable}
                  selected={!!heroSelection && selectedImageKey === heroSelection.key}
                  onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
                />
              </div>
              <div
                className="absolute left-[3%] bottom-0 w-[32%] h-[45%] z-10 rounded-xl shadow-[0_14px_28px_rgba(0,0,0,0.18)] overflow-hidden"
                style={{ border: `10px solid ${palette.bg}` }}
              >
                <ImageOrArt imageUrl={collageB} art={art} fill selectable={false} />
              </div>
              {stats.length > 0 && (
                // Referensens flytande "checklista"-kort — textkort, inte
                // ett tredje foto. Återanvänder hero-stats (samma fält
                // som "quad" ovan) som tre korta rader med en liten
                // accentfärgad prick, snarare än stora nyckeltalssiffror,
                // eftersom kortet är litet (precis som i referensens
                // 250px-breda kort).
                <div
                  className="absolute right-0 bottom-0 z-20 rounded-tl-xl px-5 py-5 max-w-[220px] shadow-[0_14px_32px_rgba(0,0,0,0.16)]"
                  style={{ background: `${palette.cardBg}EB` }}
                >
                  {stats.slice(0, 3).map((stat, i) => (
                    <Field key={i} editable={editable} as="div" className={`flex items-start gap-2 text-[12.5px] leading-snug ${i > 0 ? "mt-2.5" : ""}`} {...statField(i, stat)}>
                      <span className="mt-[2px] text-[12px] font-bold flex-shrink-0" style={{ color: accent }}>✓</span>
                      <span style={{ color: palette.text }}>
                        <span className="font-heading ycs-stat font-semibold">{stat.value}</span>{" "}
                        <span style={{ color: palette.textDim }}>{stat.label}</span>
                      </span>
                    </Field>
                  ))}
                </div>
              )}
            </div>
            <div>
              {section.eyebrow && (
                <div className="flex items-center gap-3 mb-4">
                  <span className="w-8 h-px" style={{ background: accent }} />
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[11.5px] tracking-[0.14em] font-semibold"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                    onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                  >
                    {section.eyebrow.toUpperCase()}
                  </Field>
                </div>
              )}
              <Field
                editable={editable}
                as="h1"
                className={`font-heading leading-[1.08] mb-5 ${heroEmphasis ? "text-[length:calc(40px*var(--ycs-ts,1))] @3xl:text-[length:calc(54px*var(--ycs-ts,1))]" : "text-[length:calc(32px*var(--ycs-ts,1))] @3xl:text-[length:calc(42px*var(--ycs-ts,1))]"}`}
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
                {section.headlineEmphasis && (
                  <>
                    <br />
                    <Field
                      editable={editable}
                      as="span"
                      className="italic"
                      selected={selectedFieldKey === fieldSel("headlineEmphasis", section.headlineEmphasis, "den kursiva raden")?.key}
                      onSelect={() => { const s = fieldSel("headlineEmphasis", section.headlineEmphasis, "den kursiva raden"); s && onSelectField?.(s); }}
                    >
                      {section.headlineEmphasis}
                    </Field>
                  </>
                )}
              </Field>
              <Field
                editable={editable}
                as="p"
                className={`leading-relaxed mb-7 max-w-[460px] ${heroEmphasis ? "text-[16.5px]" : "text-[15px]"}`}
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
                <FieldBadge
                  editable={editable}
                  selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                  onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                >
                  <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                    {section.ctaLabel}
                  </CtaPill>
                </FieldBadge>
              )}
            </div>
          </div>
        );
      }

      if (layout === "quad") {
        // HELT ombyggd efter kundens pixel-exakta referenskod ("Lumora —
        // Split Screen Template") — det ursprungliga 2x2-rutnäts-försöket
        // (tre bilder + två tonade textrutor) var vår egen, mindre lyckade
        // tolkning av en skärmdump ("känns lite snedvriden" / "känns
        // utzoomad", återkommande kundfeedback). Referenskoden visar att
        // det faktiskt är en vanlig DELAD hero (text vänster, EN bild
        // höger som täcker hela höjden) plus ett litet flytande
        // "AI-verktyg"-kort nere på bilden — inte ett bildkollage. Samma
        // fält som förut (eyebrow/headline/headlineEmphasis/body/cta),
        // plus stats återanvänd som en kort bock-rad under knappen
        // (referensens "No credit card required / AI powered / Publish
        // in minutes") istället för nyckeltalssiffror — ingen ny
        // AI-genererad data krävs, bara en annan presentation av samma
        // fält. Det flytande kortets text är ren dekoration (som
        // "01 — 03"-sidnumreringen i "editorial" ovan), inte kundinnehåll.
        const stats = section.stats || [];
        return (
          <div className="grid @3xl:grid-cols-2 items-stretch">
            <div className="flex flex-col justify-center items-start px-8 @3xl:px-14 py-14 @3xl:py-0">
              {section.eyebrow && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[11px] tracking-[0.18em] font-semibold mb-4"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                  onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                >
                  {section.eyebrow.toUpperCase()}
                </Field>
              )}
              <Field
                editable={editable}
                as="h1"
                className={`font-heading leading-[0.96] tracking-tight mb-6 ${heroEmphasis ? "text-[length:calc(46px*var(--ycs-ts,1))] @3xl:text-[length:calc(66px*var(--ycs-ts,1))]" : "text-[length:calc(36px*var(--ycs-ts,1))] @3xl:text-[length:calc(50px*var(--ycs-ts,1))]"}`}
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
                {section.headlineEmphasis && (
                  <>
                    {" "}
                    <Field
                      editable={editable}
                      as="span"
                      className="block"
                      selected={selectedFieldKey === fieldSel("headlineEmphasis", section.headlineEmphasis, "den kursiva raden")?.key}
                      onSelect={() => { const s = fieldSel("headlineEmphasis", section.headlineEmphasis, "den kursiva raden"); s && onSelectField?.(s); }}
                    >
                      {section.headlineEmphasis}
                    </Field>
                  </>
                )}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[15px] @3xl:text-[16px] leading-relaxed mb-8 max-w-[440px]"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
                <FieldBadge
                  editable={editable}
                  selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                  onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                >
                  <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                    {section.ctaLabel}
                  </CtaPill>
                </FieldBadge>
              )}
              {stats.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-8 text-[12px]" style={{ color: palette.textDim }}>
                  {stats.slice(0, 3).map((stat, i) => (
                    <Field key={i} editable={editable} as="span" className="flex items-center gap-1.5" {...statField(i, stat)}>
                      <span className="font-bold" style={{ color: accent }}>✓</span>
                      {stat.label}
                    </Field>
                  ))}
                </div>
              )}
            </div>
            <div className={`relative ${heroEmphasis ? "h-[360px]" : "h-[300px]"} @3xl:h-auto`}>
              <ImageOrArt
                imageUrl={section.imageUrl}
                art={art}
                fill
                dark
                selectable={editable}
                selected={!!heroSelection && selectedImageKey === heroSelection.key}
                onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
              />
              {/* Flytande kort — INTE om "skapa en sajt med AI" längre
                  (kundfeedback: kortet ska handla om KUNDENS verksamhet,
                  inte om hur sajten gjordes). Visar förtexten (eyebrow,
                  samma riktiga AI-skrivna textfält som resten av heron —
                  t.ex. "Fritid och äventyr") och, om det finns, det
                  första nyckeltalet som en kort andra rad. Ingen bild
                  behövs — rubriken ensam räcker för att kortet ska kännas
                  meningsfullt, så det visas bara om eyebrow finns. */}
              {section.eyebrow && (
                <div
                  className="absolute left-1/2 -translate-x-1/2 bottom-5 @3xl:bottom-8 flex items-center gap-3 px-4 py-3.5 rounded-xl max-w-[88%] @3xl:max-w-[360px] shadow-[0_20px_50px_rgba(0,0,0,0.22)]"
                  style={{ background: "rgba(255,255,255,0.94)" }}
                >
                  <span
                    className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 text-[15px] font-heading font-semibold"
                    style={{ background: `${accent}22`, color: accent }}
                  >
                    {section.eyebrow.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <Field
                      editable={editable}
                      as="div"
                      className="text-[12.5px] font-semibold truncate"
                      style={{ color: "#17171A" }}
                      selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                      onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                    >
                      {section.eyebrow}
                    </Field>
                    {stats[0] && (
                      <Field editable={editable} as="div" className="text-[11px] truncate" style={{ color: "#6E6C68" }} {...statField(0, stats[0])}>
                        {stats[0].label}
                      </Field>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      }

      if (layout === "editorial") {
        // Kundens nya referens ("Atelier"-mallen, en pixel-exakt
        // HTML/CSS-fil) — ett designstudio-portfolio-intryck: luftig
        // rubrik till vänster, en stor STÅENDE bild till höger som tar
        // nästan hela hero-höjden, ett mindre andra foto lager-på-lager
        // nere i bildens vänstra hörn (samma princip som "collage"/"quad"
        // ovan — ETT extra foto, index 0 i collageImageUrls), och en
        // liten dekorativ sidnumrering ("01 — 03") i bildens nedre
        // hörn — ren dekoration, ingen riktig karusell, men ger samma
        // redaktionella känsla som referensen utan att hitta på data.
        const [editorialSmall] = section.collageImageUrls || [];
        return (
          <div className="grid @3xl:grid-cols-[1fr_1.05fr] gap-10 @3xl:gap-14 items-stretch px-8 @3xl:px-14 pt-14 @3xl:pt-20 pb-16 @3xl:pb-20">
            {/* items-start — annars sträcker flex-kolumnen knappen (den
                blir en flex-item och "stretch" är flex-default för
                korsaxeln) till hela bredden, trots att CtaPill själv är
                "inline-block". Samma risk finns i princip i "quad" ovan,
                men råkar inte synas där eftersom knappen är sista
                barnet i en redan smal panel. */}
            <div className="flex flex-col justify-center items-start @3xl:py-10">
              {section.eyebrow && (
                <div className="flex items-center gap-3 mb-5">
                  <span className="w-11 h-px" style={{ background: accent }} />
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[11px] tracking-[0.14em] font-semibold"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                    onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                  >
                    {section.eyebrow.toUpperCase()}
                  </Field>
                </div>
              )}
              <Field
                editable={editable}
                as="h1"
                className={`font-heading leading-[0.98] tracking-tight mb-6 ${heroEmphasis ? "text-[length:calc(48px*var(--ycs-ts,1))] @3xl:text-[length:calc(76px*var(--ycs-ts,1))]" : "text-[length:calc(38px*var(--ycs-ts,1))] @3xl:text-[length:calc(56px*var(--ycs-ts,1))]"}`}
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
                {section.headlineEmphasis && (
                  <>
                    <br />
                    <Field
                      editable={editable}
                      as="span"
                      className="italic"
                      style={{ color: accent }}
                      selected={selectedFieldKey === fieldSel("headlineEmphasis", section.headlineEmphasis, "den kursiva raden")?.key}
                      onSelect={() => { const s = fieldSel("headlineEmphasis", section.headlineEmphasis, "den kursiva raden"); s && onSelectField?.(s); }}
                    >
                      {section.headlineEmphasis}
                    </Field>
                  </>
                )}
              </Field>
              <Field
                editable={editable}
                as="p"
                className={`leading-relaxed mb-8 max-w-[440px] ${heroEmphasis ? "text-[16px]" : "text-[14.5px]"}`}
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
                <FieldBadge
                  editable={editable}
                  selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                  onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                >
                  <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                    {section.ctaLabel}
                  </CtaPill>
                </FieldBadge>
              )}
            </div>
            <div className={`relative ${heroEmphasis ? "h-[420px] @3xl:h-[640px]" : "h-[340px] @3xl:h-[520px]"}`}>
              <ImageOrArt
                imageUrl={section.imageUrl}
                art={art}
                fill
                className="rounded-2xl shadow-[0_26px_52px_rgba(0,0,0,0.22)]"
                selectable={editable}
                selected={!!heroSelection && selectedImageKey === heroSelection.key}
                onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
              />
              <div
                className="absolute left-4 bottom-4 @3xl:left-6 @3xl:bottom-6 w-[38%] @3xl:w-[34%] aspect-[4/3] rounded-xl shadow-[0_14px_28px_rgba(0,0,0,0.22)] overflow-hidden"
                style={{ border: `6px solid ${palette.bg}` }}
              >
                <ImageOrArt imageUrl={editorialSmall} art={art} fill selectable={false} />
              </div>
              {/* Rent dekorativ sidnumrering — samma känsla som referensens
                  "01 / 03"-karusellindikator, men utan egen funktion (ingen
                  riktig bildkaruell att räkna). */}
              <div
                className="absolute right-4 bottom-4 @3xl:right-6 @3xl:bottom-6 flex items-center gap-2 px-3 py-1.5 rounded-full text-[10.5px] tracking-[0.1em] font-semibold"
                style={{ background: "rgba(255,255,255,0.88)", color: palette.text }}
              >
                01 — 03
              </div>
            </div>
          </div>
        );
      }

      if (layout === "split-left" || layout === "split-right") {
        const imageFirst = layout === "split-left";
        const imageCol = (
          <div className="relative">
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              className={heroEmphasis ? "h-[420px] @3xl:h-[600px]" : "h-[320px] @3xl:h-[440px]"}
              selectable={editable}
              selected={!!heroSelection && selectedImageKey === heroSelection.key}
              onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
            />
            <HeroTint mode={mode} />
          </div>
        );
        const textCol = (
          <div className={`flex flex-col justify-center items-start px-8 @3xl:px-14 ${heroEmphasis ? "py-10 @3xl:py-0" : "py-10"} ${imageFirst ? "@3xl:text-left" : "@3xl:text-right @3xl:items-end"}`}>
            {section.eyebrow && (
              <Field
                editable={editable}
                as="div"
                className="text-[12px] tracking-[0.12em] font-semibold mb-3"
                style={{ color: accent }}
                selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
              >
                {section.eyebrow.toUpperCase()}
              </Field>
            )}
            <Field
              editable={editable}
              as="h1"
              className={`font-heading leading-[1.1] mb-4 ${heroEmphasis ? "text-[length:calc(38px*var(--ycs-ts,1))] @3xl:text-[length:calc(48px*var(--ycs-ts,1))]" : "text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(36px*var(--ycs-ts,1))]"}`}
              selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.headline}
            </Field>
            <Field
              editable={editable}
              as="p"
              className={`leading-relaxed mb-6 max-w-[420px] ${heroEmphasis ? "text-[16.5px]" : "text-[15px]"}`}
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
            {section.ctaLabel && (
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            )}
            {/* Nyckeltalsraden — ursprungligen bara "collage"-heron ovan,
                men samma mönster (Norden-referensen) finns även i en
                vanlig delad hero med bild bredvid, så fältet återanvänds
                här istället för att hitta på en ny sektionstyp. */}
            {section.stats && section.stats.length > 0 && (
              <div
                className={`flex flex-wrap items-center gap-5 @3xl:gap-7 mt-8 pt-6 ${imageFirst ? "" : "@3xl:justify-end"}`}
                style={{ borderTop: `1px solid ${palette.cardBorder}` }}
              >
                {section.stats.slice(0, 3).map((stat, i) => (
                  <Field key={i} editable={editable} as="div" className={i > 0 ? "pl-5 @3xl:pl-7 border-l" : ""} style={{ borderColor: palette.cardBorder }} {...statField(i, stat)}>
                    <div className="text-[17px] font-semibold font-heading ycs-stat">{stat.value}</div>
                    <div className="text-[12px]" style={{ color: palette.textDim }}>{stat.label}</div>
                  </Field>
                ))}
              </div>
            )}
          </div>
        );
        return (
          <div className="grid @3xl:grid-cols-2">
            {imageFirst ? (
              <>
                {imageCol}
                {textCol}
              </>
            ) : (
              <>
                {textCol}
                {imageCol}
              </>
            )}
          </div>
        );
      }

      if (layout === "mosaic") {
        // Text till vänster, en rörlig fotomosaik till höger (tre kolumner som
        // glider åt olika håll) som tonar ut mot över- och underkant.
        const mosaicUrls = Array.from(new Set([section.imageUrl, ...(section.collageImageUrls || []), ...(siteImages || [])].filter(Boolean) as string[]));
        return (
          <div className="grid @3xl:grid-cols-[1fr_1.1fr] items-center" style={{ background: sectionBg }}>
            <div className={`flex flex-col justify-center items-start px-8 @3xl:px-14 ${heroEmphasis ? "py-12 @3xl:py-20" : "py-10 @3xl:py-14"}`}>
              {section.eyebrow && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[12px] tracking-[0.14em] font-semibold mb-4"
                  style={{ color: accent }}
                  selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                  onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                >
                  {section.eyebrow.toUpperCase()}
                </Field>
              )}
              <Field
                editable={editable}
                as="h1"
                className={`font-heading leading-[1.08] mb-5 ${heroEmphasis ? "text-[length:calc(36px*var(--ycs-ts,1))] @3xl:text-[length:calc(52px*var(--ycs-ts,1))]" : "text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))]"}`}
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
              </Field>
              <Field
                editable={editable}
                as="p"
                className={`leading-relaxed mb-7 max-w-[460px] ${heroEmphasis ? "text-[16.5px]" : "text-[15px]"}`}
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
                <FieldBadge
                  editable={editable}
                  selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                  onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                >
                  <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                    {section.ctaLabel}
                  </CtaPill>
                </FieldBadge>
              )}
            </div>
            <PhotoMosaic
              urls={mosaicUrls}
              art={art}
              fade
              className={heroEmphasis ? "h-[360px] @3xl:h-[620px]" : "h-[300px] @3xl:h-[480px]"}
              speed={heroEmphasis ? 80 : 70}
            />
          </div>
        );
      }

      if (layout === "beam") {
        // Kundens "Aurora Arkitektur"-referenskod — till skillnad från
        // "overlay-bottom" ovan (mörk gradient UNDERIFRÅN, text ligger
        // nere i botten) är den här gradienten SIDLEDES (vänster->höger,
        // mörkast vid vänsterkanten där texten ligger, snart heki
        // genomskinlig mot höger där fotot får synas rent) och texten
        // ligger vertikalt CENTRERAD i hela hero-höjden, inte pressad mot
        // botten — ett lugnare, mer "arkitektkontor"-aktigt intryck än
        // "overlay-bottom"s kompakta nedre textfält. Den dekorativa
        // "Scrolla ner"-raden (en kort linje + text, helt utan funktion —
        // samma princip som "01 — 03"-sidnumreringen i "editorial") sitter
        // nere till vänster, som i referensen.
        return (
          <div className={`relative ${heroEmphasis ? "h-[620px] @3xl:h-[760px]" : "h-[480px] @3xl:h-[620px]"}`}>
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              fill
              dark
              selectable={editable}
              selected={!!heroSelection && selectedImageKey === heroSelection.key}
              onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
            />
            {/* pointer-events-none — rent dekorativt toningslager, se
                motsvarande kommentar vid "overlay-bottom" nedan. */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "linear-gradient(90deg, rgba(7,14,22,0.86) 0%, rgba(7,14,22,0.6) 38%, rgba(7,14,22,0.18) 70%, rgba(7,14,22,0.02) 100%)",
              }}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: "linear-gradient(0deg, rgba(6,12,18,0.4), transparent 35%)" }}
            />
            <div className={`absolute inset-0 flex items-center px-8 @3xl:px-14 text-white ${heroEmphasis ? "max-w-[680px]" : "max-w-[560px]"}`}>
              <div>
                {section.eyebrow && (
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[11px] tracking-[0.3em] font-semibold mb-5 opacity-70"
                    selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                    onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                  >
                    {section.eyebrow.toUpperCase()}
                  </Field>
                )}
                <Field
                  editable={editable}
                  as="h1"
                  className={`font-heading leading-[0.98] tracking-tight mb-6 ${heroEmphasis ? "text-[length:calc(48px*var(--ycs-ts,1))] @3xl:text-[length:calc(76px*var(--ycs-ts,1))]" : "text-[length:calc(38px*var(--ycs-ts,1))] @3xl:text-[length:calc(56px*var(--ycs-ts,1))]"}`}
                  selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                  onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
                >
                  {section.headline}
                </Field>
                <Field
                  editable={editable}
                  as="p"
                  className={`leading-relaxed mb-7 opacity-75 ${heroEmphasis ? "text-[16.5px]" : "text-[15px]"}`}
                  selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                  onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
                >
                  {section.body}
                </Field>
                {section.ctaLabel && (
                  <FieldBadge
                    editable={editable}
                    selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                    onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                  >
                    <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#FFFFFF">
                      {section.ctaLabel}
                    </CtaPill>
                  </FieldBadge>
                )}
              </div>
            </div>
            <div className="absolute left-8 @3xl:left-14 bottom-7 @3xl:bottom-9 flex items-center gap-4 text-white opacity-60 text-[11px] tracking-[0.08em] pointer-events-none">
              <span className="w-10 h-px bg-white" />
              {t("Scrolla ner")}
            </div>
            {/* Dekorativ "01/02/03"-radnummerering, referensens "slide-nav"
                — ren dekoration (ingen riktig karusell bakom), bara nere i
                högra hörnet, dold på mindre skärmar där utrymmet är för
                trångt för två dekorativa rader samtidigt. */}
            <div className="hidden @3xl:flex absolute right-14 bottom-9 flex-col gap-2 text-[11px] text-white pointer-events-none">
              {["01", "02", "03"].map((n, i) => (
                <div key={n} className="flex items-center gap-3" style={{ opacity: i === 0 ? 1 : 0.5 }}>
                  {n}
                  <span className="h-px bg-white" style={{ width: i === 0 ? 56 : 40 }} />
                </div>
              ))}
            </div>
          </div>
        );
      }

      if (layout === "overlay-bottom") {
        return (
          <div className={`relative ${heroEmphasis ? "h-[560px] @3xl:h-[720px]" : "h-[460px] @3xl:h-[560px]"}`}>
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              fill
              dark
              selectable={editable}
              selected={!!heroSelection && selectedImageKey === heroSelection.key}
              onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
            />
            <HeroTint mode={mode} />
            {/* pointer-events-none: rent dekorativt mörkertonings-lager — utan
                detta låg det OVANPÅ bilden i DOM-ordningen och fångade alla
                klick själv, så "Klicka för att välja"-rutan ovan aldrig gick
                att klicka (bilden fick aldrig klicket, bara det här lagret). */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.35) 45%, rgba(0,0,0,0.05) 75%)" }}
            />
            <div className={`absolute bottom-0 left-0 right-0 px-8 @3xl:px-14 pb-10 @3xl:pb-14 text-white ${heroEmphasis ? "max-w-[680px]" : "max-w-[560px]"}`}>
              {section.eyebrow && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[12px] tracking-[0.12em] font-semibold mb-3"
                  style={{ color: accent }}
                  selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                  onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                >
                  {section.eyebrow.toUpperCase()}
                </Field>
              )}
              <Field
                editable={editable}
                as="h1"
                className={`font-heading leading-[1.08] mb-4 ${heroEmphasis ? "text-[length:calc(40px*var(--ycs-ts,1))] @3xl:text-[length:calc(56px*var(--ycs-ts,1))]" : "text-[length:calc(32px*var(--ycs-ts,1))] @3xl:text-[length:calc(42px*var(--ycs-ts,1))]"}`}
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
              </Field>
              <Field
                editable={editable}
                as="p"
                className={`leading-relaxed mb-6 opacity-85 ${heroEmphasis ? "text-[16.5px]" : "text-[15px]"}`}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                {/* Fast vitt här, inte palette.text — den här knappen ligger
                    alltid ovanpå en mörk gradient/bild (text-white-lagret
                    ovan), oavsett om sajtens läge är ljust/varmt/mörkt. */}
                <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#FFFFFF">
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            )}
            </div>
          </div>
        );
      }

      if (layout === "card-over") {
        // Bilden täcker hela sektionens bakgrund, texten ligger i en egen ruta
        // (samma kort som i "centered") mitt över bilden.
        return (
          <div className={`relative flex items-center justify-center px-4 @3xl:px-10 py-8 @3xl:py-16 ${heroEmphasis ? "min-h-[460px] @3xl:min-h-[720px]" : "min-h-[380px] @3xl:min-h-[560px]"}`}>
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              fill
              dark={mode === "dark"}
              selectable={editable}
              selected={!!heroSelection && selectedImageKey === heroSelection.key}
              onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
            />
            <HeroTint mode={mode} />
            <div
              className="relative max-w-2xl w-full text-center px-5 @3xl:px-12 py-6 @3xl:py-12 rounded-2xl"
              style={{ background: `color-mix(in srgb, ${palette.cardBg} 68%, transparent)`, backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", boxShadow: "0 16px 40px rgba(0,0,0,0.25)" }}
            >
              {section.eyebrow && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[12px] tracking-[0.12em] font-semibold mb-3 @3xl:mb-4"
                  style={{ color: accent }}
                  selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                  onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                >
                  {section.eyebrow.toUpperCase()}
                </Field>
              )}
              <Field
                editable={editable}
                as="h1"
                className="font-heading leading-[1.12] mb-3 @3xl:mb-5 text-[length:calc(26px*var(--ycs-ts,1))] @3xl:text-[length:calc(42px*var(--ycs-ts,1))]"
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="leading-relaxed mb-5 @3xl:mb-7 text-[14.5px] @3xl:text-[15.5px]"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
                <FieldBadge
                  editable={editable}
                  selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                  onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                >
                  <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                    {section.ctaLabel}
                  </CtaPill>
                </FieldBadge>
              )}
            </div>
          </div>
        );
      }

      if (layout === "fade-both") {
        // TONINGSSEKTION: bilden tonar ut mot sidans bakgrund både uppåt och
        // nedåt, text och knapp ligger centrerade över bilden.
        const fadeTo = sectionBg || palette.bg;
        return (
          <div className="relative" style={{ background: sectionBg }}>
            <div className={`relative ${heroEmphasis ? "h-[560px] @3xl:h-[700px]" : "h-[420px] @3xl:h-[520px]"}`}>
              <ImageOrArt
                imageUrl={section.imageUrl}
                art={art}
                fill
                dark={mode === "dark"}
                selectable={editable}
                selected={!!heroSelection && selectedImageKey === heroSelection.key}
                onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
              />
              <div className="absolute inset-0 pointer-events-none" style={{ background: "rgba(0,0,0,0.38)" }} />
              <div className="absolute inset-x-0 top-0 h-1/3 pointer-events-none" style={{ background: `linear-gradient(180deg, ${fadeTo} 0%, transparent 100%)` }} />
              <div className="absolute inset-x-0 bottom-0 h-1/3 pointer-events-none" style={{ background: `linear-gradient(0deg, ${fadeTo} 0%, transparent 100%)` }} />
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 @3xl:px-14 text-white">
                {section.eyebrow && (
                  <Field editable={editable} as="div" className="text-[12px] tracking-[0.2em] font-semibold mb-4 opacity-80"
                    selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                    onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}>
                    {section.eyebrow.toUpperCase()}
                  </Field>
                )}
                <Field
                  editable={editable}
                  as="h1"
                  className="font-heading leading-[1.08] mb-4 max-w-[760px] text-[length:calc(40px*var(--ycs-ts,1))] @3xl:text-[length:calc(60px*var(--ycs-ts,1))]"
                  selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                  onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
                >
                  {section.headline}
                </Field>
                <Field
                  editable={editable}
                  as="p"
                  className="text-[15px] @3xl:text-[16.5px] leading-relaxed mb-7 max-w-[560px] opacity-90"
                  selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                  onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
                >
                  {section.body}
                </Field>
                {section.ctaLabel && (
                  <FieldBadge
                    editable={editable}
                    selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                    onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                  >
                    <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#FFFFFF">
                      {section.ctaLabel}
                    </CtaPill>
                  </FieldBadge>
                )}
              </div>
            </div>
          </div>
        );
      }

      if (layout === "fade-bottom") {
        // Hela bilden syns; bara de nedersta 20 procenten tonas ut i sektionens bakgrund. Bilden tonar mjukt ut i sidans egen bakgrundsfärg istället för att
        // sluta med en hård kant (som "centered" nedan) eller ligga bakom en
        // mörk gradient (som "overlay-bottom" ovan) — texten ligger sedan på
        // vanlig bakgrund under, ingen egen kortruta. Ett lugnare, mer
        // organiskt alternativ som också gör att besökarens blick leds
        // naturligt vidare ner på sidan istället för att stanna i en ruta.
        return (
          <div style={{ background: sectionBg }}>
            <div className={`relative ${heroEmphasis ? "h-[460px] @3xl:h-[640px]" : "h-[360px] @3xl:h-[520px]"}`}>
              <ImageOrArt
                imageUrl={section.imageUrl}
                art={art}
                fill
                dark={mode === "dark"}
                selectable={editable}
                selected={!!heroSelection && selectedImageKey === heroSelection.key}
                onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
              />
              <HeroTint mode={mode} />
              {/* pointer-events-none: rent dekorativt uttoningslager, se
                  motsvarande kommentar vid overlay-bottom ovan. */}
              <div
                className="absolute inset-x-0 bottom-0 h-1/5 pointer-events-none"
                style={{ background: `linear-gradient(0deg, ${sectionBg || palette.bg} 0%, transparent 100%)` }}
              />
            </div>
            <div
              className={`relative ${heroEmphasis ? "-mt-4 @3xl:-mt-6" : "-mt-3 @3xl:-mt-5"}`}
              style={nextBg ? { background: `linear-gradient(180deg, transparent 0%, transparent 35%, ${nextBg} 100%)` } : undefined}
            >
            <div
              className={`px-8 @3xl:px-14 max-w-[620px] relative ${
                nextBg ? (heroEmphasis ? "pb-24" : "pb-20") : heroEmphasis ? "pb-14" : "pb-10"
              }`}
            >
              {section.eyebrow && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[12px] tracking-[0.12em] font-semibold mb-3"
                  style={{ color: accent }}
                  selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                  onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                >
                  {section.eyebrow.toUpperCase()}
                </Field>
              )}
              <Field
                editable={editable}
                as="h1"
                className={`font-heading leading-[1.1] mb-4 ${heroEmphasis ? "text-[length:calc(36px*var(--ycs-ts,1))] @3xl:text-[length:calc(46px*var(--ycs-ts,1))]" : "text-[length:calc(28px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))]"}`}
                selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.headline}
              </Field>
              <Field
                editable={editable}
                as="p"
                className={`leading-relaxed mb-6 ${heroEmphasis ? "text-[16.5px]" : "text-[15px]"}`}
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {section.ctaLabel && (
                <FieldBadge
                  editable={editable}
                  selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                  onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                >
                  <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                    {section.ctaLabel}
                  </CtaPill>
                </FieldBadge>
              )}
            </div>
            </div>
          </div>
        );
      }

      // centered (default) — texten ligger i ett eget kort med egen
      // bakgrund som bara pekar upp i bilden en bit, istället för att
      // "sväva fritt" ovanpå den. Oavsett hur mycket text som kommer in
      // (kort eller lång rubrik/body) hamnar den alltid INUTI kortets
      // färgade yta, och aldrig utanför eller in i bilden ovanför.
      return (
        <div className="relative pb-6">
          <div className="relative">
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              className={heroEmphasis ? "h-[420px] @3xl:h-[580px]" : "h-[300px] @3xl:h-[380px]"}
              dark={mode === "dark"}
              selectable={editable}
              selected={!!heroSelection && selectedImageKey === heroSelection.key}
              onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
            />
            <HeroTint mode={mode} />
          </div>
          <div
            className={`max-w-2xl mx-auto text-center px-8 @3xl:px-12 relative rounded-2xl ${
              heroEmphasis ? "py-12 @3xl:py-16 mt-3 @3xl:-mt-20" : "py-10 @3xl:py-12 mt-3 @3xl:-mt-16"
            }`}
            style={{ background: palette.cardBg, boxShadow: "0 16px 40px rgba(0,0,0,0.10)" }}
          >
            {section.eyebrow && (
              <Field
                editable={editable}
                as="div"
                className="text-[12px] tracking-[0.12em] font-semibold mb-4"
                style={{ color: accent }}
                selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
              >
                {section.eyebrow.toUpperCase()}
              </Field>
            )}
            <Field
              editable={editable}
              as="h1"
              className={`font-heading leading-[1.12] mb-5 ${heroEmphasis ? "text-[length:calc(38px*var(--ycs-ts,1))] @3xl:text-[length:calc(48px*var(--ycs-ts,1))]" : "text-[length:calc(32px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))]"}`}
              selected={selectedFieldKey === fieldSel("headline", section.headline, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("headline", section.headline, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.headline}
            </Field>
            <Field
              editable={editable}
              as="p"
              className={`leading-relaxed mb-7 ${heroEmphasis ? "text-[16.5px]" : "text-[15.5px]"}`}
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
            {section.ctaLabel && (
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            )}
          </div>
        </div>
      );
    }

    case "about": {
      const layout = section.layout || "text-left";

      if (layout === "centered") {
        // Smalare och centrerad — känns mer redaktionell/luftig än den
        // vänsterställda standardversionen nedan. Se lib/siteContentSchema.ts.
        return (
          <div className="px-10 py-16 max-w-[560px] mx-auto text-center" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-4"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <Field
              editable={editable}
              as="p"
              className="text-[15px] leading-relaxed"
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
          </div>
        );
      }

      if (layout === "image-left" || layout === "image-right") {
        // En vanlig, inramad bild BREDVID texten (till vänster eller höger)
        // — det kunden menar med "lägg en bild bredvid textrutan". Till
        // skillnad från "image-full" täcker bilden inte hela sektionens höjd.
        // Bilden (imageUrl) går att markera och redigera precis som en hero-bild.
        const imageFirst = layout === "image-left";
        const imageSel: (ImageSelection & { key: string }) | undefined =
          editable && pagePath
            ? { key: heroKey, pagePath, sectionId: section.id, kind: "hero", label: `bilden bredvid texten i "${snippet(section.heading, 30)}"` }
            : undefined;
        return (
          <div style={{ background: sectionBg }}>
            <div className="grid @3xl:grid-cols-2 gap-10 @3xl:gap-14 items-center px-8 @3xl:px-14 py-14 @3xl:py-20 max-w-[1040px] mx-auto">
              <div className={`relative h-[260px] @3xl:h-[360px] rounded-xl overflow-hidden ${imageFirst ? "" : "@3xl:order-2"}`}>
                <ImageOrArt
                  imageUrl={section.imageUrl}
                  art={art}
                  fill
                  selectable={!!imageSel}
                  selected={!!imageSel && selectedImageKey === imageSel.key}
                  onSelect={() => imageSel && onSelectImage?.(imageSel)}
                />
              </div>
              <div>
                <Field
                  editable={editable}
                  as="h2"
                  className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))] leading-[1.1] mb-4"
                  selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                  onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
                >
                  {section.heading}
                </Field>
                <Field
                  editable={editable}
                  as="p"
                  className="text-[15px] leading-relaxed"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                  onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
                >
                  {section.body}
                </Field>
              </div>
            </div>
          </div>
        );
      }

      if (layout === "portrait-left" || layout === "portrait-right" || layout === "landscape-top" || layout === "landscape-bottom") {
        // Bild + text: stående bild bredvid texten, eller liggande bild
        // ovanför/under en centrerad text. Bilden (imageUrl) går att byta
        // precis som i image-left/image-right.
        const portrait = layout.startsWith("portrait");
        const imageSel: (ImageSelection & { key: string }) | undefined =
          editable && pagePath
            ? { key: heroKey, pagePath, sectionId: section.id, kind: "hero", label: `bilden i "${snippet(section.heading, 30)}"` }
            : undefined;
        const image = (
          <div className={portrait ? "relative aspect-[3/4] w-full max-w-[400px] mx-auto rounded-xl overflow-hidden" : "relative aspect-[16/9] w-full rounded-xl overflow-hidden"}>
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              fill
              selectable={!!imageSel}
              selected={!!imageSel && selectedImageKey === imageSel.key}
              onSelect={() => imageSel && onSelectImage?.(imageSel)}
            />
          </div>
        );
        const text = (
          <div className={portrait ? "" : "text-center max-w-[620px] mx-auto"}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))] leading-[1.1] mb-4"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <Field
              editable={editable}
              as="p"
              className="text-[15px] leading-relaxed"
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
          </div>
        );
        if (portrait) {
          return (
            <div style={{ background: sectionBg }}>
              <div className="grid @3xl:grid-cols-[0.8fr_1fr] gap-10 @3xl:gap-16 items-center px-8 @3xl:px-14 py-14 @3xl:py-20 max-w-[1040px] mx-auto">
                <div className={layout === "portrait-right" ? "@3xl:order-2" : ""}>{image}</div>
                {text}
              </div>
            </div>
          );
        }
        return (
          <div style={{ background: sectionBg }}>
            <div className="flex flex-col gap-8 @3xl:gap-10 px-8 @3xl:px-14 py-14 @3xl:py-20 max-w-[960px] mx-auto">
              {layout === "landscape-top" ? <>{image}{text}</> : <>{text}{image}</>}
            </div>
          </div>
        );
      }

      if (layout === "stats-split") {
        // Kundens "Atelier"-referenskod hade en "results"-sektion: två
        // foton i OLIKA höjd sida vid sida (ett kort, ett högt) till
        // vänster, rubrik/text och en kort nyckeltalsrad till höger — ett
        // dramatiskt "resultat"-avbrott mellan andra sektioner.
        const [tall, short] = section.collageImageUrls || [];
        const stats = section.stats || [];
        return (
          <div className="grid @3xl:grid-cols-2 gap-10 @3xl:gap-16 items-center px-8 @3xl:px-14 py-16 @3xl:py-24" style={{ background: sectionBg }}>
            <div className="grid grid-cols-[0.65fr_1fr] gap-4 items-end">
              <div className="relative h-[180px] @3xl:h-[270px] rounded-xl overflow-hidden">
                <ImageOrArt imageUrl={short} art={art} fill selectable={false} />
              </div>
              <div className="relative h-[260px] @3xl:h-[400px] rounded-xl overflow-hidden">
                {/* Ingen egen bild-markering kopplad ännu (about-sektioner
                    hade aldrig bilder innan den här layouten) — samma
                    begränsning som "quad"/"collage"-herons sekundära
                    foton, inte bara huvudbilden. */}
                <ImageOrArt imageUrl={tall} art={art} fill selectable={false} />
              </div>
            </div>
            <div>
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(38px*var(--ycs-ts,1))] leading-[1.05] mb-4"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[14.5px] leading-relaxed max-w-[460px]"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {stats.length > 0 && (
                <div className="grid grid-cols-3 mt-10 max-w-[420px]">
                  {stats.slice(0, 3).map((stat, i) => (
                    <Field key={i} editable={editable} as="div" className={i > 0 ? "pl-5 border-l" : "pr-5"} style={{ borderColor: palette.cardBorder }} {...statField(i, stat)}>
                      <div className="font-heading ycs-stat text-[30px] @3xl:text-[36px] leading-none mb-1.5">{stat.value}</div>
                      <div className="text-[11px]" style={{ color: palette.textDim }}>{stat.label}</div>
                    </Field>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }

      if (layout === "image-full") {
        // Kundens "Aurora Arkitektur"-referenskod — en HEL bild till
        // vänster som täcker hela sektionens höjd (inte en vanlig
        // bildruta med marginal runt, som andra about-layouter), text
        // till höger med en liten dekorativ pill-länk under brödtexten
        // (ren dekoration — ingen riktig destination, samma princip som
        // "01 — 03"-sidnumreringen i hero-layouten "editorial"). Textsidan
        // får en mjuk tonad bakgrund (tonalBg) istället för en platt
        // yta — kundens uttryckliga önskan om "tonade bakgrunder".
        return (
          <div className="grid @3xl:grid-cols-[1.15fr_0.85fr] @3xl:min-h-[500px]">
            <div className="relative h-[280px] @3xl:h-auto">
              <ImageOrArt imageUrl={section.imageUrl} art={art} fill selectable={false} />
            </div>
            <div
              className="flex flex-col justify-center px-8 @3xl:px-16 py-14 @3xl:py-20"
              style={{ background: tonalBg(sectionBg || palette.bg, accent) }}
            >
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))] leading-[1.05] mb-5"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[14.5px] leading-relaxed max-w-[460px]"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {!(section as any).hideLink && (
              <FieldBadge {...readMoreField("ctaLink", "länken \"Läs mer\"", undefined, (section as any).linkLabel)}>
              <CtaLink
                link={section.ctaLink} newTab={(section as any).ctaNewTab}
                basePath={basePath}
                onNavigate={onNavigate}
                className="inline-flex items-center gap-4 mt-7 px-5 py-3 rounded-full text-[12px] w-fit"
                style={{ border: `1px solid ${palette.cardBorder}`, color: palette.text }}
              >
                {(section as any).linkLabel || t("Läs mer")} →
              </CtaLink>
              </FieldBadge>
              )}
            </div>
          </div>
        );
      }

      if (layout === "image-stats") {
        // Kundens "NORD"-referenskod ("impact"-sektionen) — samma
        // helbild-till-vänster-idé som "image-full" ovan, men textsidan
        // visar en NYCKELTALSRAD (stats, samma fält/regel som
        // "stats-split") mitt i, inte en dekorativ länk. En mjukt
        // DIAGONAL tonad bakgrund (tonalBg med strong=true — lite
        // tydligare än "image-full"s, referensens egen panel hade en
        // synbart varmare gradient) på textsidan.
        const stats = section.stats || [];
        return (
          <div className="grid @3xl:grid-cols-[1fr_1fr] @3xl:min-h-[500px]">
            <div className="relative h-[280px] @3xl:h-auto">
              <ImageOrArt imageUrl={section.imageUrl} art={art} fill selectable={false} />
            </div>
            <div
              className="flex flex-col justify-center px-8 @3xl:px-16 py-14 @3xl:py-20"
              style={{ background: tonalBg(sectionBg || palette.bg, accent, true) }}
            >
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))] leading-[1.0] mb-6"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              {stats.length > 0 && (
                <div className="grid grid-cols-3 gap-5 mb-8 max-w-[440px]">
                  {stats.slice(0, 3).map((stat, i) => (
                    <Field key={i} editable={editable} as="div" className={i < stats.length - 1 ? "pr-5 border-r" : ""} style={{ borderColor: palette.cardBorder }} {...statField(i, stat)}>
                      <div className="font-heading ycs-stat text-[27px] leading-none mb-1.5">{stat.value}</div>
                      <div className="text-[11.5px] leading-snug" style={{ color: palette.textDim }}>{stat.label}</div>
                    </Field>
                  ))}
                </div>
              )}
              <Field
                editable={editable}
                as="p"
                className="text-[14px] leading-relaxed max-w-[460px]"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              {!(section as any).hideLink && (
              <FieldBadge {...readMoreField("ctaLink", "länken \"Läs mer\"", undefined, (section as any).linkLabel)}>
              <CtaLink
                link={section.ctaLink} newTab={(section as any).ctaNewTab}
                basePath={basePath}
                onNavigate={onNavigate}
                className="inline-flex items-center gap-4 mt-7 px-5 py-3 rounded-full text-[12px] w-fit"
                style={{ border: `1px solid ${palette.cardBorder}`, color: palette.text }}
              >
                {(section as any).linkLabel || t("Läs mer")} →
              </CtaLink>
              </FieldBadge>
              )}
            </div>
          </div>
        );
      }

      // text-left (default) — vänsterställd, bredare text.
      return (
        <div className="px-10 py-14 max-w-[680px] mx-auto" style={{ background: sectionBg }}>
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-4"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          <Field
            editable={editable}
            as="p"
            className="text-[15px] leading-relaxed"
            style={{ color: palette.textDim }}
            selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
            onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
          >
            {section.body}
          </Field>
        </div>
      );
    }

    case "grid": {
      const layout = section.layout || "cards";
      const gridIcons = iconsForItems(section.items);
      const iconEl = (i: number, size: number, color: string) => {
        const glyph = <GridIcon id={gridIcons[i]} size={size} color={color} />;
        if (!editable || !pagePath) return glyph;
        const sel = {
          key: `${pagePath}::field::${section.id}::items.${i}.icon`,
          pagePath,
          sectionId: section.id,
          field: `items.${i}.icon`,
          label: te("ikonen i rutan"),
        };
        return (
          <IconField selected={selectedFieldKey === sel.key} onSelect={() => onSelectField?.(sel)}>
            {glyph}
          </IconField>
        );
      };

      if (layout === "alternating-rows") {
        return (
          <div className="py-4" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-2 text-center pt-10"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            {section.items.map((item, i) => {
              const hue = cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
              const imageFirst = i % 2 === 0;
              const itemSel = gridItemSelection(i, item.title);
              // Fri hex-färg på bara DEN HÄR rutan (GridItem.bgColor) — se
              // kommentaren i lib/contentModel.ts. Här (bild bredvid text)
              // färgas bara textkolumnen, inte bilden.
              const ip = itemPalette(item.bgColor, palette);
              const imageCol = (
                <ImageOrArt
                  imageUrl={item.imageUrl}
                  art={`linear-gradient(145deg, ${hue}55, ${hue}15)`}
                  className="h-[220px] @3xl:h-[300px]"
                  selectable={editable}
                  selected={!!itemSel && selectedImageKey === itemSel.key}
                  onSelect={() => itemSel && onSelectImage?.(itemSel)}
                />
              );
              const textCol = (
                <div
                  className="flex flex-col justify-center px-8 @3xl:px-14 py-8 max-w-[440px]"
                  style={item.bgColor ? { background: ip.cardBg, color: ip.text } : undefined}
                >
                  <Field
                    editable={editable}
                    as="div"
                    className="font-heading text-[20px] mb-2.5"
                    selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                    onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                  >
                    {item.title}
                  </Field>
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[14px] leading-relaxed"
                    style={{ color: ip.textDim }}
                    selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                    onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                  >
                    {item.body}
                  </Field>
                </div>
              );
              return (
                // I mobilen kommer alltid bilden först och sedan texten (annars
                // hamnar två bilder och två texter efter varandra). Bredvid
                // varandra på bred skärm växlar sidorna fortfarande.
                <div key={i} className="grid @3xl:grid-cols-2">
                  <div className={imageFirst ? "" : "@3xl:order-2"}>{imageCol}</div>
                  <div className={imageFirst ? "" : "@3xl:order-1"}>{textCol}</div>
                </div>
              );
            })}
          </div>
        );
      }

      if (layout === "list") {
        return (
          <div className="px-10 py-16 max-w-[640px] mx-auto" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-7"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <div className="flex flex-col gap-6">
              {section.items.map((item, i) => {
                const ip = itemPalette(item.bgColor, palette);
                return (
                  <div key={i} className="flex gap-4 items-start" style={gridItemCardStyle(item.bgColor, palette)}>
                    <div
                      className="w-2 h-2 rounded-full mt-2 flex-shrink-0"
                      style={{ background: cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg) }}
                    />
                    <div>
                      <Field
                        editable={editable}
                        as="div"
                        className="font-semibold text-[15.5px] mb-1"
                        selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                        onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                      >
                        {item.title}
                      </Field>
                      <Field
                        editable={editable}
                        as="div"
                        className="text-[13.5px] leading-relaxed"
                        style={{ color: ip.textDim }}
                        selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                        onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                      >
                        {item.body}
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "numbered") {
        return (
          <div className="px-10 py-16 max-w-[920px] mx-auto" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-9 text-center"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <div className="grid @3xl:grid-cols-3 gap-8">
              {section.items.map((item, i) => {
                const ip = itemPalette(item.bgColor, palette);
                return (
                  <div key={i} className="relative pt-2" style={gridItemCardStyle(item.bgColor, palette)}>
                    <div className="text-[13px] font-bold tracking-[0.08em] mb-2" style={{ color: accent }}>
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <Field
                      editable={editable}
                      as="div"
                      className="font-heading text-[17px] mb-2"
                      selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.title}
                    </Field>
                    <Field
                      editable={editable}
                      as="div"
                      className="text-[13.5px] leading-relaxed"
                      style={{ color: ip.textDim }}
                      selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.body}
                    </Field>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "icon-row") {
        // En smal, kompakt rad med korta punkter (ingen bild) — en liten
        // dekorativ cirkel ovanför varje istället för siffror (se
        // "numbered" ovan) eller foton. Tänkt som en kort "i korthet"-rad
        // direkt under en hero, inte som sidans huvudinnehåll — se
        // Norden-referensen som inspirerade layouten.
        // Är en av extrafärgerna nästan samma som bakgrunden (till exempel en
        // mörk färg på en mörk sajt) syns varken ikonen eller cirkeln. Då
        // används accentfärgen i stället.
        const lumOf = (hex: string) => { const [r, g, b] = hexToRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
        const rowColor = (i: number) => {
          const c = cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
          return Math.abs(lumOf(c) - lumOf(palette.bg)) < 0.25 ? accent : c;
        };
        return (
          <div className="px-10 py-12 max-w-[1040px] mx-auto" style={{ background: sectionBg }}>
            {section.heading && (
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[22px] mb-7 text-center"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
            )}
            <div className="grid @3xl:grid-cols-4 gap-7 @3xl:gap-6">
              {section.items.map((item, i) => {
                const ip = itemPalette(item.bgColor, palette);
                return (
                  <div key={i} className="text-center @3xl:text-left" style={gridItemCardStyle(item.bgColor, palette)}>
                    <div
                      className="w-10 h-10 rounded-full mb-3 mx-auto @3xl:mx-0 flex items-center justify-center"
                      style={{ background: `${rowColor(i)}22` }}
                    >
                      {iconEl(i, 20, rowColor(i))}
                    </div>
                    <Field
                      editable={editable}
                      as="div"
                      className="font-semibold text-[14.5px] mb-1.5"
                      selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.title}
                    </Field>
                    <Field
                      editable={editable}
                      as="div"
                      className="text-[13px] leading-relaxed"
                      style={{ color: ip.textDim }}
                      selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.body}
                    </Field>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "divided-columns") {
        // Kundens "Aurora Arkitektur"-referenskod ("services"-sektionen)
        // — tre kolumner med en tunn LODRÄT linje MELLAN rutorna (inte
        // egna kort/bakgrunder som "cards", och inte en siffra ovanför
        // som "numbered") plus en dekorativ "Läs mer →"-rad under varje
        // text (ren dekoration, ingen riktig destination — samma princip
        // som about-layouten "image-full" ovan). En liten geometrisk
        // symbol ovanför varje rubrik istället för ett foto — referensens
        // service-kort hade inga bilder, bara enkla Unicode-tecken.
        // Sektionen får en mjukt tonad bakgrund (tonalBg) i stället för
        // en platt yta, per kundens uttryckliga "tonade bakgrunder"-önskan.
        return (
          <div className="px-8 @3xl:px-14 py-16 @3xl:py-20" style={{ background: tonalBg(sectionBg || palette.bg, accent) }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(32px*var(--ycs-ts,1))] @3xl:text-[length:calc(44px*var(--ycs-ts,1))] leading-[1.05] mb-10 @3xl:mb-14 max-w-[600px]"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <div className="grid @3xl:grid-cols-3">
              {section.items.map((item, i) => {
                // Tre kolumner; fler än tre punkter bryts till nya rader. Kolumnen
                // avgör kantlinje och marginaler, så alla rader hamnar rakt under varandra.
                const col = i % 3;
                const isFirst = col === 0;
                const isLast = col === 2 || i === section.items.length - 1;
                const ip = itemPalette(item.bgColor, palette);
                const cardStyle = gridItemCardStyle(item.bgColor, palette);
                return (
                  <div
                    key={i}
                    className={`@3xl:px-10 ${isFirst ? "@3xl:pl-0" : ""} ${isLast ? "@3xl:pr-0" : ""} ${col > 0 && !cardStyle ? "@3xl:border-l" : ""} pt-8 ${i >= 3 ? "@3xl:pt-14" : "@3xl:pt-0"}`}
                    style={cardStyle || { borderColor: palette.cardBorder }}
                  >
                    <div className="mb-5" style={{ color: accent }}>
                      {iconEl(i, 30, accent)}
                    </div>
                    <Field
                      editable={editable}
                      as="div"
                      className="font-heading text-[21px] mb-2.5"
                      selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.title}
                    </Field>
                    <Field
                      editable={editable}
                      as="div"
                      className="text-[13px] leading-relaxed max-w-[260px]"
                      style={{ color: ip.textDim }}
                      selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.body}
                    </Field>
                    {!(item as any).hideLink && (
                    <FieldBadge {...readMoreField("link", "länken \"Läs mer\" i rutan", i, (item as any).linkLabel)}>
                    <CtaLink
                      link={item.link} newTab={(item as any).newTab}
                      basePath={basePath}
                      onNavigate={onNavigate}
                      className="mt-4 inline-block text-[12px] font-medium"
                      style={{ color: ip.text }}
                    >
                      {(item as any).linkLabel || t("Läs mer")} →
                    </CtaLink>
                    </FieldBadge>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "intro-divided") {
        // Kundens "NORD"-referenskod ("solutions"-sektionen) — till
        // skillnad från "divided-columns" ovan (rubriken ligger OVANFÖR
        // alla kolumner, full bredd) ligger här rubriken/intro/knappen i
        // en EGEN, bredare vänsterkolumn BREDVID de avdelade korten (4
        // kolumner totalt: 1 bred intro + 3 smalare kort). Egna fält
        // (eyebrow/intro/ctaLabel/ctaLink) — se contentModel.ts.
        return (
          <div className="px-8 @3xl:px-14 py-16 @3xl:py-20" style={{ background: tonalBg(sectionBg || palette.bg, accent) }}>
            <div className="grid @3xl:grid-cols-[1.2fr_1fr_1fr_1fr] gap-8 @3xl:gap-0">
              <div className="@3xl:pr-14">
                {section.eyebrow && (
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[11px] tracking-[0.14em] font-semibold mb-3"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("eyebrow", section.eyebrow, "förtexten")?.key}
                    onSelect={() => { const s = fieldSel("eyebrow", section.eyebrow, "förtexten"); s && onSelectField?.(s); }}
                  >
                    {section.eyebrow.toUpperCase()}
                  </Field>
                )}
                <Field
                  editable={editable}
                  as="h2"
                  className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))] leading-[1.05] mb-5"
                  selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                  onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
                >
                  {section.heading}
                </Field>
                {section.intro && (
                  <Field
                    editable={editable}
                    as="p"
                    className="text-[14px] leading-relaxed mb-7 max-w-[420px]"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("intro", section.intro, "introtexten")?.key}
                    onSelect={() => { const s = fieldSel("intro", section.intro, "introtexten"); s && onSelectField?.(s); }}
                  >
                    {section.intro}
                  </Field>
                )}
                {section.ctaLabel && (
                  <FieldBadge
                    editable={editable}
                    selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                    onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                  >
                    <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                      {section.ctaLabel}
                    </CtaPill>
                  </FieldBadge>
                )}
              </div>
              {section.items.slice(0, 3).map((item, i) => {
                const ip = itemPalette(item.bgColor, palette);
                const cardStyle = gridItemCardStyle(item.bgColor, palette);
                return (
                  <div
                    key={i}
                    className={`@3xl:px-8 pt-8 @3xl:pt-0 ${cardStyle ? "" : "@3xl:border-l"}`}
                    style={cardStyle || { borderColor: palette.cardBorder }}
                  >
                    <div className="mb-5" style={{ color: accent }}>
                      {iconEl(i, 30, accent)}
                    </div>
                    <Field
                      editable={editable}
                      as="div"
                      className="font-heading text-[20px] mb-2.5"
                      selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.title}
                    </Field>
                    <Field
                      editable={editable}
                      as="div"
                      className="text-[13px] leading-relaxed"
                      style={{ color: ip.textDim }}
                      selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                      onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                    >
                      {item.body}
                    </Field>
                    {!(item as any).hideLink && (
                    <FieldBadge {...readMoreField("link", "länken \"Läs mer\" i rutan", i, (item as any).linkLabel)}>
                    <CtaLink
                      link={item.link} newTab={(item as any).newTab}
                      basePath={basePath}
                      onNavigate={onNavigate}
                      className="mt-4 inline-block text-[12px] font-medium"
                      style={{ color: ip.text }}
                    >
                      {(item as any).linkLabel || "Läs mer"} →
                    </CtaLink>
                    </FieldBadge>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "icon-cards" || layout === "icon-circles" || layout === "icon-list" || layout === "icon-top-rule") {
        // Fyra ikonbaserade uppbyggnader för "det här gör vi"-sektioner. Alla
        // använder rutornas ikoner (se lib/gridIcons.tsx) och har ingen bild.
        const n = section.items.length;
        const cols = n <= 2 ? "@3xl:grid-cols-2" : n === 4 ? "@3xl:grid-cols-4" : "@3xl:grid-cols-3";
        const titleF = (item: GridItem, i: number, cls: string) => (
          <Field
            editable={editable}
            as="div"
            className={cls}
            selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
            onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
          >
            {item.title}
          </Field>
        );
        const bodyF = (item: GridItem, i: number, cls: string, color: string) => (
          <Field
            editable={editable}
            as="div"
            className={cls}
            style={{ color }}
            selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
            onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
          >
            {item.body}
          </Field>
        );
        const headingF = (cls: string) => (
          <Field
            editable={editable}
            as="h2"
            className={cls}
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
        );
        const headingCls = "font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))] leading-[1.08]";

        if (layout === "icon-cards") {
          return (
            <div className="px-8 @3xl:px-14 py-16 @3xl:py-20" style={{ background: sectionBg }}>
              {section.heading && headingF(`${headingCls} mb-10 @3xl:mb-12 text-center`)}
              <div className={`grid ${cols} gap-5`}>
                {section.items.map((item, i) => {
                  const ip = itemPalette(item.bgColor, palette);
                  const cardStyle = gridItemCardStyle(item.bgColor, palette);
                  return (
                    <div key={i} className="rounded-2xl p-7" style={cardStyle || { background: palette.cardBg, border: `1px solid ${palette.cardBorder}` }}>
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-5" style={{ background: `${accent}1F` }}>
                        {iconEl(i, 24, accent)}
                      </div>
                      {titleF(item, i, "font-heading text-[20px] mb-2")}
                      {bodyF(item, i, "text-[13.5px] leading-relaxed", ip.textDim)}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }

        if (layout === "icon-circles") {
          return (
            <div className="px-8 @3xl:px-14 py-16 @3xl:py-20" style={{ background: tonalBg(sectionBg || palette.bg, accent) }}>
              {section.heading && headingF(`${headingCls} mb-12 @3xl:mb-14 text-center`)}
              <div className={`grid ${cols} gap-10 @3xl:gap-8`}>
                {section.items.map((item, i) => {
                  const ip = itemPalette(item.bgColor, palette);
                  return (
                    <div key={i} className="text-center flex flex-col items-center" style={gridItemCardStyle(item.bgColor, palette)}>
                      <div className="w-[72px] h-[72px] rounded-full flex items-center justify-center mb-5" style={{ border: `1.5px solid ${accent}`, background: `${accent}12` }}>
                        {iconEl(i, 30, accent)}
                      </div>
                      {titleF(item, i, "font-heading text-[19px] mb-2")}
                      {bodyF(item, i, "text-[13.5px] leading-relaxed max-w-[280px]", ip.textDim)}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }

        if (layout === "icon-list") {
          return (
            <div className="px-8 @3xl:px-14 py-16 @3xl:py-20" style={{ background: sectionBg }}>
              <div className="grid @3xl:grid-cols-[1fr_1.6fr] gap-10 @3xl:gap-16">
                <div>{section.heading && headingF(`${headingCls} @3xl:sticky @3xl:top-8`)}</div>
                <div className="flex flex-col">
                  {section.items.map((item, i) => {
                    const ip = itemPalette(item.bgColor, palette);
                    return (
                      <div key={i} className="flex gap-5 py-6" style={{ borderTop: i === 0 ? "none" : `1px solid ${palette.cardBorder}`, ...(gridItemCardStyle(item.bgColor, palette) || {}) }}>
                        <div className="flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center" style={{ background: `${accent}1F` }}>
                          {iconEl(i, 21, accent)}
                        </div>
                        <div className="min-w-0">
                          {titleF(item, i, "font-heading text-[19px] mb-1.5")}
                          {bodyF(item, i, "text-[13.5px] leading-relaxed", ip.textDim)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        }

        // icon-top-rule: kolumner med en kraftig färgad linje överst
        return (
          <div className="px-8 @3xl:px-14 py-16 @3xl:py-20" style={{ background: tonalBg(sectionBg || palette.bg, accent) }}>
            {section.heading && headingF(`${headingCls} mb-10 @3xl:mb-12 max-w-[620px]`)}
            <div className={`grid ${cols} gap-8`}>
              {section.items.map((item, i) => {
                const ip = itemPalette(item.bgColor, palette);
                return (
                  <div key={i} className="pt-6" style={{ borderTop: `3px solid ${accent}`, ...(gridItemCardStyle(item.bgColor, palette) || {}) }}>
                    <div className="mb-4">{iconEl(i, 28, accent)}</div>
                    {titleF(item, i, "font-heading text-[20px] mb-2")}
                    {bodyF(item, i, "text-[13.5px] leading-relaxed", ip.textDim)}
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "bento") {
        // Asymmetriskt rutnät (olika stora rutor) istället för jämna
        // kolumner — mönstret från Lumoras mörka funktionssektion. FÖRSTA
        // objektet i items får dubbel bredd/höjd (en "hero-ruta"), resten
        // är vanliga kvadratiska rutor — bilden fyller HELA rutan (inte
        // bara ett fält ovanför texten) med text overlagd nertill, över en
        // mörk gradient, så rutorna känns som fotografiska "plattor".
        //
        // Storleksvariationen (den stora rutan) går BARA jämnt ut i ett
        // 3-kolumnsrutnät när items.length är exakt 3 (2 rader × 3
        // kolumner, den stora rutan tar 2×2 = 4 celler, de två små tar en
        // cell var — precis 6 av 6 celler). Vid t.ex. 4 objekt blev
        // resten av rutnätet fullt efter rad 1-2, så det FJÄRDE objektet
        // hamnade ensamt på en egen, annars tom rad — det kunden
        // rapporterade. Vid alla andra antal används därför ett jämnt
        // rutnät utan storleksvariation istället (2 kolumner för 2/4
        // objekt, 3 kolumner för 5/6) — fortfarande samma distinkta
        // "fotografisk platta"-stil, bara utan den stora rutan.
        const n = section.items.length;
        const useBigTile = n === 3;
        // Undviker en ensam sista rad (se kommentaren ovan): 3 kolumner
        // som standard, men växlar till 2 när just det antalet annars
        // skulle lämna exakt ett objekt kvar på en egen rad (t.ex. 4).
        const cols = n > 3 && n % 3 === 1 ? 2 : 3;
        return (
          <div className="px-10 py-16 max-w-[1040px] mx-auto" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <div className={`grid ${cols === 3 ? "@3xl:grid-cols-3" : "@3xl:grid-cols-2"} gap-4 @3xl:auto-rows-[180px]`}>
              {section.items.map((item, i) => {
                const hue = cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
                const itemSel = gridItemSelection(i, item.title);
                const big = useBigTile && i === 0;
                // "bento"-rutorna är fyllda av en bild — en egen bgColor
                // kan därför inte visas som en platt bakgrund (bilden
                // täcker den helt). Istället TONAS gradienten under texten
                // i rutans egen färg, och textfärgen räknas ut automatiskt
                // istället för att alltid anta vit text — se
                // lib/contentModel.ts (GridItem.bgColor).
                const overlayGradient = item.bgColor
                  ? `linear-gradient(0deg, ${item.bgColor}D9 0%, ${item.bgColor}00 55%)`
                  : "linear-gradient(0deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.05) 55%)";
                const overlayTextColor = item.bgColor ? textOn(item.bgColor) : "#FFFFFF";
                return (
                  <div
                    key={i}
                    className={`relative rounded-2xl overflow-hidden h-[220px] @3xl:h-auto ${big ? "@3xl:col-span-2 @3xl:row-span-2" : ""}`}
                  >
                    <ImageOrArt
                      imageUrl={item.imageUrl}
                      art={`linear-gradient(145deg, ${hue}55, ${hue}15)`}
                      fill
                      dark
                      selectable={editable}
                      selected={!!itemSel && selectedImageKey === itemSel.key}
                      onSelect={() => itemSel && onSelectImage?.(itemSel)}
                    />
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{ background: overlayGradient }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 p-4 @3xl:p-5" style={{ color: overlayTextColor }}>
                      <Field
                        editable={editable}
                        as="div"
                        className={big ? "font-heading text-[20px] mb-1.5" : "font-heading text-[15.5px] mb-1"}
                        selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                        onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                      >
                        {item.title}
                      </Field>
                      <Field
                        editable={editable}
                        as="div"
                        className={big ? "text-[13.5px] leading-relaxed opacity-85" : "text-[12px] leading-relaxed opacity-80"}
                        selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                        onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                      >
                        {item.body}
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (layout === "image-cta-cards") {
        // Bild överst, rubrik, text och en knapp i botten av varje ruta.
        // Knapparna ligger på samma höjd (flex-kolumn, knappen mt-auto).
        const n = section.items.length;
        const colCls = n >= 4 ? "@3xl:grid-cols-4 @xl:grid-cols-2" : n === 3 ? "@3xl:grid-cols-3" : "@3xl:grid-cols-2";
        return (
          <div className="px-8 @3xl:px-12 py-16 max-w-[1180px] mx-auto" style={{ background: sectionBg }}>
            {section.heading && (
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
            )}
            <div className={`grid grid-cols-1 ${colCls} gap-6`}>
              {section.items.map((item, i) => {
                const hue = cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
                const itemSel = gridItemSelection(i, item.title);
                const ip = itemPalette(item.bgColor, palette);
                return (
                  <div key={i} className="flex flex-col rounded-2xl border" style={{ background: palette.cardBg, borderColor: palette.cardBorder, ...(gridItemCardStyle(item.bgColor, palette) || {}) }}>
                    <ImageOrArt
                      imageUrl={item.imageUrl}
                      art={`linear-gradient(145deg, ${hue}55, ${hue}15)`}
                      className="h-[190px] rounded-t-2xl overflow-hidden"
                      selectable={editable}
                      selected={!!itemSel && selectedImageKey === itemSel.key}
                      onSelect={() => itemSel && onSelectImage?.(itemSel)}
                    />
                    <div className="flex flex-col flex-1 p-5">
                      <Field
                        editable={editable}
                        as="div"
                        className="font-heading text-[19px] mb-2"
                        selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                        onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                      >
                        {item.title}
                      </Field>
                      <Field
                        editable={editable}
                        as="div"
                        className="text-[13.5px] leading-relaxed mb-5"
                        style={{ color: ip.textDim }}
                        selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                        onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                      >
                        {item.body}
                      </Field>
                      <div className="mt-auto">
                        {!(item as any).hideLink && (
                        <FieldBadge {...readMoreField("link", "knappen i rutan", i, (item as any).linkLabel)}>
                          <CtaPill accent={accent} link={item.link} newTab={(item as any).newTab} basePath={basePath} onNavigate={onNavigate} shape={(item as any).ctaStyle ?? buttonShape} colorOverride={(item as any).ctaColor} size="sm">
                            {(item as any).linkLabel || t("Läs mer")}
                          </CtaPill>
                        </FieldBadge>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      // cards (default) — kolumnantalet räknas ut från items.length (samma
      // knep som "bento" ovan) istället för ett fast grid-cols-3, annars
      // strandar t.ex. ett FJÄRDE objekt ensamt på en egen rad för sig
      // (3+1) — precis den bugg en kund rapporterade, och eftersom "cards"
      // är den layout som alltid tvingas på förstasidan (se
      // randomizeSectionLayouts i app/api/sites/generate/route.ts) syns
      // den på i stort sett varje sajt.
      const cardCols = section.items.length > 3 && section.items.length % 3 === 1 ? 2 : 3;
      return (
        <div className="px-10 py-16 max-w-[980px] mx-auto" style={{ background: sectionBg }}>
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          <div className={`grid ${cardCols === 3 ? "@3xl:grid-cols-3" : "@3xl:grid-cols-2"} gap-7`}>
            {section.items.map((item, i) => {
              const hue = cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
              const itemSel = gridItemSelection(i, item.title);
              const ip = itemPalette(item.bgColor, palette);
              const cardStyle = gridItemCardStyle(item.bgColor, palette);
              return (
                <div key={i}>
                  <ImageOrArt
                    imageUrl={item.imageUrl}
                    art={`linear-gradient(145deg, ${hue}55, ${hue}15)`}
                    className="h-[140px] rounded-2xl mb-4"
                    selectable={editable}
                    selected={!!itemSel && selectedImageKey === itemSel.key}
                    onSelect={() => itemSel && onSelectImage?.(itemSel)}
                  />
                  <div style={cardStyle}>
                  <Field
                    editable={editable}
                    as="div"
                    className="font-heading text-[17px] mb-2"
                    selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                    onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
                  >
                    {item.title}
                  </Field>
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[13.5px] leading-relaxed"
                    style={{ color: ip.textDim }}
                    selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                    onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                  >
                    {item.body}
                  </Field>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case "testimonials": {
      const layout = section.layout || "single-quote";

      if (layout === "carousel-row") {
        return (
          <div className="px-10 py-16" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            <div className="grid @3xl:grid-cols-2 gap-5 max-w-[760px] mx-auto">
              {section.items.map((t, i) => (
                <div key={i} className="rounded-2xl p-5 border" style={{ background: palette.cardBg, borderColor: palette.cardBorder }}>
                  <Field
                    editable={editable}
                    as="p"
                    className="text-[14px] italic mb-3"
                    selected={selectedFieldKey === fieldSel("quote", t.quote, "citatet", i)?.key}
                    onSelect={() => { const s = fieldSel("quote", t.quote, "citatet", i); s && onSelectField?.(s); }}
                  >
                    &ldquo;{t.quote}&rdquo;
                  </Field>
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[12.5px] font-semibold"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("author", t.author, "namnet", i)?.key}
                    onSelect={() => { const s = fieldSel("author", t.author, "namnet", i); s && onSelectField?.(s); }}
                  >
                    {t.author}
                  </Field>
                </div>
              ))}
            </div>
          </div>
        );
      }

      if (layout === "carousel-arrows") {
        // Ett citat i taget, med pil-knappar och prickar — Norden-
        // referensens testimonial-sektion. index clampas mot items.length
        // ifall en redigering just tog bort ett citat medan en annan
        // sektion var vald sist.
        const items = section.items;
        const idx = items.length > 0 ? ((testimonialIndex % items.length) + items.length) % items.length : 0;
        const current = items[idx];
        return (
          <div className="px-10 py-16 text-center" style={{ background: sectionBg }}>
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-10"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
            {current && (
              <div className="max-w-[560px] mx-auto">
                <Field
                  editable={editable}
                  as="p"
                  className="font-heading italic text-[21px] leading-relaxed mb-4"
                  selected={selectedFieldKey === fieldSel("quote", current.quote, "citatet", idx)?.key}
                  onSelect={() => { const s = fieldSel("quote", current.quote, "citatet", idx); s && onSelectField?.(s); }}
                >
                  &ldquo;{current.quote}&rdquo;
                </Field>
                <Field
                  editable={editable}
                  as="div"
                  className="text-[12.5px] font-semibold"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("author", current.author, "namnet", idx)?.key}
                  onSelect={() => { const s = fieldSel("author", current.author, "namnet", idx); s && onSelectField?.(s); }}
                >
                  {current.author}
                </Field>
              </div>
            )}
            {items.length > 1 && (
              <div className="flex items-center justify-center gap-5 mt-9">
                <button
                  type="button"
                  aria-label={t("Föregående citat")}
                  onClick={() => setTestimonialIndex((i) => (i - 1 + items.length) % items.length)}
                  className="w-9 h-9 rounded-full border flex items-center justify-center flex-shrink-0"
                  style={{ borderColor: palette.cardBorder, color: palette.textDim }}
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <div className="flex items-center gap-2">
                  {items.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Visa citat ${i + 1}`}
                      onClick={() => setTestimonialIndex(i)}
                      className="w-2 h-2 rounded-full"
                      style={{ background: i === idx ? accent : palette.cardBorder }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={t("Nästa citat")}
                  onClick={() => setTestimonialIndex((i) => (i + 1) % items.length)}
                  className="w-9 h-9 rounded-full border flex items-center justify-center flex-shrink-0"
                  style={{ borderColor: palette.cardBorder, color: palette.textDim }}
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        );
      }

      if (layout === "side-by-side") {
        const [first, ...rest] = section.items;
        return (
          <div className="grid @3xl:grid-cols-2" style={{ background: sectionBg }}>
            <div className="flex flex-col justify-center px-10 py-14">
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-2"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <div className="text-[13.5px]" style={{ color: palette.textDim }}>
                {t("Vad kunder säger om oss.")}
              </div>
            </div>
            <div className="flex flex-col justify-center px-10 py-14" style={{ background: palette.bgAlt }}>
              {first && (
                <>
                  <Field
                    editable={editable}
                    as="p"
                    className="font-heading italic text-[20px] leading-relaxed mb-3"
                    selected={selectedFieldKey === fieldSel("quote", first.quote, "citatet", 0)?.key}
                    onSelect={() => { const s = fieldSel("quote", first.quote, "citatet", 0); s && onSelectField?.(s); }}
                  >
                    &ldquo;{first.quote}&rdquo;
                  </Field>
                  <Field
                    editable={editable}
                    as="div"
                    className="text-[13px] font-semibold"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("author", first.author, "namnet", 0)?.key}
                    onSelect={() => { const s = fieldSel("author", first.author, "namnet", 0); s && onSelectField?.(s); }}
                  >
                    — {first.author}
                  </Field>
                </>
              )}
              {rest.length > 0 && (
                <div className="flex flex-col gap-2 mt-5">
                  {rest.map((t, i) => (
                    <Field
                      key={i}
                      editable={editable}
                      as="div"
                      className="text-[12.5px]"
                      style={{ color: palette.textDim }}
                      selected={selectedFieldKey === fieldSel("quote", t.quote, "citatet", i + 1)?.key}
                      onSelect={() => { const s = fieldSel("quote", t.quote, "citatet", i + 1); s && onSelectField?.(s); }}
                    >
                      &ldquo;{t.quote.slice(0, 70)}{t.quote.length > 70 ? "…" : ""}&rdquo; — {t.author}
                    </Field>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }

      if (layout === "full-bleed") {
        // Kundönskemål: en RIKTIG bild som täcker hela sektionens bredd
        // bakom ett enda centrerat citat — exakt mönstret från
        // Restaurangen/Snickeriet i /exempel ("Snygg tonat längst upp,
        // några ingångar, en bild som täcker hela bredden med någon text
        // osv. Snyggt cleant."). Till skillnad från "single-quote" (som
        // bara har en konstbakgrund, ingen riktig bild) används här en
        // äkta bild (section.imageUrl, satt i kod — se
        // lib/assignUploadedImages.ts) med samma mörka
        // uttoningsgradient-teknik som heroens "overlay-bottom"/"fade-bottom"
        // ovan. Bara det FÖRSTA citatet visas — ett enda, rent uttalande,
        // ingen kortruta, ingen rubrik.
        const [first] = section.items;
        return (
          <div className="relative py-24 @3xl:py-28 text-center overflow-hidden" style={{ minHeight: 420 }}>
            <ImageOrArt imageUrl={section.imageUrl} art={art} fill dark />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.30) 45%, rgba(0,0,0,0.18) 100%)" }}
            />
            <h2 className="sr-only">{section.heading}</h2>
            {first && (
              <div className="max-w-xl mx-auto relative px-8 text-white">
                <Field
                  editable={editable}
                  as="p"
                  className="font-heading italic text-[24px] @3xl:text-[length:calc(28px*var(--ycs-ts,1))] leading-relaxed mb-4"
                  selected={selectedFieldKey === fieldSel("quote", first.quote, "citatet", 0)?.key}
                  onSelect={() => { const s = fieldSel("quote", first.quote, "citatet", 0); s && onSelectField?.(s); }}
                >
                  &ldquo;{first.quote}&rdquo;
                </Field>
                <Field
                  editable={editable}
                  as="div"
                  className="text-[13.5px]"
                  style={{ color: "rgba(255,255,255,0.78)" }}
                  selected={selectedFieldKey === fieldSel("author", first.author, "namnet", 0)?.key}
                  onSelect={() => { const s = fieldSel("author", first.author, "namnet", 0); s && onSelectField?.(s); }}
                >
                  — {first.author}
                </Field>
              </div>
            )}
          </div>
        );
      }

      // single-quote (default) — stort citat över en bild/konstbakgrund
      const [first, ...rest] = section.items;
      return (
        <div className="relative px-8 @3xl:px-10 py-20 text-center" style={{ background: art }}>
          <h2 className="sr-only">{section.heading}</h2>
          {first && (
            <div className="max-w-xl mx-auto relative">
              <Field
                editable={editable}
                as="p"
                className="font-heading italic text-[24px] @3xl:text-[length:calc(27px*var(--ycs-ts,1))] leading-relaxed mb-4"
                selected={selectedFieldKey === fieldSel("quote", first.quote, "citatet", 0)?.key}
                onSelect={() => { const s = fieldSel("quote", first.quote, "citatet", 0); s && onSelectField?.(s); }}
              >
                &ldquo;{first.quote}&rdquo;
              </Field>
              <Field
                editable={editable}
                as="div"
                className="text-[13.5px]"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("author", first.author, "namnet", 0)?.key}
                onSelect={() => { const s = fieldSel("author", first.author, "namnet", 0); s && onSelectField?.(s); }}
              >
                — {first.author}
              </Field>
            </div>
          )}
          {rest.length > 0 && (
            <div className="flex flex-wrap justify-center gap-3 mt-8 max-w-2xl mx-auto">
              {rest.map((t, i) => (
                <Field
                  key={i}
                  editable={editable}
                  as="div"
                  className="text-[12.5px] px-4 py-2.5 rounded-xl border"
                  style={{ background: palette.cardBg, borderColor: palette.cardBorder, color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("quote", t.quote, "citatet", i + 1)?.key}
                  onSelect={() => { const s = fieldSel("quote", t.quote, "citatet", i + 1); s && onSelectField?.(s); }}
                >
                  &ldquo;{t.quote.slice(0, 60)}{t.quote.length > 60 ? "…" : ""}&rdquo; — {t.author}
                </Field>
              ))}
            </div>
          )}
        </div>
      );
    }

    case "cta": {
      const layout = section.layout || "centered";
      const darkArt = artBackground("dark", accent, secondary);

      if (layout === "mosaic-glass") {
        // Mörktonad vägg av rörliga foton med ett frostat glaskort i mitten.
        const wall = Array.from(new Set([section.imageUrl, ...(siteImages || [])].filter(Boolean) as string[]));
        return (
          <div className="relative overflow-hidden flex items-center justify-center px-6 py-16 @3xl:py-24 min-h-[380px] @3xl:min-h-[460px]" style={{ background: "#17171A" }}>
            <PhotoMosaic urls={wall} cols={5} art={darkArt} gap={10} tileRadius={8} speed={90} className="absolute inset-0" />
            <div className="absolute inset-0 pointer-events-none" style={{ background: "rgba(12,12,14,0.58)" }} />
            <div
              className="relative text-center text-white rounded-2xl px-7 @3xl:px-12 py-9 @3xl:py-11 max-w-[560px] w-full"
              style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.28)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}
            >
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))] leading-tight mb-3"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[15px] leading-relaxed mb-6 opacity-90"
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#FFFFFF">
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            </div>
          </div>
        );
      }

      if (layout === "split") {
        return (
          <div className="grid @3xl:grid-cols-2">
            <div className="flex flex-col justify-center px-10 @3xl:px-14 py-14" style={{ background: sectionBg }}>
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[14.5px] leading-relaxed"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
            </div>
            <div className="flex items-center justify-center px-10 py-14" style={{ background: accent }}>
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaLink
                  link={section.ctaLink} newTab={(section as any).ctaNewTab}
                  basePath={basePath}
                  onNavigate={onNavigate}
                  className="font-semibold text-[15px] text-[#17171A] text-center"
                >
                  {section.ctaLabel}
                </CtaLink>
              </FieldBadge>
            </div>
          </div>
        );
      }

      if (layout === "image-bleed") {
        // Samma teknik som testimonials "full-bleed" (en RIKTIG bild, satt
        // i kod — se lib/assignUploadedImages.ts — med en mörk gradient),
        // men VÄNSTERSTÄLLD rubrik/text istället för ett centrerat citat —
        // det dramatiska, redaktionella avbrottet från kundens
        // referenssajter ("Where Creativity Meets Clarity" / "Create.
        // Customize. Grow.").
        return (
          <div className="relative px-8 @3xl:px-16 py-20 @3xl:py-28 text-white overflow-hidden" style={{ minHeight: 380 }}>
            <ImageOrArt imageUrl={section.imageUrl} art={darkArt} fill dark />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.70) 0%, rgba(0,0,0,0.30) 60%, rgba(0,0,0,0.15) 100%)" }}
            />
            <div className="relative max-w-[480px]">
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(36px*var(--ycs-ts,1))] leading-[1.12] mb-4"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[14.5px] leading-relaxed mb-7 opacity-85"
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#FFFFFF">
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            </div>
          </div>
        );
      }

      if (layout === "fade-both") {
        // TONINGSSEKTION: bilden tonar ut mot sidans bakgrund både uppåt och
        // nedåt, text och knapp ligger centrerade över bilden.
        const fadeTo = sectionBg || palette.bg;
        return (
          <div className="relative" style={{ background: sectionBg }}>
            <div className={`relative h-[400px] @3xl:h-[480px]`}>
              <ImageOrArt
                imageUrl={section.imageUrl}
                art={artBackground(mode, accent, secondary)}
                fill
                dark={mode === "dark"}

              />
              <div className="absolute inset-0 pointer-events-none" style={{ background: "rgba(0,0,0,0.38)" }} />
              <div className="absolute inset-x-0 top-0 h-1/3 pointer-events-none" style={{ background: `linear-gradient(180deg, ${fadeTo} 0%, transparent 100%)` }} />
              <div className="absolute inset-x-0 bottom-0 h-1/3 pointer-events-none" style={{ background: `linear-gradient(0deg, ${fadeTo} 0%, transparent 100%)` }} />
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 @3xl:px-14 text-white">

                <Field
                  editable={editable}
                  as="h2"
                  className="font-heading leading-[1.08] mb-4 max-w-[760px] text-[length:calc(32px*var(--ycs-ts,1))] @3xl:text-[length:calc(42px*var(--ycs-ts,1))]"
                  selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                  onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
                >
                  {section.heading}
                </Field>
                <Field
                  editable={editable}
                  as="p"
                  className="text-[15px] @3xl:text-[16.5px] leading-relaxed mb-7 max-w-[560px] opacity-90"
                  selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                  onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
                >
                  {section.body}
                </Field>
                {section.ctaLabel && (
                  <FieldBadge
                    editable={editable}
                    selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                    onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
                  >
                    <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#FFFFFF">
                      {section.ctaLabel}
                    </CtaPill>
                  </FieldBadge>
                )}
              </div>
            </div>
          </div>
        );
      }

      if (layout === "fade-bottom") {
        // Samma uttoning som hero-layouten fade-bottom: bilden tonar ut i
        // sektionens bakgrund och texten ligger direkt under, utan egen ruta.
        const fadeTo = sectionBg || palette.bg;
        return (
          <div style={{ background: sectionBg }}>
            <div className="relative h-[280px] @3xl:h-[380px]">
              <ImageOrArt imageUrl={section.imageUrl} art={artBackground(mode, accent, secondary)} fill dark={mode === "dark"} />
              <div
                className="absolute inset-x-0 bottom-0 h-2/3 pointer-events-none"
                style={{ background: `linear-gradient(0deg, ${fadeTo} 0%, transparent 100%)` }}
              />
            </div>
            <div className="relative -mt-12 @3xl:-mt-16 px-8 @3xl:px-14 pb-14 max-w-[620px]">
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(38px*var(--ycs-ts,1))] leading-[1.1] mb-4"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[15px] leading-relaxed mb-6"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={palette.text}>
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            </div>
          </div>
        );
      }

      if (layout === "dark-split") {
        // Kundens "Atelier"-referenskod — en "story"-sektion: en HELT
        // mörk bakgrund till vänster (rubrik/text/knapp i vitt), och en
        // riktig bild som fyller högra halvan som en EGEN, separat ruta
        // — till skillnad från "image-bleed" ovan är bilden INTE en
        // gradient-bakgrund bakom texten.
        return (
          <div className="grid @3xl:grid-cols-2">
            <div className="flex flex-col justify-center items-start px-8 @3xl:px-14 py-16 @3xl:py-20 text-white" style={{ background: "#171511" }}>
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(30px*var(--ycs-ts,1))] @3xl:text-[length:calc(40px*var(--ycs-ts,1))] leading-[1.02] mb-5"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[14.5px] leading-relaxed mb-7 max-w-[420px] opacity-80"
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
              <FieldBadge
                editable={editable}
                selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
                onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
              >
                <CtaPill accent="#FFFFFF" link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor="#171511">
                  {section.ctaLabel}
                </CtaPill>
              </FieldBadge>
            </div>
            <div className="relative h-[280px] @3xl:h-auto">
              {/* Som "image-bleed" ovan — ingen egen bild-markering kopplad
                  för cta-sektionens bild. */}
              <ImageOrArt imageUrl={section.imageUrl} art={darkArt} fill />
            </div>
          </div>
        );
      }

      // centered (default) — alltid en mörk bakgrund (darkArt) med vit
      // text, OAVSETT sajtens läge, såvida inte sektionen fått en egen fri
      // bgColor (Millie) — då används DEN istället, tonad precis som andra
      // layouter ovan (se tonalBg), med automatiskt uträknad textfärg
      // (ljus/mörk) i stället för det annars hårdkodade vita.
      const centeredBg = sectionBgColor ? tonalBg(palette.bg, accent, true) : darkArt;
      const centeredTextColor = sectionBgColor ? palette.text : "#FFFFFF";
      return (
        <div
          className={`relative px-8 @3xl:px-10 py-20 text-center ${sectionBgColor ? "" : "text-white"}`}
          style={{ background: centeredBg, color: sectionBgColor ? centeredTextColor : undefined }}
        >
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(29px*var(--ycs-ts,1))] mb-4"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          <Field
            editable={editable}
            as="p"
            className="text-[14.5px] mb-7 opacity-80 max-w-[480px] mx-auto"
            style={sectionBgColor ? { color: palette.textDim } : undefined}
            selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
            onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
          >
            {section.body}
          </Field>
          <FieldBadge
            editable={editable}
            selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
            onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel, "knapptexten"); s && onSelectField?.(s); }}
          >
            <CtaPill accent={accent} link={section.ctaLink} newTab={(section as any).ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={centeredTextColor}>
              {section.ctaLabel}
            </CtaPill>
          </FieldBadge>
        </div>
      );
    }

    case "contact": {
      const layout = section.layout || "centered";

      if (layout === "split-info") {
        return (
          <div className="grid @3xl:grid-cols-2 max-w-[880px] mx-auto px-10 py-16 gap-10" style={{ background: sectionBg }}>
            <div>
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-4"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              <Field
                editable={editable}
                as="p"
                className="text-[14.5px] leading-relaxed"
                style={{ color: palette.textDim }}
                selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
              >
                {section.body}
              </Field>
            </div>
            <div className="rounded-2xl border p-6 flex flex-col gap-3" style={{ background: palette.cardBg, borderColor: palette.cardBorder }}>
              {section.email && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[13.5px]"
                  selected={selectedFieldKey === fieldSel("email", section.email, "e-postadressen")?.key}
                  onSelect={() => { const s = fieldSel("email", section.email, "e-postadressen"); s && onSelectField?.(s); }}
                >
                  <span className="font-semibold">{t("E-post:")} </span>
                  <span style={{ color: palette.textDim }}>{editable ? section.email : <a href={`mailto:${section.email}`} className="hover:underline">{section.email}</a>}</span>
                </Field>
              )}
              {section.phone && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[13.5px]"
                  selected={selectedFieldKey === fieldSel("phone", section.phone, "telefonnumret")?.key}
                  onSelect={() => { const s = fieldSel("phone", section.phone, "telefonnumret"); s && onSelectField?.(s); }}
                >
                  <span className="font-semibold">{t("Telefon:")} </span>
                  <span style={{ color: palette.textDim }}>{editable ? section.phone : <a href={`tel:${section.phone.replace(/[^+\d]/g, "")}`} className="hover:underline">{section.phone}</a>}</span>
                </Field>
              )}
              {section.address && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[13.5px]"
                  selected={selectedFieldKey === fieldSel("address", section.address, "adressen")?.key}
                  onSelect={() => { const s = fieldSel("address", section.address, "adressen"); s && onSelectField?.(s); }}
                >
                  <span className="font-semibold">{t("Adress:")} </span>
                  <span style={{ color: palette.textDim }}>{section.address}</span>
                </Field>
              )}
              {section.hours && (
                <div className="text-[13.5px]">
                  <span className="font-semibold">{t("Öppettider:")}</span>
                  <div className="whitespace-pre-line" style={{ color: palette.textDim }}>{section.hours}</div>
                </div>
              )}
              {socialLinks && socialLinks.length > 0 && (
                <div className="pt-2">
                  <SocialIcons socialLinks={socialLinks} palette={palette} />
                </div>
              )}
            </div>
          </div>
        );
      }

      // centered (default)
      return (
        <div className="px-10 py-16 max-w-[560px] mx-auto text-center" style={{ background: sectionBg }}>
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-4"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          <Field
            editable={editable}
            as="p"
            className="text-[14.5px] mb-5"
            style={{ color: palette.textDim }}
            selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
            onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
          >
            {section.body}
          </Field>
          <div className="text-[13.5px] flex flex-col gap-1 mb-4" style={{ color: palette.textDim }}>
            {section.email && (
              <Field
                editable={editable}
                as="span"
                selected={selectedFieldKey === fieldSel("email", section.email, "e-postadressen")?.key}
                onSelect={() => { const s = fieldSel("email", section.email, "e-postadressen"); s && onSelectField?.(s); }}
              >
                {section.email}
              </Field>
            )}
            {section.phone && (
              <Field
                editable={editable}
                as="span"
                selected={selectedFieldKey === fieldSel("phone", section.phone, "telefonnumret")?.key}
                onSelect={() => { const s = fieldSel("phone", section.phone, "telefonnumret"); s && onSelectField?.(s); }}
              >
                {section.phone}
              </Field>
            )}
            {section.address && (
              <Field
                editable={editable}
                as="span"
                selected={selectedFieldKey === fieldSel("address", section.address, "adressen")?.key}
                onSelect={() => { const s = fieldSel("address", section.address, "adressen"); s && onSelectField?.(s); }}
              >
                {section.address}
              </Field>
            )}
            {section.hours && <span className="whitespace-pre-line">{section.hours}</span>}
          </div>
          {socialLinks && socialLinks.length > 0 && (
            <div className="flex justify-center">
              <SocialIcons socialLinks={socialLinks} palette={palette} />
            </div>
          )}
        </div>
      );
    }

    case "menu": {
      const cats = Array.isArray(section.categories) ? section.categories : [];
      // Tom meny syns bara i redigeraren — besökarna ser ingenting förrän rätterna finns.
      if (cats.length === 0 && !editable) return null;
      if (cats.length === 0) {
        return (
          <div className="px-6 @3xl:px-10 py-12 max-w-[1000px] mx-auto text-center" style={{ background: sectionBg }}>
            <h2 className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3">{section.heading}</h2>
            <div className="rounded-xl border-2 border-dashed p-8 text-[14px]" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
              {te("Menyn är tom. Skriv rätterna till Millie, eller bifoga din meny (PDF, Word, text eller ett foto) så läser hon in den.")}
            </div>
          </div>
        );
      }
      return <MenuView section={section} palette={palette} accent={accent} sectionBg={sectionBg} />;
    }

    case "fixtures": {
      const has = Array.isArray(section.items) && section.items.length > 0;
      if (!has && !editable) return null;
      return <FixturesView section={section} palette={palette as any} accent={accent} sectionBg={sectionBg} editable={editable} />;
    }

    case "embed": {
      const code = (section.code || "").trim();
      // Tom ruta syns bara i redigeraren — besökarna ser ingenting förrän koden finns.
      if (!code && !editable) return null;
      return (
        <div className="px-6 @3xl:px-10 py-12 max-w-[1000px] mx-auto" style={{ background: sectionBg }}>
          {section.heading && (
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3 text-center"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
          )}
          {section.body && (
            <Field
              editable={editable}
              as="p"
              className="text-[15px] text-center max-w-[560px] mx-auto mb-4"
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "texten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "texten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
          )}
          {code ? (
            <div className="relative">
              {(() => {
                const trusted = parseTrustedScript(code);
                return trusted
                  ? <TrustedScriptEmbed spec={trusted} />
                  : <EmbedFrame id={section.id} code={code} height={section.height} title={section.heading || "Embedded"} />;
              })()}
              {/* I redigeraren fångar ett lager klicken så att sektionen kan väljas. */}
              {editable && <div className="absolute inset-0 cursor-pointer" aria-hidden="true" />}
            </div>
          ) : (
            <div className="rounded-xl border-2 border-dashed p-8 text-center text-[14px]" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
              {te("Här visas din inbäddade kod. Klicka på sektionen och välj ”Klistra in kod”.")}
            </div>
          )}
        </div>
      );
    }

    case "team": {
      const layout = section.layout || "cards";
      const hueOf = (i: number) => cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
      const initials = (name: string) =>
        name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
      const headingEl = (
        <Field
          editable={editable}
          as="h2"
          className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3 text-center"
          selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
          onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
        >
          {section.heading}
        </Field>
      );
      const introEl = section.intro ? (
        <Field
          editable={editable}
          as="p"
          className="text-[15px] text-center max-w-[560px] mx-auto mb-2"
          style={{ color: palette.textDim }}
          selected={selectedFieldKey === fieldSel("intro", section.intro, "inledningen")?.key}
          onSelect={() => { const s = fieldSel("intro", section.intro, "inledningen"); s && onSelectField?.(s); }}
        >
          {section.intro}
        </Field>
      ) : null;
      const photo = (item: TeamItem, i: number, className: string, fill = false) => {
        const itemSel = teamItemSelection(i, item.name);
        return (
          <ImageOrArt
            imageUrl={item.imageUrl}
            art={`linear-gradient(145deg, ${hueOf(i)}66, ${hueOf(i)}22)`}
            className={className}
            fill={fill}
            lazy
            selectable={editable}
            selected={!!itemSel && selectedImageKey === itemSel.key}
            onSelect={() => itemSel && onSelectImage?.(itemSel)}
          >
            {!item.imageUrl && (
              <span className="absolute inset-0 flex items-center justify-center font-heading text-[28px] opacity-60" style={{ color: palette.text }}>
                {initials(item.name)}
              </span>
            )}
          </ImageOrArt>
        );
      };
      const nameEl = (item: TeamItem, i: number, cls: string, style?: React.CSSProperties) => (
        <Field
          editable={editable}
          as="div"
          className={cls}
          style={style}
          selected={selectedFieldKey === fieldSel(`items.${i}.name`, item.name, "namnet", i)?.key}
          onSelect={() => { const s = fieldSel("name", item.name, "namnet", i); s && onSelectField?.(s); }}
        >
          {item.name}
        </Field>
      );
      const titleEl = (item: TeamItem, i: number, cls: string, style?: React.CSSProperties) => (
        <Field
          editable={editable}
          as="div"
          className={cls}
          style={style}
          selected={selectedFieldKey === fieldSel("title", item.title, "titeln", i)?.key}
          onSelect={() => { const s = fieldSel("title", item.title, "titeln", i); s && onSelectField?.(s); }}
        >
          {item.title}
        </Field>
      );
      // E-post och telefon är klickbara länkar på den riktiga sajten och
      // vanlig text (markerbar) i redigeraren.
      const contactEls = (item: TeamItem, i: number, center: boolean, color?: string) => {
        const rows: React.ReactNode[] = [];
        const cls = `text-[13px] [overflow-wrap:anywhere] ${center ? "text-center" : ""}`;
        if (item.email) {
          rows.push(
            <Field
              key="e"
              editable={editable}
              as="div"
              className={cls}
              style={{ color: color || accent }}
              selected={selectedFieldKey === fieldSel("email", item.email, "e-postadressen", i)?.key}
              onSelect={() => { const s = fieldSel("email", item.email, "e-postadressen", i); s && onSelectField?.(s); }}
            >
              {editable ? item.email : <a href={`mailto:${item.email}`} className="hover:underline">{item.email}</a>}
            </Field>
          );
        }
        if (item.phone) {
          rows.push(
            <Field
              key="p"
              editable={editable}
              as="div"
              className={cls}
              style={{ color: color || palette.textDim }}
              selected={selectedFieldKey === fieldSel("phone", item.phone, "telefonnumret", i)?.key}
              onSelect={() => { const s = fieldSel("phone", item.phone, "telefonnumret", i); s && onSelectField?.(s); }}
            >
              {editable ? item.phone : <a href={`tel:${item.phone.replace(/[^+\d]/g, "")}`} className="hover:underline">{item.phone}</a>}
            </Field>
          );
        }
        return rows.length ? <div className="mt-2 flex flex-col gap-0.5">{rows}</div> : null;
      };
      const wrap = (inner: React.ReactNode, max = "max-w-[1000px]") => (
        <div className={`px-6 @3xl:px-10 py-16 ${max} mx-auto`} style={{ background: sectionBg }}>
          {headingEl}
          {introEl}
          <div className="mt-8">{inner}</div>
        </div>
      );

      if (layout === "round") {
        return wrap(
          <div className="grid grid-cols-2 @3xl:grid-cols-3 gap-x-5 gap-y-9">
            {section.items.map((item, i) => (
              <div key={i} className="flex flex-col items-center text-center">
                {photo(item, i, "w-28 h-28 @3xl:w-36 @3xl:h-36 rounded-full")}
                {nameEl(item, i, "font-heading text-[17px] mt-3")}
                {titleEl(item, i, "text-[13.5px]", { color: palette.textDim })}
                {contactEls(item, i, true)}
              </div>
            ))}
          </div>
        );
      }

      if (layout === "rows") {
        return wrap(
          <div>
            {section.items.map((item, i) => (
              <div key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 @3xl:gap-x-6 py-4" style={{ borderTop: i === 0 ? "none" : `1px solid ${palette.cardBorder}` }}>
                {photo(item, i, "w-16 h-16 @3xl:w-20 @3xl:h-20 rounded-full flex-shrink-0")}
                <div className="min-w-0 flex-1 basis-40">
                  {nameEl(item, i, "font-heading text-[17px]")}
                  {titleEl(item, i, "text-[13.5px]", { color: palette.textDim })}
                </div>
                <div className="min-w-0 w-full pl-20 text-left @3xl:w-auto @3xl:max-w-[45%] @3xl:pl-0 @3xl:text-right">{contactEls(item, i, false)}</div>
              </div>
            ))}
          </div>,
          "max-w-[820px]"
        );
      }

      if (layout === "overlay") {
        return wrap(
          <div className="grid grid-cols-1 @xl:grid-cols-2 @3xl:grid-cols-3 gap-3 @3xl:gap-4">
            {section.items.map((item, i) => (
              <div key={i}>
                <div className="relative aspect-[4/5] rounded-xl overflow-hidden">
                  {photo(item, i, "rounded-xl", true)}
                  <div className="absolute inset-x-0 bottom-0 p-3 pt-10 pointer-events-none" style={{ background: "linear-gradient(to top, rgba(0,0,0,.72), rgba(0,0,0,0))" }}>
                    <div className="pointer-events-auto">
                      {nameEl(item, i, "font-heading text-[16px]", { color: "#FFFFFF" })}
                      {titleEl(item, i, "text-[12.5px]", { color: "rgba(255,255,255,.85)" })}
                      {contactEls(item, i, false, "rgba(255,255,255,.92)")}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>,
          "max-w-[1100px]"
        );
      }

      // cards (standard)
      return wrap(
        <div className="grid grid-cols-1 @xl:grid-cols-2 @3xl:grid-cols-3 gap-4">
          {section.items.map((item, i) => (
            <div key={i} className="rounded-2xl overflow-hidden" style={{ background: palette.cardBg, border: `1px solid ${palette.cardBorder}` }}>
              {photo(item, i, "aspect-[4/3]")}
              <div className="p-4">
                {nameEl(item, i, "font-heading text-[18px]")}
                {titleEl(item, i, "text-[13.5px]", { color: palette.textDim })}
                {contactEls(item, i, false)}
              </div>
            </div>
          ))}
        </div>
      );
    }

    case "gallery": {
      const layout = section.layout || "grid";
      const hueOf = (i: number) => cycleHue([accent, secondary[0], secondary[1]], i, accent, palette.bg);
      const headingEl = (cls: string) => (
        <Field
          editable={editable}
          as="h2"
          className={cls}
          selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
          onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
        >
          {section.heading}
        </Field>
      );
      const captionEl = (item: { caption?: string }, i: number) =>
        item.caption ? (
          <Field
            editable={editable}
            as="div"
            className="text-[12.5px] mt-2"
            style={{ color: palette.textDim }}
            selected={selectedFieldKey === fieldSel("caption", item.caption, "bildtexten", i)?.key}
            onSelect={() => { const s = fieldSel("caption", item.caption, "bildtexten", i); s && onSelectField?.(s); }}
          >
            {item.caption}
          </Field>
        ) : null;
      // Ett mönster av stora, höga och breda rutor bland små (mosaik).
      const mosaicSpan = (i: number) => {
        const k = i % 7;
        if (k === 0) return "col-span-2 row-span-2";
        if (k === 3) return "row-span-2";
        if (k === 5) return "col-span-2";
        return "";
      };

      return (
        <GalleryView items={section.items} enabled={!editable}>
          {(open) => {
            const tile = (item: { imageUrl?: string; caption?: string }, i: number, className: string, natural = false, fill = false) => {
              const itemSel = galleryItemSelection(i);
              return (
                <ImageOrArt
                  imageUrl={item.imageUrl}
                  art={`linear-gradient(145deg, ${hueOf(i)}55, ${hueOf(i)}15)`}
                  className={className}
                  natural={natural}
                  fill={fill}
                  lazy
                  selectable={editable}
                  selected={!!itemSel && selectedImageKey === itemSel.key}
                  onSelect={() => itemSel && onSelectImage?.(itemSel)}
                  onOpen={open ? () => open(i) : undefined}
                />
              );
            };

            if (layout === "carousel") {
              return (
                <div className="py-16" style={{ background: sectionBg }}>
                  {headingEl("font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center px-10")}
                  {/* Rent CSS-horisontalskroll med snap, inget JS-tillstånd
                      behövs — fungerar direkt som ett svep-bildspel på mobil. */}
                  <div className="flex gap-4 overflow-x-auto px-10 pb-2" style={{ scrollSnapType: "x mandatory" }}>
                    {section.items.map((item, i) => (
                      <div key={i} className="flex-shrink-0 w-[260px] @3xl:w-[320px]" style={{ scrollSnapAlign: "start" }}>
                        {tile(item, i, "h-[200px] @3xl:h-[240px] rounded-2xl")}
                        {captionEl(item, i)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (layout === "masonry") {
              // CSS-kolumner: bilderna behåller sina proportioner och
              // staplas i kolumner, så höjderna varierar.
              const ratios = ["aspect-[4/5]", "aspect-square", "aspect-[4/3]", "aspect-[3/4]"];
              return (
                <div className="px-6 @3xl:px-10 py-16 max-w-[1100px] mx-auto" style={{ background: sectionBg }}>
                  {headingEl("font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center")}
                  <div className="columns-2 @3xl:columns-3 gap-3 @3xl:gap-4">
                    {section.items.map((item, i) => (
                      <div key={i} className="break-inside-avoid mb-3 @3xl:mb-4">
                        {tile(item, i, `rounded-xl ${item.imageUrl ? "" : ratios[i % ratios.length]}`, true)}
                        {captionEl(item, i)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (layout === "mosaic") {
              return (
                <div className="px-6 @3xl:px-10 py-16 max-w-[1180px] mx-auto" style={{ background: sectionBg }}>
                  {headingEl("font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center")}
                  <div className="grid grid-cols-2 @3xl:grid-cols-4 grid-flow-dense auto-rows-[130px] @3xl:auto-rows-[170px] gap-2.5 @3xl:gap-3">
                    {section.items.map((item, i) => (
                      <div key={i} className={`relative ${mosaicSpan(i)}`}>
                        {tile(item, i, "rounded-xl", false, true)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (layout === "tiles") {
              return (
                <div className="px-6 @3xl:px-10 py-16 max-w-[1100px] mx-auto" style={{ background: sectionBg }}>
                  {headingEl("font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center")}
                  <div className="grid grid-cols-2 @3xl:grid-cols-3 gap-2.5 @3xl:gap-3">
                    {section.items.map((item, i) => (
                      <div key={i}>{tile(item, i, "aspect-square rounded-lg")}</div>
                    ))}
                  </div>
                </div>
              );
            }

            // grid (default)
            return (
              <div className="px-10 py-16 max-w-[980px] mx-auto" style={{ background: sectionBg }}>
                {headingEl("font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center")}
                {/* Alltid 2 kolumner (inte 3 på desktop) — med 3 kolumner och ett
                    udda antal bilder (t.ex. 4) hamnade en ensam bild på en egen
                    rad under två mycket bredare, vilket gav ett skevt, ofärdigt
                    intryck. 2 kolumner ger "2 och 2" (eller "2 och 1") som alltid
                    ser balanserat ut. */}
                <div className="grid grid-cols-2 gap-4">
                  {section.items.map((item, i) => (
                    <div key={i}>
                      {tile(item, i, "aspect-square rounded-xl")}
                      {captionEl(item, i)}
                    </div>
                  ))}
                </div>
              </div>
            );
          }}
        </GalleryView>
      );
    }

    case "toggle": {
      const layout = section.layout || "list";
      const openStateNow = section.openState || "first";
      const renderItem = (item: (typeof section.items)[number], i: number) => {
        const open = toggleOpen[i] ?? (openStateNow === "all" || (openStateNow === "first" && i === 0));
        const itemSel = gridItemSelection(i, item.title);
        const boxed = layout !== "list";
        return (
          <div
            key={i}
            className={boxed ? "rounded-xl border overflow-hidden" : "border-b"}
            style={boxed ? { borderColor: palette.cardBorder, background: palette.cardBg } : { borderColor: palette.cardBorder }}
          >
            <div className={`flex items-center justify-between gap-3 ${boxed ? "px-5 py-4" : "py-4"}`}>
              <Field
                editable={editable}
                as="div"
                className="font-semibold text-[15px] flex-1"
                selected={selectedFieldKey === fieldSel("title", item.title, "rubriken i rutan", i)?.key}
                onSelect={() => { const s = fieldSel("title", item.title, "rubriken i rutan", i); s && onSelectField?.(s); }}
              >
                {item.title}
              </Field>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setToggleOpen((o) => ({ ...o, [i]: !open })); }}
                aria-label={open ? t("Dölj") : t("Visa")}
                aria-expanded={open}
                className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[15px] font-bold"
                style={{ background: palette.bgAlt, color: palette.textDim }}
              >
                {open ? "–" : "+"}
              </button>
            </div>
            {open && (
              <div className={boxed ? "px-5 pb-5" : "pb-5"}>
                {(item.imageUrl || (editable && itemSel && item.imageUrl !== undefined)) && (
                  <div className="relative h-[180px] @3xl:h-[240px] rounded-lg overflow-hidden mb-4">
                    <ImageOrArt
                      imageUrl={item.imageUrl}
                      art={art}
                      fill
                      selectable={!!itemSel}
                      selected={!!itemSel && selectedImageKey === itemSel.key}
                      onSelect={() => itemSel && onSelectImage?.(itemSel)}
                    />
                  </div>
                )}
                <Field
                  editable={editable}
                  as="p"
                  className="text-[14px] leading-relaxed whitespace-pre-line"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("body", item.body, "texten i rutan", i)?.key}
                  onSelect={() => { const s = fieldSel("body", item.body, "texten i rutan", i); s && onSelectField?.(s); }}
                >
                  {item.body}
                </Field>
                {item.ctaLabel && (
                  <div className="mt-4">
                    <CtaPill accent={accent} link={item.ctaLink} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} textColor={palette.text}>
                      {item.ctaLabel}
                    </CtaPill>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      };
      const heading = (
        <Field
          editable={editable}
          as="h2"
          className={`font-heading text-[length:calc(27px*var(--ycs-ts,1))] ${layout === "side-by-side" ? "mb-3" : "mb-3 text-center"}`}
          selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
          onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
        >
          {section.heading}
        </Field>
      );
      const intro = section.intro ? (
        <Field
          editable={editable}
          as="p"
          className={`text-[14.5px] leading-relaxed ${layout === "side-by-side" ? "" : "text-center mb-6"}`}
          style={{ color: palette.textDim }}
          selected={selectedFieldKey === fieldSel("intro", section.intro, "introtexten")?.key}
          onSelect={() => { const s = fieldSel("intro", section.intro as string, "introtexten"); s && onSelectField?.(s); }}
        >
          {section.intro}
        </Field>
      ) : null;
      // Bara i redigeraren: liten knapp som växlar vilka rutor som är utfällda från start.
      const openLabel = openStateNow === "all" ? "Utfällt: alla" : openStateNow === "none" ? "Utfällt: ingen" : "Utfällt: första";
      const openPill = editable ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectField?.({ key: `${pagePath}::${section.id}::toggleOpenState`, pagePath: pagePath as string, sectionId: section.id, field: "toggleOpenState", label: openLabel });
          }}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold"
          style={{ borderColor: palette.cardBorder, color: palette.text, background: "transparent" }}
          title="Klicka för att växla mellan första, alla eller ingen utfälld"
        >
          {openLabel}
        </button>
      ) : null;
      if (layout === "tabs") {
        const items = section.items;
        const ai = Math.min(tabIdx, Math.max(0, items.length - 1));
        const cur = items[ai];
        const paras = (cur?.body || "").split(/\n{2,}/);
        const hasMore = paras.length > 1 || (cur?.body || "").length > 320;
        const moreOpen = !!tabMore[ai];
        const lead = paras[0] || "";
        const rest = paras.length > 1 ? paras.slice(1).join("\n\n") : "";
        const itemSel = cur ? gridItemSelection(ai, cur.title) : undefined;
        const showImg = !!cur && (!!cur.imageUrl || (editable && !!itemSel && cur.imageUrl !== undefined));
        return (
          <div className="px-8 @3xl:px-14 py-14 @3xl:py-20 max-w-[1120px] mx-auto" style={{ background: sectionBg }}>
            {section.heading && <div className="text-center">{heading}</div>}
            {intro}
            <div role="tablist" className="flex gap-1 overflow-x-auto border-b mb-8 @3xl:mb-10 -mx-2 px-2" style={{ borderColor: palette.cardBorder }}>
              {items.map((it, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={i === ai}
                  onClick={(e) => { e.stopPropagation(); setTabIdx(i); }}
                  className="flex-shrink-0 px-4 @3xl:px-6 py-3 text-[14.5px] @3xl:text-[16px] -mb-px border-b-[3px] transition-colors"
                  style={{ borderColor: i === ai ? accent : "transparent", color: i === ai ? palette.text : palette.textDim, fontWeight: i === ai ? 700 : 500 }}
                >
                  {it.title}
                </button>
              ))}
            </div>
            {cur && (
              <div role="tabpanel" className={`grid gap-8 @3xl:gap-14 items-center ${showImg ? "@3xl:grid-cols-[1.05fr_1fr]" : ""}`}>
                <div className="min-w-0">
                  <Field
                    editable={editable}
                    as="h3"
                    className="font-heading text-[length:calc(26px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))] leading-[1.12] mb-4"
                    selected={selectedFieldKey === fieldSel("title", cur.title, "rubriken i rutan", ai)?.key}
                    onSelect={() => { const s = fieldSel("title", cur.title, "rubriken i rutan", ai); s && onSelectField?.(s); }}
                  >
                    {cur.title}
                  </Field>
                  <Field
                    editable={editable}
                    as="p"
                    className="text-[15px] leading-relaxed whitespace-pre-line"
                    style={{ color: palette.textDim }}
                    selected={selectedFieldKey === fieldSel("body", cur.body, "texten i rutan", ai)?.key}
                    onSelect={() => { const s = fieldSel("body", cur.body, "texten i rutan", ai); s && onSelectField?.(s); }}
                  >
                    {editable || !hasMore ? cur.body : moreOpen ? cur.body : (rest ? lead : (cur.body.slice(0, 300).replace(/\s+\S*$/, "") + "…"))}
                  </Field>
                  {!editable && hasMore && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setTabMore((m) => ({ ...m, [ai]: !moreOpen })); }}
                      aria-expanded={moreOpen}
                      className="mt-3 text-[14px] font-semibold underline underline-offset-4"
                      style={{ color: palette.text }}
                    >
                      {moreOpen ? t("Visa mindre ↑") : t("Läs mer ↓")}
                    </button>
                  )}
                  {cur.ctaLabel && (
                    <div className="mt-6">
                      <CtaPill accent={accent} link={cur.ctaLink} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} textColor={palette.text}>
                        {cur.ctaLabel}
                      </CtaPill>
                    </div>
                  )}
                </div>
                {showImg && (
                  <div className="relative aspect-[4/3] @3xl:aspect-[5/4] rounded-xl overflow-hidden">
                    <ImageOrArt
                      imageUrl={cur.imageUrl}
                      art={art}
                      fill
                      selectable={!!itemSel}
                      selected={!!itemSel && selectedImageKey === itemSel.key}
                      onSelect={() => itemSel && onSelectImage?.(itemSel)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }
      if (layout === "side-by-side") {
        return (
          <div className="grid @3xl:grid-cols-[0.8fr_1.2fr] gap-8 @3xl:gap-14 px-8 @3xl:px-14 py-14 @3xl:py-20 max-w-[1040px] mx-auto" style={{ background: sectionBg }}>
            <div>{heading}{intro}</div>
            <div><div className="flex flex-col gap-2.5">{section.items.map(renderItem)}</div>{openPill}</div>
          </div>
        );
      }
      return (
        <div className="px-8 @3xl:px-10 py-14 @3xl:py-16 mx-auto max-w-[720px]" style={{ background: sectionBg }}>
          {heading}
          {intro}
          <div className={layout === "cards" ? "flex flex-col gap-2.5" : "flex flex-col border-t"} style={layout === "list" ? { borderColor: palette.cardBorder } : undefined}>
            {section.items.map(renderItem)}
          </div>
          {openPill}
        </div>
      );
    }

    case "faq": {
      const layout = section.layout || "stacked";
      // "two-column" får en bredare container (som map/gallery) så två
      // spalter får plats sida vid sida — "stacked" håller sig smalare och
      // lättläst som en enda lång lista.
      const renderFaqItem = (item: typeof section.items[number], i: number) => {
        const open = faqOpenIndex === i;
        return (
          <div
            key={i}
            className="rounded-xl border overflow-hidden"
            style={{ borderColor: palette.cardBorder, background: palette.cardBg }}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4">
              <Field
                editable={editable}
                as="div"
                className="font-semibold text-[14.5px] flex-1"
                selected={selectedFieldKey === fieldSel("question", item.question, "frågan", i)?.key}
                onSelect={() => { const s = fieldSel("question", item.question, "frågan", i); s && onSelectField?.(s); }}
              >
                {item.question}
              </Field>
              {/* Egen knapp för att fälla ut/ihop svaret, skild från
                  Field ovan — annars skulle ett klick på frågan
                  både markera den FÖR REDIGERING och växla
                  utfällningen i samma klick (samma princip som
                  FieldBadge för knapptexter ovan). */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setFaqOpenIndex(open ? null : i);
                }}
                aria-label={open ? t("Dölj svaret") : t("Visa svaret")}
                className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[13px] font-bold"
                style={{ background: palette.bgAlt, color: palette.textDim }}
              >
                {open ? "–" : "+"}
              </button>
            </div>
            {open && (
              <div className="px-5 pb-4">
                <Field
                  editable={editable}
                  as="p"
                  className="text-[13.5px] leading-relaxed"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("answer", item.answer, "svaret", i)?.key}
                  onSelect={() => { const s = fieldSel("answer", item.answer, "svaret", i); s && onSelectField?.(s); }}
                >
                  {item.answer}
                </Field>
              </div>
            )}
          </div>
        );
      };

      return (
        <div
          className={`px-10 py-16 mx-auto ${layout === "two-column" ? "max-w-[920px]" : "max-w-[680px]"}`}
          style={{ background: sectionBg }}
        >
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-7 text-center"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          <div className={layout === "two-column" ? "grid @3xl:grid-cols-2 gap-2.5 items-start" : "flex flex-col gap-2.5"}>
            {section.items.map(renderFaqItem)}
          </div>
        </div>
      );
    }

    case "image": {
      // Ren bild över hela bredden, utan text. Tonar uppåt, nedåt eller åt
      // båda håll mot sidans (eller sektionens) bakgrund; "tall" är extra hög,
      // "row-3"/"row-4" är 3 eller 4 bilder på en rad med mosaikkänsla.
      const lay = section.layout || "plain";
      const fadeTo = sectionBg || palette.bg;
      const top = lay === "fade-top" || lay === "fade-both" || lay === "tall-fade-both";
      const bottom = lay === "fade-bottom" || lay === "fade-both" || lay === "tall-fade-both";
      const rowN = lay === "row-3" ? 3 : lay === "row-4" ? 4 : 0;
      // Nya mallar: liggande (inramad / två bilder) och stående (1–4 bilder).
      if (lay === "captioned") {
        const capSel = fieldSel("caption", (section as { caption?: string }).caption, "bildtexten");
        return (
          <div className="px-5 @3xl:px-10 py-6 @3xl:py-12" style={{ background: sectionBg }}>
            <figure className="max-w-[1000px] mx-auto">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden">
                <ImageOrArt imageUrl={section.imageUrl} art={art} fill dark={mode === "dark"} selectable={editable} selected={!!heroSelection && selectedImageKey === heroSelection.key} onSelect={() => heroSelection && onSelectImage?.(heroSelection)} />
              </div>
              {(section as { caption?: string }).caption && (
                <Field editable={editable} as="p" className="text-[13.5px] italic text-center mt-3" style={{ color: palette.textDim }} selected={!!capSel && selectedFieldKey === capSel.key} onSelect={() => capSel && onSelectField?.(capSel)}>
                  {(section as { caption?: string }).caption}
                </Field>
              )}
            </figure>
          </div>
        );
      }
      if (lay === "big-two-small" || lay === "portrait-landscape") {
        const n = lay === "big-two-small" ? 3 : 2;
        const list: { imageUrl?: string }[] = Array.from({ length: n }, (_, i) => (section.items || [])[i] || {});
        const cell = (i: number, cls: string) => {
          const sel = galleryItemSelection(i);
          return (
            <div key={i} className={`relative overflow-hidden rounded-xl min-w-0 ${cls}`}>
              <ImageOrArt imageUrl={list[i].imageUrl} art={art} fill dark={mode === "dark"} selectable={!!sel} selected={!!sel && selectedImageKey === sel.key} onSelect={() => sel && onSelectImage?.(sel)} />
            </div>
          );
        };
        return (
          <div className="px-5 @3xl:px-10 py-6 @3xl:py-12" style={{ background: sectionBg }}>
            {lay === "big-two-small" ? (
              <div className="flex flex-col @3xl:flex-row gap-3 @3xl:gap-5 max-w-[1180px] mx-auto">
                {cell(0, "aspect-[3/2] @3xl:aspect-auto @3xl:flex-[2] @3xl:h-[480px]")}
                <div className="flex flex-row @3xl:flex-col gap-3 @3xl:gap-5 @3xl:flex-1 h-[150px] @3xl:h-[480px]">
                  {cell(1, "flex-1")}
                  {cell(2, "flex-1")}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 @xl:grid-cols-[1fr_1.6fr] gap-3 @3xl:gap-5 items-end max-w-[1100px] mx-auto">
                {cell(0, "aspect-[3/4]")}
                {cell(1, "aspect-[3/2]")}
              </div>
            )}
          </div>
        );
      }
      if (lay === "framed" || lay === "landscape-2" || lay.startsWith("portrait-")) {
        const n = lay === "framed" || lay === "portrait-1" ? 1 : lay === "landscape-2" || lay === "portrait-2" ? 2 : lay === "portrait-3" ? 3 : 4;
        const portrait = lay.startsWith("portrait-");
        const list: { imageUrl?: string }[] = n === 1 ? [{ imageUrl: section.imageUrl }] : Array.from({ length: n }, (_, i) => (section.items || [])[i] || {});
        const maxW = lay === "portrait-1" ? "max-w-[440px]" : lay === "portrait-2" ? "max-w-[820px]" : lay === "framed" ? "max-w-[1100px]" : "max-w-[1180px]";
        const cols = n === 1 ? "grid-cols-1" : n === 4 ? "grid-cols-2 @3xl:grid-cols-4" : n === 3 && portrait ? "grid-cols-3" : "grid-cols-1 @xl:grid-cols-2";
        return (
          <div className="px-5 @3xl:px-10 py-6 @3xl:py-12" style={{ background: sectionBg }}>
            <div className={`grid ${cols} gap-3 @3xl:gap-5 ${maxW} mx-auto`}>
              {list.map((it, i) => {
                const sel = n === 1 ? heroSelection : galleryItemSelection(i);
                // Stående bilder får en svag förskjutning så raden känns redaktionell.
                const offset = portrait && n > 1 && i % 2 === 1 ? "@3xl:mt-10" : "";
                return (
                  <div key={i} className={`relative overflow-hidden min-w-0 ${lay === "framed" ? "rounded-2xl" : "rounded-xl"} ${portrait ? "aspect-[3/4]" : lay === "framed" ? "aspect-[16/9]" : "aspect-[3/2]"} ${offset}`}>
                    <ImageOrArt
                      imageUrl={it.imageUrl}
                      art={art}
                      fill
                      dark={mode === "dark"}
                      selectable={!!sel && (n > 1 || editable)}
                      selected={!!sel && selectedImageKey === sel.key}
                      onSelect={() => sel && onSelectImage?.(sel)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      }
      if (rowN) {
        const items = Array.from({ length: rowN }, (_, i) => (section.items || [])[i] || {});
        const grow = rowN === 3 ? [1.5, 1, 1.2] : [1.3, 1, 1.5, 1];
        const hs = rowN === 3 ? ["100%", "74%", "88%"] : ["100%", "72%", "88%", "66%"];
        return (
          <div className="px-2 @3xl:px-4 py-2" style={{ background: sectionBg }}>
            <div className="flex items-center gap-2 @3xl:gap-3 h-[200px] @3xl:h-[420px]">
              {items.map((it: { imageUrl?: string }, i: number) => {
                const sel = galleryItemSelection(i);
                return (
                  <div key={i} className="relative rounded-lg overflow-hidden min-w-0" style={{ flex: `${grow[i]} 1 0`, height: hs[i] }}>
                    <ImageOrArt
                      imageUrl={it.imageUrl}
                      art={art}
                      fill
                      dark={mode === "dark"}
                      selectable={!!sel}
                      selected={!!sel && selectedImageKey === sel.key}
                      onSelect={() => sel && onSelectImage?.(sel)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      }
      const tall = lay === "tall" || lay === "tall-fade-both";
      return (
        <div className="relative" style={{ background: sectionBg }}>
          <div className={`relative ${tall ? "h-[420px] @3xl:h-[760px]" : "h-[240px] @3xl:h-[460px]"}`}>
            <ImageOrArt
              imageUrl={section.imageUrl}
              art={art}
              fill
              dark={mode === "dark"}
              selectable={editable}
              selected={!!heroSelection && selectedImageKey === heroSelection.key}
              onSelect={() => heroSelection && onSelectImage?.(heroSelection)}
            />
            {top && <div className="absolute inset-x-0 top-0 h-1/3 pointer-events-none" style={{ background: `linear-gradient(180deg, ${fadeTo} 0%, transparent 100%)` }} />}
            {bottom && <div className="absolute inset-x-0 bottom-0 h-1/3 pointer-events-none" style={{ background: `linear-gradient(0deg, ${fadeTo} 0%, transparent 100%)` }} />}
          </div>
        </div>
      );
    }

    case "map": {
      const mapQuery = encodeURIComponent(section.address || "");
      const layout = section.layout || "inline";

      if (layout === "full-bleed") {
        // Kartan går ut i hela sidans bredd, utan ram/rundade hörn — mer
        // dramatiskt än det inramade "inline"-kortet nedan. Rubrik/adress
        // ligger ändå i en begränsad läsbredd ovanpå/under.
        return (
          <div style={{ background: sectionBg }}>
            {section.heading && (
              <div className="px-10 pt-16 pb-5 max-w-[880px] mx-auto">
                <Field
                  editable={editable}
                  as="h2"
                  className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] text-center"
                  selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                  onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
                >
                  {section.heading}
                </Field>
              </div>
            )}
            <iframe
              src={`https://www.google.com/maps?q=${mapQuery}&output=embed`}
              width="100%"
              height="480"
              style={{ border: 0, display: "block" }}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title={section.heading || "Karta"}
            />
            {section.address && (
              <div className="px-10 py-5 max-w-[880px] mx-auto">
                <Field
                  editable={editable}
                  as="div"
                  className="text-[13px] text-center"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("address", section.address, "adressen")?.key}
                  onSelect={() => { const s = fieldSel("address", section.address, "adressen"); s && onSelectField?.(s); }}
                >
                  {section.address}
                </Field>
              </div>
            )}
          </div>
        );
      }

      // inline (default) — inramat kort, mindre.
      return (
        <div className="px-10 py-16 max-w-[880px] mx-auto" style={{ background: sectionBg }}>
          {section.heading && (
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-5 text-center"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
          )}
          <div className="rounded-2xl overflow-hidden border" style={{ borderColor: palette.cardBorder }}>
            {/* Enkel inbäddning utan API-nyckel — räcker för att visa var
                kunden finns, ingen interaktiv Maps-integration behövs. */}
            <iframe
              src={`https://www.google.com/maps?q=${mapQuery}&output=embed`}
              width="100%"
              height="360"
              style={{ border: 0, display: "block" }}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title={section.heading || "Karta"}
            />
          </div>
          {section.address && (
            <Field
              editable={editable}
              as="div"
              className="text-[13px] mt-3 text-center"
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("address", section.address, "adressen")?.key}
              onSelect={() => { const s = fieldSel("address", section.address, "adressen"); s && onSelectField?.(s); }}
            >
              {section.address}
            </Field>
          )}
        </div>
      );
    }

    case "video": {
      const videoId = parseYouTubeId(section.videoUrl);
      const full = section.layout === "full-bleed";
      // 16:9-ruta via aspect-video; youtube-nocookie så ingen
      // spårningscookie sätts förrän besökaren själv spelar videon.
      const frame = videoId ? (
        <div className={`aspect-video w-full overflow-hidden ${full ? "" : "rounded-2xl border"}`} style={full ? undefined : { borderColor: palette.cardBorder }}>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}`}
            className="w-full h-full block border-0"
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            title={section.heading || "Video"}
          />
        </div>
      ) : (
        <div className="aspect-video w-full flex items-center justify-center text-[13px] rounded-2xl border" style={{ borderColor: palette.cardBorder, color: palette.textDim }}>
          {t("Videolänken känns inte igen som en YouTube-länk.")}
        </div>
      );
      const heading = section.heading && (
        <Field
          editable={editable}
          as="h2"
          className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-5 text-center"
          selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
          onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
        >
          {section.heading}
        </Field>
      );
      const caption = section.caption && (
        <Field
          editable={editable}
          as="div"
          className="text-[13px] mt-3 text-center"
          style={{ color: palette.textDim }}
          selected={selectedFieldKey === fieldSel("caption", section.caption, "bildtexten")?.key}
          onSelect={() => { const s = fieldSel("caption", section.caption, "bildtexten"); s && onSelectField?.(s); }}
        >
          {section.caption}
        </Field>
      );
      if (full) {
        return (
          <div style={{ background: sectionBg }}>
            {heading && <div className="px-10 pt-16 max-w-[880px] mx-auto">{heading}</div>}
            {frame}
            {caption && <div className="px-10 py-5 max-w-[880px] mx-auto">{caption}</div>}
          </div>
        );
      }
      return (
        <div className="px-10 py-16 max-w-[880px] mx-auto" style={{ background: sectionBg }}>
          {heading}
          {frame}
          {caption}
        </div>
      );
    }

    case "social": {
      return (
        <div className="px-10 py-16 max-w-[880px] mx-auto" style={{ background: sectionBg }}>
          {section.heading && (
            <Field
              editable={editable}
              as="h2"
              className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3 text-center"
              selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
          )}
          {section.body && (
            <Field
              editable={editable}
              as="p"
              className="text-[15px] leading-relaxed mb-6 text-center max-w-[560px] mx-auto"
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "texten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "texten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
          )}
          <SocialFeedBlock
            source={section.source}
            height={section.height}
            title={section.heading || "Sociala medier"}
            palette={palette}
            gated={!!basePath}
          />
        </div>
      );
    }

    case "contactForm": {
      const layout = section.layout || "centered";
      const formBlock = (
        <ContactFormBlock
          section={section}
          palette={palette}
          accent={accent}
          shape={buttonShape}
          pagePath={pagePath}
          siteId={siteId}
          // Bara ett klick på den RIKTIGA, publikt nåbara sajten ska
          // spara något skarpt i kundens formulärsvar (se
          // siteId-kommentaren ovan) — i chattredigerarens
          // förhandsvisning eller /forslag-miniatyrerna visas bara en
          // "Tack, skickat!"-bekräftelse utan att något sparas.
          active={!!basePath && !!siteId}
          editable={editable}
          selected={selectedFieldKey === fieldSel("submitLabel", section.submitLabel || "Skicka", "knapptexten")?.key}
          onSelect={() => { const s = fieldSel("submitLabel", section.submitLabel || "Skicka", "knapptexten"); s && onSelectField?.(s); }}
        />
      );

      if (layout === "split-map") {
        // Enda sättet att få ett formulär och en karta att stå SIDA VID
        // SIDA — sektioner i övrigt läggs alltid under varandra, aldrig
        // bredvid, oavsett typ (se kommentaren på ContactFormSection i
        // lib/contentModel.ts).
        const mapQuery = encodeURIComponent(section.address || "");
        return (
          <div className="grid @3xl:grid-cols-2 max-w-[880px] mx-auto px-10 py-16 gap-10" style={{ background: sectionBg }}>
            <div>
              <Field
                editable={editable}
                as="h2"
                className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3"
                selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
                onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
              >
                {section.heading}
              </Field>
              {section.body && (
                <Field
                  editable={editable}
                  as="p"
                  className="text-[14.5px] mb-6"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
                  onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
                >
                  {section.body}
                </Field>
              )}
              {formBlock}
            </div>
            <div>
              <div className="rounded-2xl overflow-hidden border" style={{ borderColor: palette.cardBorder }}>
                <iframe
                  src={`https://www.google.com/maps?q=${mapQuery}&output=embed`}
                  width="100%"
                  height="320"
                  style={{ border: 0, display: "block" }}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  title={section.heading || "Karta"}
                />
              </div>
              {section.address && (
                <Field
                  editable={editable}
                  as="div"
                  className="text-[13px] mt-3 text-center"
                  style={{ color: palette.textDim }}
                  selected={selectedFieldKey === fieldSel("address", section.address, "adressen")?.key}
                  onSelect={() => { const s = fieldSel("address", section.address, "adressen"); s && onSelectField?.(s); }}
                >
                  {section.address}
                </Field>
              )}
            </div>
          </div>
        );
      }

      // centered (default)
      return (
        <div className="px-10 py-16 max-w-[560px] mx-auto" style={{ background: sectionBg }}>
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3 text-center"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          {section.body && (
            <Field
              editable={editable}
              as="p"
              className="text-[14.5px] mb-6 text-center"
              style={{ color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
          )}
          {formBlock}
        </div>
      );
    }

    case "booking": {
      const bLayout = section.layout || "standard";
      const headingEl = (extra: string) => (
        <Field
          editable={editable}
          as="h2"
          className={`font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-3 ${extra}`}
          selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
          onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
        >
          {section.heading}
        </Field>
      );
      const bodyEl = (extra: string, style?: React.CSSProperties) =>
        section.body ? (
          <Field
            editable={editable}
            as="p"
            className={`text-[14.5px] ${extra}`}
            style={style ?? { color: palette.textDim }}
            selected={selectedFieldKey === fieldSel("body", section.body, "brödtexten")?.key}
            onSelect={() => { const s = fieldSel("body", section.body, "brödtexten"); s && onSelectField?.(s); }}
          >
            {section.body}
          </Field>
        ) : null;
      const flow = (
        <BookingBlock section={section} palette={palette} accent={accent} shape={buttonShape} siteId={bookingSiteId ?? siteId ?? bookingPreviewSiteId} active={!!basePath && !!(bookingSiteId ?? siteId)} />
      );

      if (bLayout === "image-left" || bLayout === "image-right") {
        const image = (
          <ImageOrArt imageUrl={section.imageUrl} art={art} className="rounded-2xl min-h-[260px] @3xl:min-h-[520px] h-full" />
        );
        return (
          <div className="grid @3xl:grid-cols-2 gap-8 @3xl:gap-12 max-w-[1040px] mx-auto px-8 @3xl:px-12 py-14 @3xl:py-16 items-stretch" style={{ background: sectionBg }}>
            {bLayout === "image-left" && image}
            <div className="flex flex-col justify-center">
              {headingEl("")}
              {bodyEl("mb-7")}
              {flow}
            </div>
            {bLayout === "image-right" && image}
          </div>
        );
      }

      if (bLayout === "image-background") {
        return (
          <div className="relative px-6 @3xl:px-12 py-16 @3xl:py-24 overflow-hidden" style={{ minHeight: 520 }}>
            <ImageOrArt imageUrl={section.imageUrl} art={art} fill />
            <div className="absolute inset-0 pointer-events-none" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.35) 100%)" }} />
            <div className="relative max-w-[640px] mx-auto text-white text-center mb-8">
              {headingEl("")}
              {bodyEl("", { color: "rgba(255,255,255,0.85)" })}
            </div>
            <div className="relative max-w-[640px] mx-auto rounded-2xl p-6 @3xl:p-8 shadow-[0_24px_60px_rgba(0,0,0,0.3)]" style={{ background: palette.bg, color: palette.text }}>
              {flow}
            </div>
          </div>
        );
      }

      if (bLayout === "compact") {
        return (
          <div className="px-6 @3xl:px-10 py-10 max-w-[560px] mx-auto" style={{ background: sectionBg }}>
            <div className="rounded-2xl border p-5 @3xl:p-6" style={{ background: palette.cardBg, borderColor: palette.cardBorder }}>
              {headingEl("text-[length:calc(22px*var(--ycs-ts,1))]")}
              {bodyEl("mb-5 text-[13.5px]")}
              {flow}
            </div>
          </div>
        );
      }

      return (
        <div className="px-10 py-16 max-w-[680px] mx-auto" style={{ background: sectionBg }}>
          {headingEl("text-center")}
          {bodyEl("mb-7 text-center")}
          {flow}
        </div>
      );
    }

    case "mosaic": {
      const layout = section.layout || "wall";
      const wall = Array.from(new Set([...(section.imageUrls || []), ...(siteImages || [])].filter(Boolean) as string[]));
      const darkArt = artBackground("dark", accent, secondary);
      const hasText = !!(section.heading || section.body || section.ctaLabel);
      const textBlock = (cls: string, headCls: string, bodyCls: string, white: boolean) => (
        <div className={cls}>
          {(section.heading || editable) && (
            <Field
              editable={editable}
              as="h2"
              className={headCls}
              selected={selectedFieldKey === fieldSel("heading", section.heading ?? "", "rubriken")?.key}
              onSelect={() => { const s = fieldSel("heading", section.heading ?? "", "rubriken"); s && onSelectField?.(s); }}
            >
              {section.heading}
            </Field>
          )}
          {(section.body || editable) && (
            <Field
              editable={editable}
              as="p"
              className={bodyCls}
              style={white ? undefined : { color: palette.textDim }}
              selected={selectedFieldKey === fieldSel("body", section.body ?? "", "brödtexten")?.key}
              onSelect={() => { const s = fieldSel("body", section.body ?? "", "brödtexten"); s && onSelectField?.(s); }}
            >
              {section.body}
            </Field>
          )}
          {section.ctaLabel && (
            <FieldBadge
              editable={editable}
              selected={selectedFieldKey === fieldSel("ctaLabel", section.ctaLabel, "knapptexten")?.key}
              onSelect={() => { const s = fieldSel("ctaLabel", section.ctaLabel!, "knapptexten"); s && onSelectField?.(s); }}
            >
              <CtaPill accent={accent} link={section.ctaLink} newTab={section.ctaNewTab} basePath={basePath} onNavigate={onNavigate} shape={buttonShape} colorOverride={section.ctaColor} textColor={white ? "#FFFFFF" : palette.text}>
                {section.ctaLabel}
              </CtaPill>
            </FieldBadge>
          )}
        </div>
      );

      if (layout === "glass") {
        return (
          <div className="relative overflow-hidden flex items-center justify-center px-6 py-16 @3xl:py-24 min-h-[380px] @3xl:min-h-[480px]" style={{ background: "#17171A" }}>
            <PhotoMosaic urls={wall} cols={5} art={darkArt} gap={10} tileRadius={8} speed={90} className="absolute inset-0" />
            {hasText && (
              <>
                <div className="absolute inset-0 pointer-events-none" style={{ background: "rgba(12,12,14,0.5)" }} />
                <div
                  className="relative text-center text-white rounded-2xl px-7 @3xl:px-12 py-9 @3xl:py-11 max-w-[560px] w-full"
                  style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.28)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}
                >
                  {textBlock("", "font-heading text-[length:calc(27px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))] leading-tight mb-3", "text-[15px] leading-relaxed mb-6 opacity-90", true)}
                </div>
              </>
            )}
          </div>
        );
      }

      if (layout === "side") {
        return (
          <div className="grid @3xl:grid-cols-[1fr_1.1fr] items-center" style={{ background: sectionBg }}>
            {textBlock("flex flex-col justify-center items-start px-8 @3xl:px-14 py-10 @3xl:py-14", "font-heading leading-[1.1] mb-4 text-[length:calc(28px*var(--ycs-ts,1))] @3xl:text-[length:calc(38px*var(--ycs-ts,1))]", "leading-relaxed mb-6 max-w-[460px] text-[15px]", false)}
            <PhotoMosaic urls={wall} art={art} fade className="h-[300px] @3xl:h-[460px]" />
          </div>
        );
      }

      return (
        <div className="px-6 @3xl:px-10 pt-12 @3xl:pt-16 pb-2" style={{ background: sectionBg }}>
          {hasText && textBlock("max-w-[640px] mx-auto text-center flex flex-col items-center mb-6", "font-heading text-[length:calc(27px*var(--ycs-ts,1))] @3xl:text-[length:calc(34px*var(--ycs-ts,1))] leading-tight mb-3", "text-[15px] leading-relaxed mb-6", false)}
          <PhotoMosaic urls={wall} cols={5} art={art} fade gap={10} tileRadius={8} speed={90} className="h-[300px] @3xl:h-[420px] max-w-[1100px] mx-auto" />
        </div>
      );
    }

    case "newsList": {
      // Bara de LIVE artiklarna visas här — ett utkast syns bara för
      // ägaren själv (på "Nyheter"-sidan i panelen, se app/nyheter), och en
      // schemalagd artikel blir automatiskt live när dess klockslag passerat
      // (se isArticleLive i lib/newsArticles.ts).
      const live = (newsArticles || []).filter((a) => isArticleLive(a));
      const categories = Array.from(new Set(live.map((a) => a.category)));
      const visible = newsCategoryFilter ? live.filter((a) => a.category === newsCategoryFilter) : live;
      const articleHref = (slug: string) => `${pagePath || ""}/${slug}`;
      return (
        <div className="px-10 py-16 max-w-[980px] mx-auto" style={{ background: sectionBg }}>
          <Field
            editable={editable}
            as="h2"
            className="font-heading text-[length:calc(27px*var(--ycs-ts,1))] mb-8 text-center"
            selected={selectedFieldKey === fieldSel("heading", section.heading, "rubriken")?.key}
            onSelect={() => { const s = fieldSel("heading", section.heading, "rubriken"); s && onSelectField?.(s); }}
          >
            {section.heading}
          </Field>
          {live.length === 0 ? (
            <p className="text-[14px] text-center" style={{ color: palette.textDim }}>
              {t("Inga publicerade nyheter än.")}
            </p>
          ) : (
            <>
              {categories.length > 1 && (
                <div className="flex flex-wrap justify-center gap-2 mb-8">
                  <button
                    onClick={() => setNewsCategoryFilter(null)}
                    className="text-[12.5px] font-semibold px-3.5 py-1.5 rounded-full border"
                    style={
                      newsCategoryFilter === null
                        ? { background: accent, borderColor: accent, color: "#17171A" }
                        : { borderColor: palette.cardBorder, color: palette.textDim }
                    }
                  >
                    {t("Alla")}
                  </button>
                  {categories.map((c) => (
                    <button
                      key={c}
                      onClick={() => setNewsCategoryFilter(c)}
                      className="text-[12.5px] font-semibold px-3.5 py-1.5 rounded-full border"
                      style={
                        newsCategoryFilter === c
                          ? { background: accent, borderColor: accent, color: "#17171A" }
                          : { borderColor: palette.cardBorder, color: palette.textDim }
                      }
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid @3xl:grid-cols-3 gap-6">
              {visible.map((article) => (
                <CtaLink
                  key={article.id}
                  link={articleHref(article.slug)}
                  basePath={basePath}
                  onNavigate={onNavigate}
                  className="block rounded-xl overflow-hidden border"
                  style={{ borderColor: palette.cardBorder, background: palette.cardBg }}
                >
                  <ImageOrArt
                    imageUrl={article.image_url || undefined}
                    art={`linear-gradient(145deg, ${accent}55, ${accent}15)`}
                    className="aspect-[16/10]"
                  />
                  <div className="p-4">
                    <div className="font-semibold text-[15px] mb-1">{article.title}</div>
                    {article.excerpt && (
                      <div className="text-[13px] leading-snug" style={{ color: palette.textDim }}>
                        {article.excerpt}
                      </div>
                    )}
                  </div>
                </CtaLink>
              ))}
              </div>
            </>
          )}
        </div>
      );
    }

    default:
      return null;
  }
  })();
  // Sektionens bakgrund (egen bgColor eller det växlande bandet) ska täcka HELA
  // bredden. Många sektioner målar den bara på sin smala mittkolumn
  // (max-w-[900px] osv.), vilket gav mörka/ljusa kanter på sidorna på breda
  // skärmar. Här läggs den därför bakom hela sektionen; de inre målningarna har
  // samma färg och syns inte.
  if (!node) return node;
  if (sectionBg) return <div style={{ background: sectionBg, color: sectionBgColor ? palette.text : undefined }}>{node}</div>;
  return node;
}

// Ytterst tunt omslag runt SectionBlockInner — lägger bara till
// klicka-för-att-välja-HELA-SEKTIONEN ovanpå den (för textändringar: "byt
// rubriken i den här sektionen", "korta ner texten här" osv.), utan att
// röra någon av layout-grenarna ovan. En klick-markering på en enskild bild
// (ImageOrArt, selectable ovan) stoppar sin egen bubbling (e.stopPropagation)
// så den tar alltid företräde framför sektionsmarkeringen — klickar kunden
// på själva bilden menar de bilden, annars (rubrik, brödtext, bakgrund …)
// menar de sektionen.
function SectionBlock(
  props: Parameters<typeof SectionBlockInner>[0] & {
    selectedSectionKey?: string | null;
    onSelectSection?: (sel: { key: string; pagePath: string; sectionId: string; label: string }) => void;
  }
) {
  const te = useT();
  const { selectedSectionKey, onSelectSection, ...inner } = props;
  // Fokuspunkter (var i bilden det viktiga ligger) gäller bara bilderna i den
  // här sektionen: section.imageFocus för huvudbilden, item.focus för övriga.
  const focusMap: Record<string, FocusPoint> = {};
  const secAny = inner.section as any;
  if (secAny.imageUrl && secAny.imageFocus) focusMap[secAny.imageUrl] = secAny.imageFocus;
  if (Array.isArray(secAny.items)) for (const it of secAny.items) if (it?.imageUrl && it.focus) focusMap[it.imageUrl] = it.focus;
  const shapeMap: Record<string, string> = {};
  if (secAny.imageUrl && secAny.imageShape) shapeMap[secAny.imageUrl] = secAny.imageShape;
  const inlineCtx = { basePath: (inner as any).basePath, onNavigate: (inner as any).onNavigate, editing: !!(inner as any).editable };
  const rendered = <InlineLinkContext.Provider value={inlineCtx}><ImageShapeContext.Provider value={shapeMap}><ImageFocusContext.Provider value={focusMap}><SectionBlockInner {...inner} /></ImageFocusContext.Provider></ImageShapeContext.Provider></InlineLinkContext.Provider>;

  if (!inner.editable || !inner.pagePath) return rendered;

  const sel = {
    key: `${inner.pagePath}::section::${inner.section.id}`,
    pagePath: inner.pagePath,
    sectionId: inner.section.id,
    label: sectionLabel(inner.section, te),
  };
  const selected = selectedSectionKey === sel.key;

  return (
    <div className="relative group/section cursor-pointer" onClick={() => onSelectSection?.(sel)}>
      {rendered}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity ${
          selected ? "opacity-100" : "opacity-0 group-hover/section:opacity-100"
        }`}
        style={{ outline: "3px dashed #C6FF5E", outlineOffset: "-3px" }}
      />
      {/* bottom-right snarare än top-left — på startsidans overlay-bottom-hero
          (se nedan) ligger Header flytande ovanpå sektionens topp, så en
          badge däruppe skulle krocka med logotyp/menyn. Nederkanten är i
          praktiken alltid ledig, oavsett sektionstyp. */}
      <div
        className={`pointer-events-none absolute bottom-2.5 right-2.5 transition-opacity ${
          selected ? "opacity-100" : "opacity-0 group-hover/section:opacity-100"
        }`}
      >
        <span
          className="text-[11px] font-bold px-2.5 py-1 rounded-full inline-block"
          style={{ background: selected ? "#C6FF5E" : "#FFFFFF", color: "#0C1004" }}
        >
          {selected ? `${te("✓ Vald")}: ${sel.label}` : te("Klicka för att välja hela sektionen")}
        </span>
      </div>
    </div>
  );
}
