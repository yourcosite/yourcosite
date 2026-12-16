import type { Campaign } from "./campaigns";
// Innehållsmodellen för en sajt. AI:n (och senare kundens redigeringsverktyg)
// jobbar ALDRIG med rå HTML/kod — bara med denna strukturerade JSON. Det gör
// det säkert att låta AI:n göra ändringar (den kan bara sätta fält som finns
// i modellen) och gör det möjligt att rendera sajten med vår egen kod.
//
// Varje sektion har ett fast "type" som bestämmer vilka fält den har. Lägg
// till fler typer här när vi vill stödja fler byggstenar — både
// förstagångsgenereringen och den senare chattredigeraren använder samma
// modell.

export type ThemeFont = "serif" | "sans";
export type BackgroundMode = "light" | "warm" | "dark";

// Knapparnas form — en tredje stilaxel utöver font/bakgrund, se
// lib/themeVariants.ts. INTE AI-vald: precis som font/backgroundMode
// bestäms den av vilken av de sex färdiga stilvarianterna kunden väljer på
// /forslag (en konsekvent "personlighet" hör ihop med varje variant,
// snarare än att fritt kunna kombineras), så den sätts i kod i
// /api/sites/choose-look, aldrig av Claude.
export type ButtonStyle = "pill" | "square" | "underline" | "soft" | "outline" | "rounded" | "gradient";

// "Skin" — en SJUNDE stilaxel ovanpå de redan befintliga (se lib/skins.ts):
// ett färg- och typografipaket som byter ut HELA färgläget (bakgrunder och
// text räknas ut från kundens egen accentfärg, inte ett fast ljust/varmt/
// mörkt läge), rubrikernas typsnitt, storlek och stil. Tillkom för att
// förslagen skulle skilja sig på riktigt — inte bara i layout. Saknas
// fältet (äldre sajter och de klassiska varianterna) renderas allt precis
// som förut.
export type SkinId = "solglimt" | "skymning" | "pastell" | "kontrast" | "fargyta";

// Headerns uppbyggnad — en FJÄRDE stilaxel, samma princip som ButtonStyle
// ovan: bunden till varje stilvariant (lib/themeVariants.ts), satt i kod i
// /api/sites/choose-look, aldrig valbar fritt och aldrig satt av Claude.
// "left" = logga vänster, meny höger (klassisk, som allt var innan det här
// fältet fanns). "centered-stacked" = loggan centrerad på en egen rad, menyn
// centrerad på raden under — varmare, mer personlig känsla. "split" = logga
// vänster, menyn centrerad i mitten — djärvare, mer redaktionell.
// De fem nya (med -button/pill-bar/minimal) har en tydlig knapp i menyn,
// t.ex. "Bokning" — se SiteTheme.headerCta och Header i SitePreview.tsx.
// "left-button" = klassisk med knapp ytterst till höger. "split-button" =
// logga vänster, meny i mitten, knapp höger. "centered-button" = loggan
// centrerad, knappen uppe till höger, menyn på raden under. "pill-bar" =
// menyn i en rundad flytande ruta, aktiv sida markerad, knapp höger.
// "minimal" = bara logga, knapp och hamburgare (även på bred skärm).
export const HEADER_LAYOUTS = ["left", "centered-stacked", "split", "left-button", "split-button", "centered-button", "pill-bar", "minimal"] as const;
export type HeaderLayout = (typeof HEADER_LAYOUTS)[number];
export const HEADER_BUTTON_LAYOUTS: readonly HeaderLayout[] = ["left-button", "split-button", "centered-button", "pill-bar", "minimal"];

// Sidfotens uppbyggnad. centered = meny och logga centrerade (klassisk, som
// innan valet fanns). columns = logga och namn, menyn som en lista och
// sociala medier i tre kolumner. split = logga vänster och meny höger.
// minimal = en enda smal rad. band = färgyta i kundens accentfärg.
// dark = alltid mörk sidfot, oavsett sajtens bakgrund.
export const FOOTER_LAYOUTS = ["centered", "columns", "split", "minimal", "band", "dark"] as const;
export type FooterLayout = (typeof FOOTER_LAYOUTS)[number];

// Hur språkväljaren ser ut i menyn på en sajt med extra språk. globe = jordglob
// och språkkod, flag = flagga, name = språkets namn, codes = alla språkkoder
// direkt i menyn (SV · EN), hidden = ingen väljare (språken nås bara via
// adresserna).
export const LANGUAGE_STYLES = ["globe", "flag", "name", "codes", "hidden"] as const;
export type LanguageStyle = (typeof LANGUAGE_STYLES)[number];

export interface SiteTheme {
  skin?: SkinId;
  /** Kundens egen justering av rubrikernas storlek (1 = som mallen). Multipliceras med skinnets skala. */
  headingScale?: number;
  /** Avstånd mellan sektionerna. Saknas = standard. Satt av Millie. */
  sectionSpacing?: "compact" | "airy";
  /** Textjustering på hela sajten (sektionernas egen textAlign går före). Saknas = som mallen. Satt av Millie. */
  textAlign?: TextAlign;
  accentColor: string;
  secondaryColors: string[];
  font: ThemeFont;
  // Vilken av de tre stilvarianterna (lib/themeVariants.ts) kunden valt på
  // /forslag. "light" tills kunden har valt — satt av AI:n som startgissning.
  backgroundMode: BackgroundMode;
  // Saknas den (sajter skapade innan det här fältet fanns) faller
  // SitePreview.tsx tillbaka på "pill" — se buttonShape där.
  buttonStyle?: ButtonStyle;
  // Saknas den (sajter skapade innan det här fältet fanns) faller
  // SitePreview.tsx tillbaka på "left" — se headerLayout där.
  headerLayout?: HeaderLayout;
  // Sidfotens uppbyggnad. Saknas = "centered". Satt i designpanelen eller av Millie.
  footerLayout?: FooterLayout;
  // Språkväljarens utseende. Saknas = "globe".
  languageStyle?: LanguageStyle;
  // Knappen i menyn (bara i header-stilarna med knapp, se HEADER_BUTTON_LAYOUTS).
  // Saknas den väljs automatiskt: sidan med bokning ("Bokning"), annars
  // sidan med kontakt. path = vilken sida knappen går till, label = texten
  // (annars sidans egen rubrik), off = ingen knapp alls. Satt av Millie.
  // Halvgenomskinlig mörk meny som ligger över heroens bild (bilden syns
  // svagt igenom). Gäller sidor där första sektionen är en hero med
  // layouten overlay-bottom, fade-bottom eller beam. Satt av Millie.
  headerGlass?: boolean;
  // Bakgrundsfärg (hex) bakom loggan i sidhuvudet, t.ex. vit så en mörk logga syns. Satt av Millie.
  logoBg?: string;
  headerCta?: { path?: string; label?: string; off?: boolean; hideFromMenu?: boolean; style?: ButtonStyle; color?: string; newTab?: boolean };
  // FEMTE stilaxeln, samma princip: bunden till varje stilvariant
  // (lib/themeVariants.ts), satt i kod i /api/sites/choose-look. Gäller
  // BARA startsidans hero (se SitePreview.tsx) — undersidornas hero-layout
  // sätts fortfarande fritt av AI:n vid genereringen för variation.
  // Saknas den faller startsidans hero tillbaka på sitt eget AI-satta
  // layout-värde, precis som innan den här axeln fanns.
  heroLayout?: HeroLayout;
  // SJÄTTE/SJUNDE/ÅTTONDE stilaxeln, samma princip som heroLayout ovan —
  // men för startsidans FÖRSTA "about"/"grid"/"cta"-sektion (om någon
  // finns), inte bara heron. Tillkom efter kundfeedback: "exakt samma
  // under hero på alla förslag, samma ingångar och samma upplägg" — innan
  // de här fälten fanns var hela resten av sidan (allt UTOM heron)
  // identisk mellan de sju/åtta förhandsvisningarna på /forslag, bara
  // heron skilde sig åt. Nu har varje stilvariant en egen, konsekvent
  // "känsla" rakt igenom startsidan, inte bara i heron. Rör aldrig
  // undersidornas sektioner, och rör bara den FÖRSTA sektionen av
  // respektive typ på startsidan — finns t.ex. två "grid"-sektioner
  // på startsidan påverkas bara den första.
  aboutLayout?: AboutLayout;
  gridLayout?: GridLayout;
  ctaLayout?: CtaLayout;
}

export type HeroLayout = "centered" | "split-left" | "split-right" | "overlay-bottom" | "fade-bottom" | "fade-both" | "card-over" | "collage" | "quad" | "editorial" | "beam" | "mosaic";
export type AboutLayout = "text-left" | "centered" | "stats-split" | "image-full" | "image-stats" | "image-left" | "image-right" | "portrait-left" | "portrait-right" | "landscape-top" | "landscape-bottom";
// Om oss-layouter som visar en bild (imageUrl) tillsammans med texten.
export const ABOUT_IMAGE_LAYOUTS: string[] = ["image-full", "image-stats", "image-left", "image-right", "portrait-left", "portrait-right", "landscape-top", "landscape-bottom"];
export const GRID_LAYOUTS: GridLayout[] = [
  "cards", "alternating-rows", "list", "numbered", "bento", "icon-row", "divided-columns", "intro-divided",
  "icon-cards", "icon-circles", "icon-list", "icon-top-rule", "image-cta-cards",
];
export type GridLayout = "cards" | "alternating-rows" | "list" | "numbered" | "bento" | "icon-row" | "divided-columns" | "intro-divided" | "icon-cards" | "icon-circles" | "icon-list" | "icon-top-rule" | "image-cta-cards";
export type TestimonialsLayout = "single-quote" | "carousel-row" | "side-by-side" | "full-bleed" | "carousel-arrows";
export type CtaLayout = "centered" | "split" | "image-bleed" | "dark-split" | "fade-bottom" | "fade-both" | "mosaic-glass";
export type ContactLayout = "centered" | "split-info";
export type FaqLayout = "stacked" | "two-column";
export type BookingLayout = "standard" | "compact" | "image-left" | "image-right" | "image-background";
export type MapLayout = "inline" | "full-bleed";
export type VideoLayout = "inline" | "full-bleed";
export type ToggleLayout = "list" | "cards" | "side-by-side" | "tabs";
// Liggande mallar: "framed" (en inramad bild), "landscape-2" (två bilder sida vid sida).
// Stående mallar: "portrait-1" till "portrait-4" (en till fyra stående bilder på rad).
export type ImageLayout = "plain" | "fade-top" | "fade-bottom" | "fade-both" | "tall" | "tall-fade-both" | "row-3" | "row-4" | "framed" | "landscape-2" | "portrait-1" | "portrait-2" | "portrait-3" | "portrait-4" | "captioned" | "big-two-small" | "portrait-landscape";

export interface HeroSection {
  id: string;
  type: "hero";
  // AI:n väljer en av fyra uppbyggnader utifrån ton/bransch/referenser —
  // se lib/themeVariants-oberoende layoutbibliotek i SitePreview.tsx.
  layout: HeroLayout;
  eyebrow?: string;
  headline: string;
  body: string;
  ctaLabel?: string;
  // Vart knappen ska leda — antingen en av sajtens egna sidor (exakt som
  // i SitePageContent.path, t.ex. "/kontakt") eller en fullständig extern
  // URL ("https://..."). Saknas den är knappen bara dekorativ text, precis
  // som innan det här fältet fanns.
  ctaLink?: string;
  // true = öppna länken i ett nytt fönster, false = i samma. Saknas fältet:
  // egna sidor i samma fönster, externa adresser i ett nytt.
  ctaNewTab?: boolean;
  // Fri hex-färg på JUST DEN HÄR knappen, satt av Millie — oberoende av
  // sajtens vanliga accentfärg (SiteTheme.accentColor). Samma princip som
  // bgColor ovan (fri hex, kontrastsäker text räknas ut automatiskt — se
  // textOn i components/SitePreview.tsx), bara för knappen istället för
  // hela sektionens bakgrund. Saknas fältet används accentfärgen, precis
  // som innan det här fältet fanns. Samma fält finns på CtaSection och på
  // GridSection (bara meningsfullt för layout "intro-divided", som har en
  // egen knapp).
  ctaColor?: string;
  // Satt i kod (aldrig av AI:n) utifrån kundens egna uppladdade foton,
  // om några finns — se lib/assignUploadedImages.ts.
  imageUrl?: string;
  // Fri hex-bakgrundsfärg på JUST DEN HÄR sektionen, satt av Millie
  // (chattredigeraren, /api/sites/edit) — oberoende av sidans
  // (SitePageContent.backgroundMode) och sajtens (SiteTheme.backgroundMode)
  // vanliga läge. Tillkom efter kundfeedback: det gick bara att ändra
  // färgen för en hel sida eller hela sajtens tema, inte en enskild
  // sektion. Till skillnad från backgroundMode (tre färdiga, alltid
  // kontrastsäkra lägen, se kommentaren vid SitePageContent nedan) är det
  // HÄR en fri hex ("#RRGGBB") — kunden valde det uttryckligen, så
  // text-/kort-/kantfärg räknas ut automatiskt från bakgrundens ljushet
  // istället för att slås upp i en färdig tabell (se buildContrastPalette
  // i components/SitePreview.tsx). Saknas fältet (alla sektioner innan det
  // här fanns, och alla sektioner kunden inte bett ändra) renderas
  // sektionen precis som förut. Samma fält finns (med samma princip, samma
  // kommentar gäller) på ALLA sektionstyper i den här filen, inte bara
  // HeroSection.
  bgColor?: string;
  // Bara använd av layout "collage" — en kort, KURSIV fortsättning på
  // rubriken, på egen rad (t.ex. rubrik "Turn Your Vision" + emphasis
  // "Into Something Real") — den redaktionella "blandad stil"-känslan
  // kundens referenssajter (Lumora/Atelier/Norden/Lume) alla hade.
  // Valfri — saknas den visas bara rubriken, som vanligt.
  headlineEmphasis?: string;
  // Bara använd av layout "collage" (index 1, "collageB") och "editorial"
  // (index 0) — EXTRA bild utöver imageUrl, satt i kod precis som
  // imageUrl — se lib/assignUploadedImages.ts. "quad" använder INTE
  // längre det här fältet (se stats-kommentaren nedan för varför).
  collageImageUrls?: string[];
  // Använd av layout "quad" (en kort BOCK-rad under knappen, bara
  // stat.label visas — t.ex. "Certifierad sedan 2014" — stat.value
  // används inte där, se kundens referenskod "hero-checks") och
  // "collage" (det flytande "checklista"-kortet nere i högra hörnet,
  // över bilden — INTE under CTA-knappen, se kundens referenskod för
  // "collage"). 2-3 korta nyckeltal (t.ex. "15+ år i branschen").
  // VIKTIGT: AI:n får ALDRIG hitta på siffror om kunder/omdömen/länder —
  // bara sådant kunden faktiskt skrivit i sin brief (grundat år, antal
  // orter, certifiering etc). Saknas tydliga sådana fakta ska fältet
  // utelämnas helt, se schema-beskrivningen i lib/siteContentSchema.ts.
  stats?: { value: string; label: string }[];
}

export interface AboutSection {
  id: string;
  type: "about";
  // Saknas den (äldre sajter, från innan det här fältet fanns) renderas
  // sektionen som "text-left" — se SitePreview.tsx.
  layout?: AboutLayout;
  heading: string;
  body: string;
  // Bara använd av layout "stats-split" — två foton i OLIKA höjd sida
  // vid sida (ett kort, ett högt — kundens "Atelier"-referenskod hade
  // exakt den kompositionen i sin "results"-sektion), satta i kod precis
  // som HeroSection.collageImageUrls — se lib/assignUploadedImages.ts.
  collageImageUrls?: string[];
  // Använd av BÅDE "stats-split" (nyckeltalsraden bredvid texten) OCH
  // "image-stats" (kundens "NORD"-referenskod, "impact"-sektionen — samma
  // nyckeltalsrad, men under en mörk, tonad textruta istället för bredvid
  // texten). SAMMA regel som HeroSection.stats: ENDAST sådant kunden
  // faktiskt skrivit i sin brief, ALDRIG påhittade siffror. Saknas tydliga
  // fakta, utelämna fältet helt — sektionen renderas då bara utan
  // nyckeltalsraden.
  stats?: { value: string; label: string }[];
  // Använd av "image-left"/"image-right" (en inramad bild BREDVID texten),
  // och av BÅDE "image-full" OCH "image-stats" — EN bild som täcker
  // hela sektionens höjd, satt i kod precis som HeroSection.imageUrl —
  // se lib/assignUploadedImages.ts.
  imageUrl?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
  // Vart "Läs mer →"-raden (layouterna "image-full"/"image-stats") leder —
  // samma princip som HeroSection.ctaLink. Saknas den är raden bara
  // dekorativ text, som förut.
  ctaLink?: string;
  // true = öppna länken i ett nytt fönster, false = i samma. Saknas fältet:
  // egna sidor i samma fönster, externa adresser i ett nytt.
  ctaNewTab?: boolean;
  // Texten på "Läs mer →"-raden. Saknas den står det "Läs mer".
  linkLabel?: string;
  // true = dölj "Läs mer →"-raden helt.
  hideLink?: boolean;
}

export interface GridItem {
  title: string;
  body: string;
  // Samma princip som HeroSection.imageUrl — tilldelas i kod, inte av AI:n.
  imageUrl?: string;
  // Fri hex-bakgrundsfärg på JUST DEN HÄR rutan (ett enskilt kort/objekt i
  // items), satt av Millie — oberoende av sektionens egen bgColor (se
  // HeroSection.bgColor) och sajtens tema. Samma kundfeedback som bgColor:
  // "en ruta eller ett kort" ska gå att färga ensam, inte bara hela
  // sektionen eller hela sajten. Samma princip (fri hex, kontrastsäker
  // text räknas ut automatiskt, se itemPalette/gridItemCardStyle i
  // components/SitePreview.tsx). Saknas fältet renderas rutan precis som
  // förut, utan egen bakgrund.
  bgColor?: string;
  // Vart rutans "Läs mer →"-rad (layouterna "divided-columns"/
  // "intro-divided") leder — samma princip som HeroSection.ctaLink.
  // Saknas den är raden bara dekorativ text, som förut.
  link?: string;
  // Se ctaNewTab ovan.
  newTab?: boolean;
  // Texten på rutans "Läs mer →"-rad. Saknas den står det "Läs mer".
  linkLabel?: string;
  // true = dölj rutans "Läs mer →"-rad helt.
  hideLink?: boolean;
  // Ikon i rutan (ett id ur lib/gridIcons.tsx). Saknas den väljs en passande
  // ikon automatiskt utifrån texten.
  icon?: string;
  // Egen knappstil på just den här rutans knapp (layouten image-cta-cards).
  ctaStyle?: ButtonStyle;
  // Egen färg på rutans knapp (hex).
  ctaColor?: string;
}

export interface GridSection {
  id: string;
  type: "grid";
  layout: GridLayout;
  heading: string;
  items: GridItem[];
  // Bara använda av layout "intro-divided" (kundens "NORD"-referenskod,
  // "solutions"-sektionen) — en kort förtext ovanför rubriken, en
  // introduktionstext och en knapp i en EGEN vänsterkolumn, bredvid (inte
  // ovanför) de avdelade korten. Utelämna för alla andra layouter.
  eyebrow?: string;
  intro?: string;
  ctaLabel?: string;
  // Se HeroSection.ctaLink ovan — samma princip.
  ctaLink?: string;
  // true = öppna länken i ett nytt fönster, false = i samma. Saknas fältet:
  // egna sidor i samma fönster, externa adresser i ett nytt.
  ctaNewTab?: boolean;
  // Se HeroSection.ctaColor — samma princip. Bara meningsfullt tillsammans
  // med ctaLabel/layout "intro-divided" (enda grid-layouten med en egen
  // knapp).
  ctaColor?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export interface TestimonialItem {
  quote: string;
  author: string;
}

export interface TestimonialsSection {
  id: string;
  type: "testimonials";
  layout: TestimonialsLayout;
  heading: string;
  items: TestimonialItem[];
  // Bara använd av layout "full-bleed" — en bild som täcker hela
  // sektionens bredd bakom citatet (se Restaurangen/Snickeriet i
  // /exempel). Satt i kod (aldrig av AI:n), precis som
  // HeroSection.imageUrl — se lib/assignUploadedImages.ts.
  imageUrl?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export interface CtaSection {
  id: string;
  type: "cta";
  layout: CtaLayout;
  heading: string;
  body: string;
  ctaLabel: string;
  // Se HeroSection.ctaLink ovan — samma princip.
  ctaLink?: string;
  // true = öppna länken i ett nytt fönster, false = i samma. Saknas fältet:
  // egna sidor i samma fönster, externa adresser i ett nytt.
  ctaNewTab?: boolean;
  // Se HeroSection.ctaColor — samma princip.
  ctaColor?: string;
  // Bara använd av layout "image-bleed" — en riktig bild som täcker hela
  // sektionens bredd bakom en mörk gradient, med rubrik/text VÄNSTERSTÄLLD
  // ovanpå (till skillnad från testimonials "full-bleed", som är ett
  // centrerat citat). Satt i kod (aldrig av AI:n), som
  // TestimonialsSection.imageUrl — se lib/assignUploadedImages.ts.
  imageUrl?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export interface ContactSection {
  id: string;
  type: "contact";
  layout: ContactLayout;
  heading: string;
  body: string;
  email?: string;
  phone?: string;
  address?: string;
  // Öppettider som fri text, en rad per dag eller dagintervall, t.ex.
  // "Mån–fre 9–18". Visas i kontaktsektionen och räknas i SEO-analysen.
  hours?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export type GalleryLayout = "grid" | "carousel" | "masonry" | "mosaic" | "tiles";
export const GALLERY_LAYOUTS: GalleryLayout[] = ["grid", "tiles", "masonry", "mosaic", "carousel"];
export const MAX_GALLERY_IMAGES = 60;

export interface GalleryItem {
  // Samma princip som GridItem.imageUrl — tilldelas i kod (eller av Millie
  // när kunden bifogar en egen bild), aldrig en påhittad url.
  imageUrl?: string;
  caption?: string;
}

// Bildspel/galleri — flera bilder i rad, med valfri bildtext under varje.
// "grid" lägger dem i ett rutnät, "carousel" i en horisontellt skrollbar
// rad (särskilt naturlig att svepa i på mobil).
export interface GallerySection {
  id: string;
  type: "gallery";
  layout: GalleryLayout;
  heading: string;
  items: GalleryItem[];
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export type TeamLayout = "cards" | "round" | "rows" | "overlay";
export const TEAM_LAYOUTS: TeamLayout[] = ["cards", "round", "rows", "overlay"];
export const MAX_TEAM_MEMBERS = 24;

// En person på kontaktsidan. Bild, namn och titel är det som krävs — e-post
// och telefon är valfria och visas bara när de finns.
export interface TeamItem {
  // Tilldelas i kod (uppladdning i redigeraren), aldrig en påhittad adress.
  imageUrl?: string;
  name: string;
  title: string;
  email?: string;
  phone?: string;
}

export interface TeamSection {
  id: string;
  type: "team";
  layout: TeamLayout;
  heading: string;
  intro?: string;
  items: TeamItem[];
  bgColor?: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

// Vanliga frågor — varje rad går att fälla ut/ihop för sig (se
// FaqAccordion i components/SitePreview.tsx).
export interface FaqSection {
  id: string;
  type: "faq";
  // Saknas den (äldre sajter) renderas sektionen som "stacked" — se
  // SitePreview.tsx.
  layout?: FaqLayout;
  heading: string;
  items: FaqItem[];
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Utfällbara rutor med fri rubrik och innehåll (text, bild och knapp), inte
// bara frågor och svar som "faq". Flera rutor kan vara utfällda samtidigt.
export interface ToggleItem {
  title: string;
  body: string;
  // Satt i kod (kundens egna foton), visas ovanför texten när rutan är utfälld.
  imageUrl?: string;
  ctaLabel?: string;
  ctaLink?: string;
}
export interface ToggleSection {
  id: string;
  type: "toggle";
  layout?: ToggleLayout;
  // Vilka rutor som är utfällda när sidan laddas. Saknas = "first".
  openState?: "first" | "none" | "all";
  heading: string;
  // Kort text under rubriken (i "side-by-side" i vänsterkolumnen).
  intro?: string;
  items: ToggleItem[];
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Inbäddad Google Maps-karta utifrån en adress — ingen API-nyckel behövs
// för den enkla inbäddningen (se MapSection-renderingen i
// components/SitePreview.tsx).
export interface MapSection {
  id: string;
  type: "map";
  // Saknas den (äldre sajter) renderas sektionen som "inline" — se
  // SitePreview.tsx.
  layout?: MapLayout;
  heading?: string;
  address: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Ren bild över hela sidans bredd, utan text eller knappar. Layouten styr om
// bilden tonar ut uppåt, nedåt eller åt båda håll mot sidans bakgrund.
export interface ImageSection {
  id: string;
  type: "image";
  layout?: ImageLayout;
  // Satt i kod (kundens egna foton), aldrig av AI:n.
  imageUrl?: string;
  // Layouter med flera bilder: "row-3"/"row-4" (mosaik), "landscape-2", "portrait-2" till "portrait-4".
  items?: { imageUrl?: string }[];
  // Bildtext under bilden, bara layouten "captioned".
  caption?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Inbäddad YouTube-video utifrån en länk — samma idé som MapSection (en
// iframe, ingen API-nyckel). Laddas via youtube-nocookie.com och bara från
// ett id som klarat parseYouTubeId (lib/youtube.ts).
export interface VideoSection {
  id: string;
  type: "video";
  // Saknas den (äldre sajter) renderas sektionen som "inline".
  layout?: VideoLayout;
  heading?: string;
  // Kundens YouTube-länk, EXAKT som de gett den — aldrig påhittad.
  videoUrl: string;
  // Valfri bildtext under videon.
  caption?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Facebook-flöde, Instagram-inlägg eller Instagram-flöde via en
// flödestjänst (Behold, Elfsight, SnapWidget). "source" är det kunden
// klistrat in, EXAKT som det var; renderingen plockar bara ut kända,
// säkra id:n ur det (lib/socialEmbed.ts) och visar aldrig råkoden.
export interface SocialSection {
  id: string;
  type: "social";
  heading?: string;
  // Kort text under rubriken.
  body?: string;
  source: string;
  // Valfri höjd i pixlar för Facebook-rutan (300 till 1000).
  height?: number;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export type ContactFormLayout = "centered" | "split-map";

// Ett RIKTIGT, ifyllbart kontaktformulär (namn/e-post/meddelande) — till
// skillnad från ContactSection ovan, som bara VISAR kontaktuppgifter.
// Inskicken sparas i databasen (tabellen site_form_submissions, se
// supabase/schema.sql) via den publika rutten /api/public/form-submit och
// syns för kunden på /statistik.
export interface ContactFormSection {
  id: string;
  type: "contactForm";
  // "split-map" lägger en inbäddad karta BREDVID formuläret (kräver
  // "address") — enda sättet att få ett kontaktformulär och en karta att
  // stå sida vid sida, eftersom sektioner annars alltid läggs under
  // varandra, aldrig bredvid, oavsett vilka typer de är.
  layout?: ContactFormLayout;
  heading: string;
  body?: string;
  // Text på skicka-knappen — "Skicka" om utelämnat.
  submitLabel?: string;
  // Bara använd när layout är "split-map" — adressen som visas i kartan
  // bredvid formuläret. Samma princip som MapSection.address: EXAKT den
  // kunden gett, aldrig påhittad.
  address?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Visar kundens publicerade nyhetsartiklar (titel, bild, ingress) som ett
// klickbart rutnät — varje kort länkar till en egen läsvy med hela artikeln
// och den bifogade bilden (se NewsArticleDetail i components/SitePreview.tsx
// och NewsArticle i lib/newsArticles.ts). Artiklarna själva skrivs och
// publiceras av kunden på /nyheter i panelen (app/nyheter/page.tsx) — INTE
// av Millie i chatten — den här sektionen bara BESTÄMMER VAR på sajten de
// visas. En sida kan ha som mest en sådan sektion.
export interface NewsListSection {
  id: string;
  type: "newsList";
  heading: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export type MosaicLayout = "wall" | "glass" | "side";
export const MOSAIC_LAYOUTS: MosaicLayout[] = ["wall", "glass", "side"];

// Egen sektion med rörlig fotomosaik: kolumner av foton som glider långsamt.
// "wall" = rubrik och text ovanför en bred mosaik, "glass" = mosaik i hela
// bredden med ett glaskort ovanpå, "side" = text bredvid mosaiken. Bilderna
// hämtas från sajtens egna foton (samma pool som hero "mosaic"); imageUrls
// används först om de finns. Rubrik och text är valfria.
export interface MosaicSection {
  id: string;
  type: "mosaic";
  layout: MosaicLayout;
  heading?: string;
  body?: string;
  ctaLabel?: string;
  ctaLink?: string;
  ctaNewTab?: boolean;
  ctaColor?: string;
  // Valfria egna foton (sätts i kod, aldrig av AI:n). Saknas de används
  // sajtens övriga foton.
  imageUrls?: string[];
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

// Bokningssektion: visar sajtens bokningsbara paket och lediga tider så att
// besökaren kan boka direkt på sidan. Själva paketen, tiderna och
// bokningarna hanteras av kunden på /bokningar i panelen (tabellerna
// booking_* och bookings, se supabase/schema.sql), aldrig av Millie i
// chatten — sektionen bestämmer bara VAR på sajten bokningen visas och med
// vilken rubrik. En sida kan ha som mest en sådan sektion.
export interface BookingSection {
  id: string;
  type: "booking";
  // "standard" (centrerad), "compact" (smal ruta), "image-left"/"image-right"
  // (bild bredvid bokningen) och "image-background" (bild bakom en
  // bokningsruta). Saknas = "standard". De tre bildlayouterna får sin bild
  // i kod (imageUrl), på samma sätt som HeroSection.imageUrl.
  layout?: BookingLayout;
  imageUrl?: string;
  heading: string;
  body?: string;
  // Se HeroSection.bgColor — samma princip.
  bgColor?: string;
}

export type MenuLayout = "classic" | "elegant" | "cards" | "tabs";
export const MENU_LAYOUTS: MenuLayout[] = ["classic", "elegant", "cards", "tabs"];
// Kostmärken på en rätt: vegetarisk, vegansk, glutenfri, laktosfri, stark.
export const MENU_TAGS = ["v", "vg", "gf", "lf", "hot"] as const;
export const MAX_MENU_CATEGORIES = 30;
export const MAX_MENU_ITEMS = 80;

export interface MenuItem {
  name: string;
  description?: string;
  // Fritext (t.ex. "189 kr" eller "145/195") — formateras aldrig om.
  price?: string;
  tags?: string[];
}

export interface MenuCategory {
  name: string;
  description?: string;
  items: MenuItem[];
}

// Restaurangmeny: kategorier med rätter, pris och kostmärken. Millie lägger
// till, ändrar och tar bort rätter med "menuOps" (lib/menuOps.ts) i stället
// för att skriva om hela sidan.
export interface MenuSection {
  id: string;
  type: "menu";
  layout: MenuLayout;
  heading: string;
  intro?: string;
  categories: MenuCategory[];
  // T.ex. allergiinformation längst ned.
  note?: string;
  bgColor?: string;
}

// Inbäddad kod från tredje part, t.ex. ett eget bokningssystem. Koden klistras
// in av kunden själv (aldrig av Millie) och körs i en isolerad ram, se
// lib/embedDoc.ts. "height" saknas = ramen anpassar sin höjd automatiskt.
export interface EmbedSection {
  id: string;
  type: "embed";
  heading?: string;
  body?: string;
  code?: string;
  height?: number;
  bgColor?: string;
}

// Sektionsegna reglage som Millie kan sätta på VILKEN sektion som helst.
// "spacing": tätare/luftigare lodrätt avstånd i just den sektionen (hero
// rörs inte). "textAlign": text vänster/mitten/höger i just den sektionen.
// Saknas fältet följer sektionen sajtens inställning (theme).
export type TextAlign = "left" | "center" | "right";
export interface SectionExtras {
  spacing?: "compact" | "airy" | "normal";
  textAlign?: TextAlign;
  // true = sektionens nederkant tonar mjukt ut i färgen på sektionen under.
  fadeBottom?: boolean;
  // true = sektionens överkant tonar mjukt ut i färgen på sektionen över.
  fadeTop?: boolean;
  // Egen knappstil på knapparna i just den här sektionen (annars sajtens theme.buttonStyle).
  ctaStyle?: ButtonStyle;
  // Form på sektionens huvudbild: rundad, oval, cirkel eller mjuka (tonade) kanter.
  imageShape?: "rounded" | "oval" | "circle" | "soft";
}

// Spelschema och resultat för ett lag: kommande matcher och spelade matcher
// med resultat. Sektionen skiljer själv på kommande och spelade (status).
export type FixtureStatus = "scheduled" | "played" | "cancelled" | "postponed";
export const FIXTURE_STATUSES: FixtureStatus[] = ["scheduled", "played", "cancelled", "postponed"];
export const MAX_FIXTURES = 200;
export interface FixtureItem {
  id: string;
  // YYYY-MM-DD
  date: string;
  // HH:MM, valfri
  time?: string;
  opponent: string;
  home: boolean;
  venue?: string;
  competition?: string;
  // Mål för laget (ourScore) och motståndaren (theirScore), bara när status är "played".
  ourScore?: number;
  theirScore?: number;
  status: FixtureStatus;
  note?: string;
}
export type FixturesLayout = "list" | "cards";
export const FIXTURES_LAYOUTS: FixturesLayout[] = ["list", "cards"];
export interface FixturesSection {
  id: string;
  type: "fixtures";
  layout?: FixturesLayout;
  heading: string;
  intro?: string;
  // Lagets namn som det ska visas i matchraden, t.ex. "Torpa FF P12".
  teamName?: string;
  items: FixtureItem[];
  bgColor?: string;
}

export type Section = (
  | HeroSection
  | AboutSection
  | GridSection
  | TestimonialsSection
  | CtaSection
  | ContactSection
  | GallerySection
  | TeamSection
  | FaqSection
  | ToggleSection
  | MapSection
  | VideoSection
  | ImageSection
  | SocialSection
  | ContactFormSection
  | NewsListSection
  | BookingSection
  | EmbedSection
  | MenuSection
  | FixturesSection
  | MosaicSection
) &
  SectionExtras;

export interface SitePageContent {
  path: string;
  label: string;
  sections: Section[];
  // Valfri överskrivning av sajtens färgtema (theme.backgroundMode) för just
  // DEN HÄR sidan — t.ex. en enskild sida med mörk bakgrund medan resten av
  // sajten är ljus. Saknas den används sajtens vanliga läge (se
  // SitePreview.tsx). Återanvänder samma tre färdiga lägen som
  // stilvalet i onboardingen (lib/themeVariants.ts) istället för en fri
  // hex-färg, så att text/kontrast/kort osv. alltid blir rätt automatiskt —
  // ingen risk att kunden (eller AI:n) råkar be om en bakgrund texten
  // försvinner mot.
  backgroundMode?: BackgroundMode;
  // Sökmotorer och delning: sidans egen titel och beskrivning (sätts av Millie).
  // Saknas de används sidans namn + sajtens namn. Används av den publicerade
  // sajten (<title>, meta description, delningsbild-text).
  seoTitle?: string;
  seoDescription?: string;
}

export interface SocialLink {
  platform: string;
  url: string;
}

// Fotograf för en stockbild (Unsplash) kunden valt i chattredigeraren —
// Unsplashs regler kräver att fotografen anges. Nyckeln i
// SiteContent.photoCredits är fotots sökväg (se lib/stockPhotos.ts).
export interface PhotoCredit {
  name: string;
  profileUrl: string;
}

export interface SiteContent {
  theme: SiteTheme;
  pages: SitePageContent[];
  photoCredits?: Record<string, PhotoCredit>;
  // Slumptal som sätts när sajten genereras — fördelar förstasidans
  // sektionsordning (lib/homeRecipes.ts) på förslagen på /forslag, så en
  // omgenerering ger en annan fördelning.
  layoutSeed?: number;
  // Satt när förstasidan innehåller EXEMPELinnehåll (påhittade citat, nyckeltal,
  // frågor) som visar vad som finns — kunden ska byta eller ta bort det.
  exampleContent?: boolean;
  // Satt när kunden laddat upp en egen logga i onboardingen. Saknas den
  // visar vi bara företagsnamnet i headern istället — aldrig en AI-skapad
  // logga, det gör vi medvetet inte.
  logoUrl?: string;
  // Kundens sociala medier-länkar från onboarding steg 2 — satta i kod,
  // aldrig valda eller hittade på av AI:n. Visas i sidfoten och på
  // kontaktsidan.
  socialLinks?: SocialLink[];
  // Google Analytics (GA4 "G-XXXXXXXXXX", eller äldre "UA-XXXXXXX-X") och
  // Meta Pixel-ID — satta av kunden själv (i chattredigerarens
  // sajtinställningar, eller genom att be Millie om det) och injicerade i
  // sajten, se TrackingScripts i components/SitePreview.tsx. Laddas ENDAST
  // när besökaren godkänt "Alla cookies" i cookiebannern — se
  // CookieBanner/showCookieBanner i samma fil.
  gaMeasurementId?: string;
  metaPixelId?: string;
  // Beskrivande bildtext (alt) per bild, med bildens url som nyckel. Satt av
  // Millie. Läses av ImageOrArt i components/SitePreview.tsx så att varje
  // bild på sajten får rätt alt utan att varje sektionstyp behöver ett eget fält.
  imageAlts?: Record<string, string>;
  // Sajtens huvudsökord för Google, t.ex. "frisör i Linköping" (bransch plus
  // ort). Satt av Millie när kunden ber om Google-optimering; används sedan
  // som utgångspunkt för alla texter hon optimerar.
  seoKeyword?: string;
  // Namnet som står i sidfoten, t.ex. "CS Kommunikationsbyrå AB". Saknas det
  // används sajtens namn. Satt av Millie.
  footerName?: string;
  // Egen delningsbild (visas när sajten delas på Facebook, LinkedIn m.fl.) och
  // egen favicon. Saknas de genereras de automatiskt, se lib/siteMeta.ts.
  shareImageUrl?: string;
  faviconUrl?: string;
  // Kampanjytor (toppremsa, textband, rutor …), schemalagda av kunden i
  // panelen Kampanjer. Se lib/campaigns.ts.
  campaigns?: Campaign[];
  // Kundens val i "välj sida för sida"-flödet på /forslag (grundstil, layout per
  // sida och eventuell kampanjsida). Används för att komma ihåg valen och för
  // att rekommendera det som flest andra väljer. Se lib/pageVariants.ts.
  onboardingPicks?: { style: string; pages: Record<string, { kind: string; option: string }> };
}

// Räknar hur många av sajtens bildbärande platser (hero + grid-items) som
// faktiskt fick ett foto av assignUploadedImages, mot hur många platser
// som finns totalt. Används för att visa kunden en tydlig signal om inga
// av hens uppladdade foton kom med i designen — annars är det omöjligt
// att se skillnad på "inga foton uppladdade" och "foton uppladdade men
// inte kopplade", vilket orsakat flera svårfelsökta buggrapporter.
export function countImageSlots(content: SiteContent): { used: number; total: number } {
  let used = 0;
  let total = 0;
  for (const page of content.pages) {
    for (const section of page.sections) {
      if (section.type === "hero") {
        total += 1;
        if (section.imageUrl) used += 1;
      } else if (section.type === "grid" || section.type === "gallery") {
        for (const item of section.items) {
          total += 1;
          if (item.imageUrl) used += 1;
        }
      }
    }
  }
  return { used, total };
}

const VALID_SECTION_TYPES = [
  "hero",
  "about",
  "grid",
  "testimonials",
  "cta",
  "contact",
  "gallery",
  "team",
  "faq",
  "toggle",
  "map",
  "video",
  "image",
  "social",
  "contactForm",
  "newsList",
  "booking",
  "embed",
  "menu",
  "fixtures",
  "mosaic",
];

// Samma sidkoll som isValidSiteContent gör per sida, brytes ut för sig så
// chattredigerarens patch-svar (se /api/sites/edit — den skickar bara
// TILLBAKA de sidor som faktiskt ändrades, inte hela sajten, för snabbhetens
// skull) kan valideras sida för sida innan de klistras in i den befintliga
// sajten.
const VALID_BACKGROUND_MODES = ["light", "warm", "dark"];

export function isValidSitePage(value: unknown): value is SitePageContent {
  if (!value || typeof value !== "object") return false;
  const page = value as any;
  if (typeof page.path !== "string" || typeof page.label !== "string") return false;
  if (!Array.isArray(page.sections)) return false;
  if (page.backgroundMode !== undefined && !VALID_BACKGROUND_MODES.includes(page.backgroundMode)) return false;
  return page.sections.every(
    (s: any) => s && typeof s.id === "string" && VALID_SECTION_TYPES.includes(s.type)
  );
}

// Snäv typ-koll av vad Claude skickar tillbaka, så vi aldrig sparar skräp i
// databasen. Inte en fullständig validator, men fångar de vanligaste felen
// (fel typ, saknade obligatoriska fält).
export function isValidSiteContent(value: unknown): value is SiteContent {
  if (!value || typeof value !== "object") return false;
  const v = value as any;
  if (!v.theme || typeof v.theme.accentColor !== "string") return false;
  if (!Array.isArray(v.theme.secondaryColors)) return false;
  if (!Array.isArray(v.pages) || v.pages.length === 0) return false;

  return v.pages.every(isValidSitePage);
}

// Gör ett sidnamn till en ren url-sökväg ("Våra tjänster" -> "/vara-tjanster")
// — samma princip som artiklarnas slugify() i lib/newsArticles.ts, men för
// hela sidor. Används när kunden skapar en ny sida via "Sidor" i
// redigeraren (app/sidor/page.tsx) och namnger den direkt, istället för att
// AI:n (eller koden) hittar på ett sökvägsnamn kunden aldrig sett.
export function slugifyPagePath(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/å/g, "a")
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `/${slug || "sida"}`;
}

// Hittar en sökväg som inte redan finns bland sajtens sidor — lägger på
// "-2", "-3" osv. vid en krock (t.ex. två sidor som båda heter "Kontakt").
export function uniquePagePath(pages: SitePageContent[], label: string, excludePath?: string, parentPath?: string): string {
  // En undersida får sin huvudsidas sökväg som prefix (se lib/pageTree.ts).
  const base = `${parentPath && parentPath !== "/" ? parentPath : ""}${slugifyPagePath(label)}`;
  const taken = new Set(pages.filter((p) => p.path !== excludePath).map((p) => p.path));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}
