import { msg } from "@/lib/i18n/config";
import type { SiteContent, SitePageContent, Section, BackgroundMode } from "./contentModel";
import { THEME_VARIANTS, type ThemeVariant } from "./themeVariants";
import { HOME_RECIPES, applyHomeRecipe } from "./homeRecipes";

// "Välj sida för sida": kunden väljer grundstil (färg, typsnitt, knappar,
// header) och sedan en layout för varje sida. Alternativen per sida är samma
// sida med samma text och bilder, men med layouterna från de färdiga
// kombinationerna i lib/themeVariants.ts. Ingen ny AI-generering behövs.
// Valen sparas i content.onboardingPicks och skrivs in i sektionernas egna
// layout-fält, så redigeraren ser dem som vanliga val.

export type PageKind = "home" | "campaign" | "about" | "contact" | "services" | "gallery" | "other";

export const PAGE_KIND_NAMES: Record<PageKind, string> = {
  home: msg("Startsida"),
  campaign: msg("Kampanjsida"),
  about: msg("Om oss"),
  contact: msg("Kontakt"),
  services: msg("Tjänster"),
  gallery: msg("Galleri"),
  other: msg("Sida"),
};

export function pageKind(page: SitePageContent): PageKind {
  if (page.path === "/") return "home";
  const k = `${page.path} ${page.label}`.toLowerCase();
  if (/kampanj|campaign/.test(k)) return "campaign";
  if (/kontakt|contact/.test(k)) return "contact";
  if (/om-?oss|about|vilka/.test(k)) return "about";
  if (/galleri|gallery|bilder|portfolio|referens/.test(k)) return "gallery";
  if (/tj[aä]nst|service|erbjud|behandling|meny|priser|produkter/.test(k)) return "services";
  return "other";
}

// Kort namn på varje layoutkombination (id = THEME_VARIANTS[].id).
export const OPTION_NAMES: Record<string, string> = {
  luftig: msg("Luftig"),
  varm: msg("Varm"),
  "djarv-elegant": msg("Elegant"),
  redaktionell: msg("Redaktionell"),
  norden: msg("Strukturerad"),
  atelier: msg("Studio"),
  aurora: msg("Arkitektonisk"),
  nord: msg("Sansad"),
  solglimt: msg("Glad"),
  skymning: msg("Filmisk"),
  pastell: msg("Mjuk"),
  kontrast: msg("Skarp"),
  fargyta: msg("Färgyta"),
};

export type PageOption = {
  id: string;
  label: string;
  page: SitePageContent;
};

type Sec = Record<string, any>;

// Layouter för sektionstyper som inte styrs av de färdiga kombinationerna.
// Bara sådana som fungerar utan extra uppgifter (bild, adress, bokning).
const ROTATE: Record<string, string[]> = {
  testimonials: ["single-quote", "carousel-row", "side-by-side", "carousel-arrows"],
  faq: ["stacked", "two-column"],
  toggle: ["list", "cards", "side-by-side"],
  contact: ["centered", "split-info"],
  gallery: ["grid", "tiles", "masonry", "mosaic", "carousel"],
  team: ["cards", "round", "rows"],
  booking: ["standard", "compact"],
  menu: ["classic", "elegant", "cards", "tabs"],
  map: ["inline", "full-bleed"],
  fixtures: ["list", "cards"],
};

const SECOND_ABOUT = ["text-left", "image-right", "centered", "image-left"];

function styleIsDark(style: ThemeVariant): boolean {
  return style.backgroundMode === "dark";
}

// Samma sida med variantens layouter. Rör aldrig texter eller bilder.
function relayout(page: SitePageContent, v: ThemeVariant, index: number, style: ThemeVariant): SitePageContent {
  const seen: Record<string, number> = {};
  const sections = page.sections.map((orig) => {
    const s: Sec = { ...(orig as Sec) };
    const n = (seen[s.type] = (seen[s.type] ?? 0) + 1) - 1;
    switch (s.type) {
      case "hero":
        if (n === 0) s.layout = v.heroLayout === "beam" && !styleIsDark(style) ? "overlay-bottom" : v.heroLayout;
        break;
      case "about":
        s.layout = n === 0 ? v.aboutLayout : SECOND_ABOUT[(index + n) % SECOND_ABOUT.length];
        break;
      case "grid":
        if (n === 0) s.layout = v.gridLayout;
        break;
      case "cta":
        if (n === 0) s.layout = v.ctaLayout;
        break;
      default: {
        const pool = ROTATE[s.type];
        if (pool) s.layout = pool[(index + n) % pool.length];
      }
    }
    return s as Section;
  });
  return { ...page, sections };
}

const signature = (p: SitePageContent) => p.sections.map((s: Sec) => `${s.type}:${s.layout ?? ""}`).join("|");

// Sajtens innehåll utan stilvalens överstyrning av startsidans första
// hero/om oss/rutnät/uppmaning. Valen skrivs i sektionerna istället.
export function withoutThemeLayouts(content: SiteContent): SiteContent {
  const theme = { ...content.theme };
  delete theme.heroLayout;
  delete theme.aboutLayout;
  delete theme.gridLayout;
  delete theme.ctaLayout;
  return { ...content, theme };
}

// Ska aldrig bli färre än så här många alternativ per sida.
export const MIN_OPTIONS = 8;
const MAX_OPTIONS = 14;
const TONES: BackgroundMode[] = ["warm", "light", "dark"];
const TONE_NAMES: Record<string, string> = { warm: msg("varm"), light: msg("ljus"), dark: msg("mörk") };
const ADDED_HEROES = ["centered", "split-right", "overlay-bottom", "fade-bottom", "split-left", "quad", "editorial", "collage"];

const withTone = (p: SitePageContent, tone: BackgroundMode): SitePageContent => ({ ...p, backgroundMode: tone });

// Alla distinkta alternativ för en sida, minst MIN_OPTIONS. Först layoutkombinationerna
// (förvalet först). Räcker de inte, samma kombinationer med en annan bakgrundston
// på sidan, och sist en toppbild som läggs in på sidor som saknar en.
export function pageOptions(content: SiteContent, pagePath: string, style: ThemeVariant): PageOption[] {
  const base = withoutThemeLayouts(content);
  const page = base.pages.find((p) => p.path === pagePath);
  if (!page) return [];
  const isHome = page.path === "/";
  const out: PageOption[] = [];
  const seen = new Set<string>();
  const push = (id: string, label: string, p: SitePageContent) => {
    if (out.length >= MAX_OPTIONS) return;
    const sig = `${p.backgroundMode ?? ""}#${signature(p)}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    out.push({ id, label, page: p });
  };

  const ordered = [style, ...THEME_VARIANTS.filter((v) => v.id !== style.id)];
  ordered.forEach((v, i) => {
    let p = relayout(page, v, i, style);
    if (isHome) {
      const tmp = applyHomeRecipe({ ...base, pages: base.pages.map((x) => (x.path === page.path ? p : x)) }, HOME_RECIPES[i % HOME_RECIPES.length].id);
      p = tmp.pages.find((x) => x.path === page.path)!;
    }
    push(v.id, OPTION_NAMES[v.id] ?? v.label, p);
  });

  const layoutOptions = out.slice();
  const tones = TONES.filter((m) => m !== style.backgroundMode);
  if (out.length < MIN_OPTIONS) {
    for (const tone of tones) for (const o of layoutOptions) {
      if (out.length >= MIN_OPTIONS) break;
      push(`${o.id}~${tone}`, `${o.label}, ${TONE_NAMES[tone]}`, withTone(o.page, tone));
    }
  }

  // Sidor utan toppbild får en, med sidans rubrik och första text.
  const hasHero = page.sections.some((x) => x.type === "hero");
  if (out.length < MIN_OPTIONS && !hasHero) {
    const first = (page.sections[0] ?? {}) as Sec;
    const heroFor = (layout: string, k: number): SitePageContent => ({
      ...page,
      sections: [
        { id: `${page.path.replace(/\W+/g, "") || "p"}-hero-${k}`, type: "hero", layout, headline: first.heading || first.headline || page.label, body: first.intro || first.body || "" } as unknown as Section,
        ...page.sections,
      ],
    });
    const heroes = style.backgroundMode === "dark" ? [...ADDED_HEROES, "beam"] : ADDED_HEROES;
    for (let k = 0; k < heroes.length && out.length < MIN_OPTIONS; k++) {
      const label = `${t0(heroes[k])}`;
      push(`h${k}`, label, heroFor(heroes[k], k));
    }
    for (const tone of tones) for (let k = 0; k < heroes.length && out.length < MIN_OPTIONS + 4; k++) {
      push(`h${k}~${tone}`, `${t0(heroes[k])}, ${TONE_NAMES[tone]}`, withTone(heroFor(heroes[k], k), tone));
    }
  }
  return out;
}

const HERO_NAMES: Record<string, string> = {
  centered: msg("Med toppbild, centrerad"), "split-right": msg("Med toppbild, delad"), "overlay-bottom": msg("Med toppbild, text över bilden"),
  "fade-bottom": msg("Med toppbild, tonad"), "split-left": msg("Med toppbild, bild till vänster"), quad: msg("Med toppbild, hög bild"),
  editorial: msg("Med toppbild, redaktionell"), collage: msg("Med toppbild, collage"), beam: msg("Med toppbild, mörk"),
};
const t0 = (layout: string) => HERO_NAMES[layout] ?? msg("Med toppbild");

// Innehållet med ett alternativ inbyggt på sin sida, för förhandsvisning.
export function contentWithOption(content: SiteContent, pagePath: string, option: PageOption): SiteContent {
  const base = withoutThemeLayouts(content);
  return { ...base, pages: base.pages.map((p) => (p.path === pagePath ? option.page : p)) };
}

export function styleById(id: string | undefined | null): ThemeVariant {
  return THEME_VARIANTS.find((v) => v.id === id) ?? THEME_VARIANTS.find((v) => v.recommended) ?? THEME_VARIANTS[0];
}
