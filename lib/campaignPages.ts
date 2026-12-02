import { msg } from "@/lib/i18n/config";
import type { SitePageContent, Section } from "./contentModel";

// Mallar för en kampanjsida: en egen sida (/kampanj) för ett erbjudande, med
// platshållartexter kunden byter ut. Byggs av vanliga sektioner, så allt går
// att ändra i redigeraren. Bilder fylls med platshållare tills kunden lägger in egna.

export type CampaignPageTemplate = {
  id: string;
  name: string;
  desc: string;
  build: (seed?: CampaignSeed) => SitePageContent;
};

// Det AI:n skrev på kampanjsidan i onboardingen, om kunden valt den sidan.
// Används i mallens första toppbild och knapp, så mallen börjar med kundens
// egna ord i stället för platshållare.
export type CampaignSeed = { path?: string; label?: string; headline?: string; body?: string; ctaLabel?: string; ctaLink?: string };

const PATH = "/kampanj";
const LABEL = "Kampanj";
const SOON = "Beskriv erbjudandet med några rader: vad ingår, vad kostar det och hur länge gäller det?";
const CTA = { ctaLabel: "Boka nu", ctaLink: "/kontakt" };

const page = (sections: Section[], seed?: CampaignSeed): SitePageContent => ({
  path: seed?.path ?? PATH,
  label: seed?.label ?? LABEL,
  sections: sections.map((sec: any, i) =>
    i === 0 && sec.type === "hero"
      ? ({ ...sec, ...(seed?.headline ? { headline: seed.headline } : {}), ...(seed?.body ? { body: seed.body } : {}), ...(seed?.ctaLabel ? { ctaLabel: seed.ctaLabel } : {}), ...(seed?.ctaLink ? { ctaLink: seed.ctaLink } : {}) } as Section)
      : sec
  ),
});
const s = (v: Record<string, unknown>) => v as unknown as Section;

const steps = [
  { title: "Välj erbjudandet", body: "Berätta kort vad kunden får och vad som gör det extra bra just nu." },
  { title: "Hör av dig", body: "Boka, ring eller skriv till oss. Det tar bara en minut." },
  { title: "Vi gör resten", body: "Vi tar hand om allt och du får ditt erbjudande till det utlovade priset." },
];
const perks = [
  { title: "Tydligt pris", body: "Skriv vad det kostar och vad som ingår." },
  { title: "Begränsad tid", body: "Berätta hur länge erbjudandet gäller." },
  { title: "Enkelt att boka", body: "Visa hur man tar del av erbjudandet." },
];
const packages = [
  { title: "Bas", body: "Det viktigaste. Skriv pris och vad som ingår." },
  { title: "Populär", body: "Mest för pengarna. Skriv pris och vad som ingår." },
  { title: "Premium", body: "Allt ingår. Skriv pris och vad som ingår." },
];

export const CAMPAIGN_PAGE_TEMPLATES: CampaignPageTemplate[] = [
  {
    id: "erbjudande",
    name: msg("Erbjudandet i fokus"),
    desc: msg("Stor rubrik, tre fördelar och en tydlig knapp."),
    build: (seed) => page([
      s({ id: "k-hero", type: "hero", layout: "centered", eyebrow: "Kampanj", headline: "Specialerbjudande just nu", body: SOON, ...CTA }),
      s({ id: "k-grid", type: "grid", layout: "icon-row", heading: "Därför ska du passa på", items: perks }),
      s({ id: "k-cta", type: "cta", layout: "centered", heading: "Missa inte erbjudandet", body: "Gäller så länge lagret eller tiden räcker.", ...CTA }),
    ], seed),
  },
  {
    id: "bildstark",
    name: msg("Bildstark"),
    desc: msg("Text över en stor bild, därefter hur det går till."),
    build: (seed) => page([
      s({ id: "k-hero", type: "hero", layout: "overlay-bottom", eyebrow: "Kampanj", headline: "Ett erbjudande du inte vill missa", body: SOON, ...CTA }),
      s({ id: "k-about", type: "about", layout: "image-right", heading: "Så fungerar det", body: "Förklara erbjudandet steg för steg. Vad får man, vem passar det för och hur tar man del av det?" }),
      s({ id: "k-cta", type: "cta", layout: "image-bleed", heading: "Redo att boka?", body: "Hör av dig så hjälper vi dig.", ...CTA }),
    ], seed),
  },
  {
    id: "paket",
    name: msg("Tre paket"),
    desc: msg("Jämför tre alternativ sida vid sida, med frågor och svar."),
    build: (seed) => page([
      s({ id: "k-hero", type: "hero", layout: "split-right", eyebrow: "Kampanj", headline: "Välj det paket som passar dig", body: SOON, ...CTA }),
      s({ id: "k-grid", type: "grid", layout: "cards", heading: "Våra kampanjpaket", items: packages }),
      s({ id: "k-faq", type: "faq", layout: "stacked", heading: "Vanliga frågor", items: [
        { question: "Hur länge gäller erbjudandet?", answer: "Skriv sista dag eller hur länge lagret räcker." },
        { question: "Kan jag kombinera med andra rabatter?", answer: "Skriv om erbjudandet går att kombinera." },
      ] }),
      s({ id: "k-cta", type: "cta", layout: "split", heading: "Osäker på vilket paket?", body: "Hör av dig så hjälper vi dig välja.", ...CTA }),
    ], seed),
  },
  {
    id: "steg",
    name: msg("Steg för steg"),
    desc: msg("Tre enkla steg från intresse till bokning."),
    build: (seed) => page([
      s({ id: "k-hero", type: "hero", layout: "fade-bottom", eyebrow: "Kampanj", headline: "Så tar du del av erbjudandet", body: SOON, ...CTA }),
      s({ id: "k-grid", type: "grid", layout: "numbered", heading: "Tre enkla steg", items: steps }),
      s({ id: "k-cta", type: "cta", layout: "dark-split", heading: "Kom igång idag", body: "Det tar bara en minut.", ...CTA }),
    ], seed),
  },
  {
    id: "omdomen",
    name: msg("Berättelse och omdömen"),
    desc: msg("Berätta varför, visa vad andra tycker och avsluta med en knapp."),
    build: (seed) => page([
      s({ id: "k-hero", type: "hero", layout: "split-left", eyebrow: "Kampanj", headline: "Därför gör vi det här erbjudandet", body: SOON, ...CTA }),
      s({ id: "k-about", type: "about", layout: "text-left", heading: "Bakgrunden", body: "Berätta varför ni har just det här erbjudandet och vem det passar." }),
      s({ id: "k-test", type: "testimonials", layout: "carousel-row", heading: "Det säger andra", items: [
        { quote: "Skriv ett omdöme från en nöjd kund här.", author: "Namn" },
        { quote: "Ett omdöme till gör kampanjen mer trovärdig.", author: "Namn" },
      ] }),
      s({ id: "k-cta", type: "cta", layout: "split", heading: "Vill du också vara med?", body: "Hör av dig så berättar vi mer.", ...CTA }),
    ], seed),
  },
  {
    id: "kort",
    name: msg("Kort och tydlig"),
    desc: msg("Bara det viktigaste: en rubrik och en knapp."),
    build: (seed) => page([
      s({ id: "k-hero", type: "hero", layout: "quad", eyebrow: "Kampanj", headline: "Erbjudande just nu", body: SOON, ...CTA }),
      s({ id: "k-cta", type: "cta", layout: "centered", heading: "Boka innan det tar slut", body: "Vi svarar snabbt.", ...CTA }),
    ], seed),
  },
];

export function campaignTemplateById(id: unknown): CampaignPageTemplate | undefined {
  return CAMPAIGN_PAGE_TEMPLATES.find((t) => t.id === id);
}

// Texten AI:n skrev på kundens kampanjsida (första toppbilden), om den finns.
export function campaignSeed(page: SitePageContent): CampaignSeed {
  const hero = page.sections.find((x) => x.type === "hero") as any;
  const first = (hero ?? page.sections[0] ?? {}) as any;
  return {
    path: page.path,
    label: page.label,
    headline: first.headline || first.heading || undefined,
    body: first.body || first.intro || undefined,
    ctaLabel: first.ctaLabel || undefined,
    ctaLink: first.ctaLink || undefined,
  };
}
