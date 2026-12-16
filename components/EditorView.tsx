"use client";

import NewPin, { useNewPin } from "@/components/NewPin";
import { pendingNewTours, markNewToursSeen, type TourStep } from "@/lib/newTour";
import SectionColorModal from "@/components/editor/SectionColorModal";
import EditorTour, { tourDone, TourRepeatPrompt, shouldAutoStartTour, shouldAskAboutTour, registerVisit, markTourAsked, siteIsNewForTour } from "@/components/EditorTour";
import { CONVERTIBLE_TYPES } from "@/lib/convertSection";
import { checkTemplateFit } from "@/lib/templateSuggestions";
import { prepareImage, MAX_UPLOAD_IMAGE_BYTES } from "@/lib/imageUpload";
import PublishModal from "@/components/editor/PublishModal";
import MenuStyleThumb, { type MenuStyleId } from "@/components/MenuStyleThumb";
import { rich } from "@/lib/i18n/rich";
import { msg } from "@/lib/i18n/config";
import { useT, useLocale } from "@/components/I18nProvider";
import { BCP47 } from "@/lib/i18n/country";
import { LOCALE_NAMES } from "@/lib/i18n/config";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Millie from "@/components/Millie";
import SitePreview, { FieldEditContext } from "@/components/SitePreview";

// Förhandsvisningen är tung (hela sajten ritas). Den memoiseras så att den
// INTE ritas om för varje tecken man skriver i chatten eller varje tick i
// förloppsstapeln, bara när sajtens innehåll eller markeringen ändras.
const MemoSitePreview = memo(SitePreview);
import ContactSupportModal from "@/components/ContactSupportModal";
import Logo from "@/components/Logo";
import YIcon from "@/components/ui/YIcon";
import Rail, { type EditorPanel } from "@/components/editor/Rail";
import DesignPanel from "@/components/editor/DesignPanel";
import SettingsPanel from "@/components/editor/SettingsPanel";
import LanguageSection from "@/components/editor/LanguageSection";
import PanelFrame from "@/components/editor/PanelFrame";
import NewsPanel from "@/components/editor/NewsPanel";
import CampaignPanel from "@/components/editor/CampaignPanel";
import BookingClient from "@/app/bokningar/BookingClient";
import PagesManager from "@/components/PagesManager";
import ImproveManager from "@/components/ImproveManager";
import Flag from "@/components/editor/Flag";
import { applyTranslations, languageStatus, type SiteTranslations } from "@/lib/siteTranslateCore";
import { analyzeSeo } from "@/lib/seoAnalysis";
import MyImagesModal, { type MyImage } from "@/components/MyImagesModal";
import StockPhotoModal, { type StockPhoto } from "@/components/StockPhotoModal";
import ImageEditorModal from "@/components/ImageEditorModal";
import ImageFocusPanel from "@/components/ImageFocusPanel";
import WhatsNewModal, { WHATS_NEW_SEEN_KEY } from "@/components/WhatsNewModal";
import { WHATS_NEW } from "@/lib/whatsNew";
import MillieHelpModal, { MILLIE_HELP_SEEN_KEY } from "@/components/MillieHelpModal";
import { createClient } from "@/lib/supabase/client";
import { siteAddress } from "@/lib/siteAddress";
import { installDemoFetch } from "@/lib/demoClient";
import { ADDON_PRICES, currencyForLocale, formatMoney } from "@/lib/pricing";
import { hasUnpublishedChanges } from "@/lib/publicContent";
import { isValidSiteContent, GRID_LAYOUTS, GALLERY_LAYOUTS, TEAM_LAYOUTS, MENU_LAYOUTS, MAX_GALLERY_IMAGES, MAX_TEAM_MEMBERS, MAX_MENU_CATEGORIES, MAX_MENU_ITEMS, MAX_FIXTURES, FIXTURES_LAYOUTS, MENU_TAGS, type GalleryLayout, type GridLayout, type TeamLayout, type MenuLayout, type SiteContent } from "@/lib/contentModel";
import GridLayoutThumb from "@/components/GridLayoutThumb";
import SectionGalleryModal from "@/components/editor/SectionGalleryModal";
import { GridIcon, GRID_ICON_IDS, iconsForItems } from "@/lib/gridIcons";
import type { NewsArticle } from "@/lib/newsArticles";
import NewsPreviewModal from "@/components/NewsPreviewModal";
import VersionsModal from "@/components/editor/VersionsModal";
import { HEADER_SECTION_ID, getFieldText, getLinkValue, getNewTab, getStat, headerButtonValues, linkFieldFor, textFieldFor } from "@/lib/fieldPath";

type ChatMessage = {
  from: "user" | "bot";
  text: string;
  attachmentNames?: string[];
  // Satt på bot-svar när Claude flaggat "unsupported" (se
  // /api/sites/edit) — innehållsmodellen stöder helt enkelt inte
  // önskemålet (t.ex. bakgrundsfärg per enskild sida). requestText är
  // kundens ursprungliga önskemål, sparat för att kunna förifylla
  // "Skicka önskemål till oss"-rutan med rätt sammanhang.
  unsupported?: boolean;
  // Satt när månadens ändringar är slut eller snart slut: visar knappen "Köp fler".
  buyMore?: boolean;
  requestText?: string;
  // Förslag kunden kan klicka på för att fylla i meddelanderutan.
  chips?: string[];
  // Millies kontrollfråga: svarsalternativ som skickas direkt vid klick.
  // Visas bara på det SISTA meddelandet och sparas inte i historiken.
  options?: string[];
  // Knappar som utför en åtgärd direkt i redigeraren (utan Millie). Sparas inte i historiken.
  actions?: { label: string; run: () => void }[];
  // Förhandsbild per alternativ (menystilar), samma ordning som options.
  optionPreviews?: MenuStyleId[];
  // Visas men sparas inte i historiken (presentation, hälsning, tips).
  transient?: boolean;
};

// Bilagor i chatten: bilder skickas till Claude som en riktig bild (den kan
// t.ex. föreslå var den passar, eller — ber kunden om det uttryckligen —
// sättas som en sektions imageUrl, se attachmentNote i /api/sites/edit).
// Textdokument (.txt/.md läses direkt i webbläsaren, .pdf/.docx via
// /api/sites/attachments/extract eftersom de kräver serverkod) skickas som
// ren text — aldrig som rå fil till AI:n.
type Attachment = {
  kind: "image" | "document";
  url: string;
  name: string;
  mimeType: string;
  text?: string;
  // Bara för stockbilder (Unsplash) — fotografen, som sparas på sajten och
  // visas i sidfoten.
  credit?: { name: string; profileUrl: string };
};

// Något kunden klickat på i förhandsvisningen (se components/SitePreview.tsx,
// "Klicka för att välja") — hålls som en chip ovanför chattrutan tills
// nästa meddelande skickas, så Millie vet exakt vad ett otydligt "byt
// bilden"/"ändra texten här" syftar på (se selection i /api/sites/edit).
// "image" = en specifik bild, "field" = ETT textfält (rubrik, brödtext,
// ett citat …), "section" = hela sektionen (bakgrund eller när ingen av de
// två ovan träffades — t.ex. ett klick mellan två textrader).
type Selection =
  | { target: "image"; key: string; pagePath: string; sectionId: string; kind: "hero" | "gridItem" | "galleryItem"; itemIndex?: number; label: string }
  | { target: "field"; key: string; pagePath: string; sectionId: string; field: string; label: string }
  | { target: "section"; key: string; pagePath: string; sectionId: string; label: string };

const GRID_LAYOUT_LABELS: Record<GridLayout, string> = {
  cards: msg("Kort"),
  "alternating-rows": msg("Växlande rader"),
  list: msg("Lista"),
  numbered: msg("Numrerad"),
  bento: msg("Mosaik"),
  "icon-row": msg("Ikonrad"),
  "divided-columns": msg("Avdelade kolumner"),
  "intro-divided": msg("Intro och kolumner"),
  "icon-cards": msg("Ikonkort"),
  "icon-circles": msg("Ikoncirklar"),
  "icon-list": msg("Ikonlista"),
  "icon-top-rule": msg("Ikoner med linje"),
  "image-cta-cards": msg("Bildkort med knapp"),
};

const MENU_LAYOUT_LABELS: Record<MenuLayout, string> = {
  classic: msg("Klassisk"),
  elegant: msg("Elegant"),
  cards: msg("Kort"),
  tabs: msg("Flikar"),
};

const TEAM_LAYOUT_LABELS: Record<TeamLayout, string> = {
  cards: msg("Kort"),
  round: msg("Runda porträtt"),
  rows: msg("Lista"),
  overlay: msg("Foto med text över"),
};

const GALLERY_LAYOUT_LABELS: Record<GalleryLayout, string> = {
  grid: msg("Två kolumner"),
  tiles: msg("Tätt rutnät"),
  masonry: msg("Murverk"),
  mosaic: msg("Mosaik"),
  carousel: msg("Svepbar rad"),
};

const MAX_IMAGE_BYTES = MAX_UPLOAD_IMAGE_BYTES;
const MAX_DOC_BYTES = 10 * 1024 * 1024;
// Flera bilder på en gång är framförallt till för att fylla ett bildspel/
// galleri i ett svep — ingen anledning att tillåta hur många som helst i
// ett och samma meddelande.
const MAX_ATTACHMENTS = 10;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const PLAIN_TEXT_TYPES = ["text/plain", "text/markdown"];
const EXTRACTABLE_DOC_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

// Millie, maskoten som "sköter" redigeringen — texterna växlar medan ett
// svar väntas in så det känns som att hon faktiskt gör något, inte att
// sidan bara hänger (se intervallet i EditorPage nedan).
// "Välkommen tillbaka" — en slumpas varje gång man öppnar redigeraren igen.
const WELCOME_BACK = [
  msg("Välkommen tillbaka! Jag har hållit din sajt varm åt dig."),
  msg("Där är du ju! Jag har suttit här och polerat rubrikerna medan du var borta."),
  msg("Hej igen! Jag hann nästan sakna dig. Nästan."),
  msg("Tjena! Kaffet är kallt men sajten är redo. Vad ska vi fixa idag?"),
  msg("Välkommen åter! Jag har inte rört något. Jag lovar. (Okej, jag tittade lite.)"),
  msg("Där satt den! Fint att se dig igen, vad ska vi förbättra den här gången?"),
  msg("Hej och välkommen tillbaka! Jag har värmt upp tangentbordet."),
  msg("Åh, du kom tillbaka! Då kör vi. Berätta vad du vill ändra."),
  msg("Hallå där! Jag låg och drömde om perfekta marginaler. Vad kan jag göra för dig?"),
  msg("Välkommen tillbaka, chefen! Din sajt väntar, och det gör jag också."),
  msg("Nytt för dagen: noll buggar och en sajt som väntar på dig."),
  msg("Jag har räknat om alla pixlar. Det blev fortfarande rätt antal."),
  msg("Psst, rubriken på startsidan tror att den är viktigast. Låt oss inte säga emot."),
  msg("Du är tillbaka! Jag hade precis hunnit ordna bland kommatecknen."),
  msg("God dag! Idag känns som en bra dag för en lite större knapp. Bara en tanke."),
  msg("Dags att göra något fint? Jag har både tid och idéer."),
  msg("Jag har övat på färger sedan sist. Fråga mig om turkos."),
  msg("Hej! Sajten mår bra. Den ville bara att jag skulle hälsa."),
  msg("Välkommen! Jag hittade ett överflödigt mellanslag och tog det ur tjänst."),
  msg("Redo, klar, redigera! Vad ska vi göra med sajten idag?"),
  msg("Tjohej! Jag har varit duktig och inte ändrat något själv. Det var svårt."),
  msg("Kul att se dig! Säg bara vad du vill ha, så fixar jag det med stil."),
  msg("Här är jag, redo att flytta rutor, byta rubriker och prata marginaler."),
  msg("Jag tänkte just på dig. Eller, jag tänkte på din sajt. Det är nästan samma sak."),
  msg("Ny dag, nya möjligheter, samma underbara sajt. Vart ska vi ta den?"),
  msg("Om du behöver mig sitter jag här och är nöjd med ett hörn av sajten. Det är ett bra hörn."),
];

const THINKING_PHRASES = [
  msg("Millie tänker…"),
  msg("Millie hjälper dig nu"),
  msg("Millie gör sin magi"),
  msg("Millie uppdaterar sidan"),
  msg("Millie finslipar detaljerna"),
  msg("Millie sorterar pixlarna"),
  msg("Millie debuggar designen"),
  msg("Millie rätar ut raderna"),
  msg("Millie hittar rätt ord"),
  msg("Millie pysslar lite"),
  msg("Millie optimerar layouten"),
  msg("Millie läser ritningen"),
  msg("Millie mixar färgerna"),
  msg("Millie flyttar på saker"),
  msg("Millie polerar rubrikerna"),
  msg("Millie kompilerar idéerna"),
  msg("Millie dubbelkollar"),
  msg("Millie fixar till det"),
  msg("Millie renderar sidan"),
  msg("Millie snurrar ett varv"),
  msg("Millie trollar med koden"),
  msg("Millie tänker extra noga"),
  msg("Millie synkar med molnet"),
  msg("Millie knådar texten"),
  msg("Millie parsar texten"),
  msg("Millie kör en build"),
  msg("Millie cachar bilderna"),
  msg("Millie komprimerar pixlar"),
  msg("Millie refaktorerar"),
  msg("Millie indexerar sidan"),
  msg("Millie laddar om hjärnan"),
  msg("Millie uppdaterar databasen"),
  msg("Millie validerar sidan"),
  msg("Millie deployar glädje"),
  msg("Millie gör det åt dig"),
  msg("Millie tar hand om det"),
  msg("Millie ger det kärlek"),
  msg("Millie gör det fint"),
  msg("Millie håller tummarna"),
  msg("Millie tänker på dig"),
  msg("Millie satsar helhjärtat"),
  msg("Millie älskar det här"),
  msg("Millie ordnar det snart"),
  msg("Millie fixar det här"),
];

// Slumpad ordning varje gång Millie börjar jobba, så det inte blir samma
// fraser i samma följd. Håll fraserna korta (max ca 25 tecken) — de får
// plats på en rad i den fasta chattbubblan.
function shuffledPhraseOrder(): number[] {
  const order = THINKING_PHRASES.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

type SiteMeta = {
  id: string;
  name: string;
  domain: string | null;
  slug?: string | null;
  custom_domain?: string | null;
  custom_domain_status?: string | null;
  status: "draft" | "live" | "pausad";
  privacy_policy_mode: "uploaded" | "generated" | null;
  privacy_policy_file_url: string | null;
  privacy_policy_text: string | null;
  created_at?: string | null;
  language?: string | null;
  currency?: string | null;
  translations?: SiteTranslations | null;
  // Utkast och publicera: i läget "draft" ser besökarna live_content tills kunden publicerar.
  publish_mode?: "direct" | "draft" | null;
  live_content?: unknown;
};

// Chattredigeraren — till skillnad från /webbplats (som bara VISAR sajten,
// i en iframe) renderar den här kundens RIKTIGA SitePreview direkt i
// sidan (ingen iframe), så ett AI-svar kan uppdatera "content"-state och
// förhandsvisningen uppdateras ögonblickligen utan omladdning. Sidbyte i
// menyn sker via onNavigate (se SitePreview/Header) istället för riktiga
// länkar, av samma skäl — annars tappas hela chatt-historiken vid varje
// klick.
// Delas av /redigera (inloggad kund) och /demo (öppen demo med en påhittad
// sajt, där inget sparas — se lib/demoClient.ts).
export default function EditorView({ demo = false }: { demo?: boolean }) {
  useState(() => {
    if (demo) installDemoFetch();
    return null;
  });
  const t = useT();
  const demoNoUpload = () => new Error(t("Uppladdning av egna bilder är avstängd i demon. Be Millie om en bild från bildbanken, eller skapa din egen sajt."));
  const locale = useLocale();
  const [site, setSite] = useState<SiteMeta | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourAskOpen, setTourAskOpen] = useState(false);
  // "Nytt-rundan": bara de nya stegen, en gång för återvändande kunder.
  const [newTour, setNewTour] = useState<{ ids: string[]; steps: TourStep[] } | null>(null);
  const newTourBlockedRef = useRef(false);
  const tourChecked = useRef(false);
  const [dockMenu, setDockMenu] = useState<null | "edit" | "tips">(null);
  const campaignsPin = useNewPin("campaigns-2026-11", (site as { created_at?: string | null } | null)?.created_at);
  const publishPin = useNewPin("draft-publish-2026-12", (site as { created_at?: string | null } | null)?.created_at);
  const editPin = useNewPin("field-tools-2026-12", (site as { created_at?: string | null } | null)?.created_at);
  const [content, setContent] = useState<SiteContent | null>(null);
  // Nytt-rundan (lib/newTour.ts). Nya kunder får den först vid ett senare besök,
  // när guiden redan är avklarad eller överhoppad.
  const startNewTourSoon = useCallback((created: string | null | undefined, visits: number) => {
    const pending = pendingNewTours(created, tourDone() && visits >= 2);
    if (!pending.length) return;
    setTimeout(() => {
      if (newTourBlockedRef.current) return;
      setNewTour({ ids: pending.map((p) => p.id), steps: pending.flatMap((p) => p.steps) });
    }, 2200);
  }, []);
  // Guiden startar av sig själv första gången en ny kund kommer in (och i demon).
  useEffect(() => {
    if (tourChecked.current || !content || (!site && !demo)) return;
    tourChecked.current = true;
    const created = (site as { created_at?: string | null } | null)?.created_at;
    const visits = registerVisit();
    if (shouldAutoStartTour(created, demo)) {
      // Nya kunder får bara grundguiden första gången.
      setTimeout(() => setTourOpen(true), 900);
    } else if (shouldAskAboutTour(created, demo, visits)) {
      setTimeout(() => setTourAskOpen(true), 900);
    } else if (!demo) {
      startNewTourSoon(created, visits);
    }
  }, [content, site, demo]);
  const [activePath, setActivePath] = useState("/");
  const [loadError, setLoadError] = useState("");
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [previewNewsId, setPreviewNewsId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      from: "bot",
      transient: true,
      text: t("Hej, jag heter Millie! Enklast är att säga vilken sida du menar och sedan tydligt vad du vill ändra eller lägga till — t.ex. \"På startsidan, byt rubriken till …\" eller \"Lägg till en ruta efter Om oss med texten … och en knapp som länkar till kontaktsidan\". Du kan också klicka direkt på en bild, ett textstycke eller en hel sektion på sajten för att markera precis vad du menar, innan du skriver. Jag uppdaterar sajten åt dig direkt."),
    },
  ]);
  // De senaste versionerna av sajten före Millies ändringar, för "Ångra".
  const [undoStack, setUndoStack] = useState<SiteContent[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const draftInputRef = useRef<HTMLTextAreaElement>(null);

  // Diktering: mikrofonknappen låter kunden prata in meddelandet på svenska.
  // Webbläsarens egen taligenkänning (Web Speech API) — gratis, men saknas i
  // t.ex. Firefox; då visas ingen knapp. Texten fylls i rutan så kunden kan
  // läsa igenom och ändra innan hen skickar.
  const [micSupported, setMicSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  useEffect(() => {
    const w = window as any;
    setMicSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => recognitionRef.current?.abort?.();
  }, []);
  const stopListening = () => {
    recognitionRef.current?.stop?.();
  };
  const toggleListening = () => {
    if (listening) return stopListening();
    const w = window as any;
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) return;
    setMicError(null);
    const rec = new Rec();
    rec.lang = BCP47[locale] ?? "sv-SE";
    rec.continuous = true;
    rec.interimResults = true;
    // Det som redan står i rutan behålls; det som sägs läggs till efter.
    const base = draft && !/\s$/.test(draft) ? draft + " " : draft;
    let finalText = "";
    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      setDraft((base + finalText + interim).replace(/\s+/g, " ").trimStart());
    };
    rec.onerror = (e: any) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setMicError(t("Webbläsaren fick inte använda mikrofonen. Tillåt den i adressfältet och försök igen."));
      } else if (e.error === "no-speech") {
        setMicError(t("Jag hörde inget. Försök igen och prata nära mikrofonen."));
      } else if (e.error !== "aborted") {
        setMicError(t("Mikrofonen fungerade inte just nu. Du kan skriva istället."));
      }
    };
    rec.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      draftInputRef.current?.focus();
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  // Låter chattrutan växa med texten (upp till max-h i klassen på
  // textarean) istället för att gömma det mesta av ett längre meddelande
  // bakom en enda rad.
  useEffect(() => {
    const el = draftInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  // Växlar vilken av THINKING_PHRASES som visas medan Millie jobbar, så det
  // inte känns som samma stillastående text hela vägen — se Millie röra sig
  // i components/Millie.tsx (animate-millie-bounce/-hair, "active"-läget).
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [phraseOrder, setPhraseOrder] = useState<number[]>(() => THINKING_PHRASES.map((_, i) => i));
  const thinkingPhrase = t(THINKING_PHRASES[phraseOrder[phraseIndex % phraseOrder.length]]);
  useEffect(() => {
    if (!sending) {
      setPhraseIndex(0);
      return;
    }
    setPhraseOrder(shuffledPhraseOrder());
    const id = setInterval(() => setPhraseIndex((i) => (i + 1) % THINKING_PHRASES.length), 1600);
    return () => clearInterval(id);
  }, [sending]);

  // Förloppsindikator medan Millie jobbar. Det finns ingen riktig
  // procentsiffra att få från AI:n, så stapeln är en uppskattning: den
  // rör sig snabbt i början och saktar in mot ~93 % (en vanlig ändring
  // tar ungefär en kvart sekunder), och fylls till 100 % när svaret kommer.
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!sending) return;
    setProgress(0.03);
    const start = Date.now();
    const id = setInterval(() => {
      const t = (Date.now() - start) / 1000;
      setProgress(Math.min(0.93, 0.03 + 0.9 * (1 - Math.exp(-t / 7))));
    }, 200);
    return () => clearInterval(id);
  }, [sending]);

  const [selection, setSelection] = useState<Selection | null>(null);

  // Stabila callbacks till den memoiserade förhandsvisningen.
  const onPreviewNavigate = useCallback((path: string) => {
    // Byter kunden sida medan något är markerat, ta bort markeringen — den
    // syftade på innehåll på den gamla sidan.
    setSelection(null);
    setActivePath(path);
  }, []);
  const onPreviewSelectImage = useCallback((sel: any) => setSelection((prev) => (prev?.key === sel.key ? null : { target: "image", ...sel })), []);
  const onPreviewSelectSection = useCallback((sel: any) => setSelection((prev) => (prev?.key === sel.key ? null : { target: "section", ...sel })), []);
  const onPreviewSelectField = useCallback((sel: any) => {
    if (sel.field === "toggleOpenState") {
      cycleToggleOpenRef.current?.(sel.pagePath, sel.sectionId);
      return;
    }
    setSelection((prev) => (prev?.key === sel.key ? null : { target: "field", ...sel }));
  }, []);
  const cycleToggleOpenRef = useRef<((pagePath: string, sectionId: string) => void) | null>(null);

  // Flera bilagor samtidigt (t.ex. en hel hög bilder till ett nytt
  // bildgalleri) — se handleFiles nedan.
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [stockOpen, setStockOpen] = useState(false);
  const [myImagesOpen, setMyImagesOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // Nytt-rundan väntar hellre till nästa besök än den krockar med guiden eller Tips-rutan.
  newTourBlockedRef.current = helpOpen || tourOpen || tourAskOpen;
  const [newsOpen, setNewsOpen] = useState(false);
  // Prick på "Nytt"-knappen tills kunden öppnat rutan efter senaste nyheten.
  const [hasUnseenNews, setHasUnseenNews] = useState(false);
  useEffect(() => {
    try {
      setHasUnseenNews(localStorage.getItem(WHATS_NEW_SEEN_KEY) !== WHATS_NEW[0]?.id);
    } catch {
      setHasUnseenNews(false);
    }
  }, []);
  const openNews = () => {
    setNewsOpen(true);
    setHasUnseenNews(false);
    try {
      localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW[0]?.id || "");
    } catch {
      // localStorage kan vara blockerat — pricken visas då igen nästa gång.
    }
  };
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // "Skicka önskemål till oss"-rutan som dyker upp när Millie stöter på
  // ett önskemål innehållsmodellen inte stöder (se unsupported ovan).
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportDraft, setSupportDraft] = useState({ message: "", context: "", wish: false });

  // Under md-brytpunkten får förhandsvisningen och chatten inte plats sida
  // vid sida (chattpanelen är 400px fast bredd) — mobilView styr vilken av
  // de två som visas, växlat med flikarna strax under headern. Båda
  // panelerna ligger kvar i DOM:en hela tiden (bara dolda med CSS), så
  // chatthistorik/scrollposition osv. inte tappas när man växlar.
  const [mobileView, setMobileView] = useState<"preview" | "chat">("preview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Nya redigeraren: Dator/Mobil-läge, sidopanel (Design/Inställningar) och
  // om Millies konversation är utfälld över sajten.
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  // Zoom på själva sajtförhandsvisningen (inte på rutan där man skriver).
  // Mindre än 100 % ger sidan mer plats, som att zooma ut i webbläsaren.
  const ZOOM_STEPS = [1, 0.9, 0.8, 0.7, 0.6];
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem("ycs_editor_zoom"));
      if (ZOOM_STEPS.includes(saved)) setZoom(saved);
      else if (window.innerWidth < 1280) setZoom(0.8);
    } catch {
      // Ignorera: standardzoom gäller.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Sidan behåller sina proportioner när man zoomar ut: layoutbredden är
  // alltid behållarens bredd och hela sidan krymper, centrerad.
  const zoomHostRef = useRef<HTMLDivElement | null>(null);
  const [zoomHostW, setZoomHostW] = useState(0);
  useEffect(() => {
    const el = zoomHostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setZoomHostW(el.clientWidth));
    ro.observe(el);
    setZoomHostW(el.clientWidth);
    return () => ro.disconnect();
  });
  const changeZoom = (dir: 1 | -1) => {
    const i = ZOOM_STEPS.indexOf(zoom);
    const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))];
    setZoom(next);
    try { localStorage.setItem("ycs_editor_zoom", String(next)); } catch {}
  };
  // Vilket språk förhandsvisningen visar. null = huvudspråket (redigerbart);
  // ett annat språk visas som skrivskyddad översättning.
  const [viewLang, setViewLangRaw] = useState<string | null>(null);
  const setViewLang = useCallback((l: string | null) => { setSelection(null); setViewLangRaw(l); }, []);
  const [panel, setPanelState] = useState<EditorPanel>(null);
  // Inställningarna rapporterar osparade ändringar hit, så att byte av panel kan varna.
  const settingsDirtyRef = useRef(false);
  const setPanel = (next: EditorPanel) => {
    if (settingsDirtyRef.current && next !== "settings") {
      if (!window.confirm(t("Du har osparade ändringar i Inställningar. Vill du lämna utan att spara?"))) return;
      settingsDirtyRef.current = false;
    }
    setPanelState(next);
  };
  // Månadens ändringar (30 ingår, 50 första 30 dagarna) och köp av fler.
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [addonOpen, setAddonOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [draftBusy, setDraftBusy] = useState<"" | "publish" | "discard">("");
  const [draftError, setDraftError] = useState("");
  // Finns det ändringar i arbetskopian som inte är publicerade än? (bara i utkastläge)
  const unpublished = useMemo(
    () => !!site && !!content && !demo && hasUnpublishedChanges(content, site),
    [site, content, demo],
  );
  const draftAction = async (action: "publish" | "discard"): Promise<boolean> => {
    if (!site) return false;
    if (action === "discard" && !window.confirm(t("Kasta alla opublicerade ändringar? Sajten går tillbaka till den publicerade versionen."))) return false;
    let ok = false;
    setDraftBusy(action);
    setDraftError("");
    try {
      const res = await fetch("/api/sites/publish-changes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site.id, action }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setDraftError(d.error || t("Något gick fel.")); }
      else if (action === "publish") { setSite((prev) => (prev ? { ...prev, live_content: d.live_content } : prev)); ok = true; }
      else if (isValidSiteContent(d.content)) { setContent(d.content); ok = true; }
    } catch {
      setDraftError(t("Något gick fel."));
    }
    setDraftBusy("");
    return ok;
  };
  const [addonLimitHit, setAddonLimitHit] = useState(false);
  const [addonBusy, setAddonBusy] = useState(false);
  const [addonDone, setAddonDone] = useState(false);
  const [addonError, setAddonError] = useState("");
  const [addonAuto, setAddonAuto] = useState(false);
  const lowWarnedRef = useRef(false);
  useEffect(() => {
    if (demo) return;
    lowWarnedRef.current = false;
    fetch(`/api/sites/change-usage${site?.id ? `?siteId=${encodeURIComponent(site.id)}` : ""}`)
      .then((r) => r.json())
      .then((d) => { setUsage(d && d.enabled ? { used: d.used, limit: d.limit } : null); })
      .catch(() => {});
  }, [demo, site?.id]);
  const orderAddon = async () => {
    setAddonBusy(true);
    setAddonError("");
    try {
      const res = await fetch("/api/sites/order-addon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "changes50", siteId: site?.id }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("Det gick inte att skicka beställningen just nu. Försök igen om en stund."));
      setAddonAuto(!!d.auto);
      setAddonDone(true);
    } catch (e: any) {
      setAddonError(e.message);
    } finally {
      setAddonBusy(false);
    }
  };
  const [millieOpen, setMillieOpen] = useState(false);
  const [barExpanded, setBarExpanded] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const restoredAtRef = useRef(0);
  // Antal meddelanden direkt efter att historiken lästs in (-1 = ingen historik).
  // Allt efter det är från den här sessionen och får visas som "senaste svar".
  const restoredLenRef = useRef(-1);
  // Kvick kommentar från Millie som visas i dockan efter en omladdning, tills
  // det kommer ett riktigt svar.
  const [dockQuip, setDockQuip] = useState<string | null>(null);

  useEffect(() => {
    // Vilken sajt som ska öppnas — skickas med som ?site=<id> från
    // kundzonen (app/dashboard/DashboardClient.tsx) så att varje sajt-kort
    // faktiskt öppnar SIN egen sajt på ett konto med flera. Läses rått ur
    // URL:en av samma skäl som "sida" nedan (slipper ett Suspense-krav).
    let requestedSiteId = "";
    try {
      requestedSiteId = new URLSearchParams(window.location.search).get("site") || "";
    } catch {
      // Ignorera — faller tillbaka på "senaste sajten" som innan.
    }

    fetch(`/api/sites/mine${requestedSiteId ? `?id=${encodeURIComponent(requestedSiteId)}` : ""}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.site) {
          setLoadError(t("Hittade ingen genererad sajt ännu."));
          return;
        }
        setSite(data.site);
        if (isValidSiteContent(data.site.content)) {
          setContent(data.site.content);
          // Satt av "Sidor"-panelen (app/sidor/page.tsx) när kunden precis
          // skapat en ny sida där och klickar sig hit direkt — hoppar
          // förhandsvisningen direkt till den nya (tomma) sidan istället
          // för startsidan, så den är redo för Millie utan ett extra klick
          // i menyn. Läses rått ur URL:en (inte next/navigations
          // useSearchParams) för att slippa ett Suspense-krav på en annars
          // helt statisk sida.
          // Satt av "Förbättra"-sidan (app/forbattra): fyller i meddelanderutan
          // så kunden bara behöver trycka skicka.
          try {
            const ask = new URLSearchParams(window.location.search).get("fraga");
            if (ask) setDraft(ask.slice(0, 400));
          } catch {
            // Ignorera.
          }
          try {
            const requested = new URLSearchParams(window.location.search).get("sida");
            if (requested && data.site.content.pages.some((p: { path: string }) => p.path === requested)) {
              setActivePath(requested);
            }
          } catch {
            // Ignorera — startsidan visas som vanligt.
          }
        } else {
          setLoadError(t("Sajtens innehåll kunde inte läsas."));
        }
      })
      .catch(() => setLoadError(t("Kunde inte hämta sajten.")));

    // Så "newsList"-sektionen kan visa kundens egna artiklar i
    // förhandsvisningen här också — se app/nyheter/page.tsx där de
    // skrivs och publiceras.
    fetch(`/api/news${requestedSiteId ? `?siteId=${encodeURIComponent(requestedSiteId)}` : ""}`)
      .then((r) => r.json())
      .then((data) => setNewsArticles(data.articles || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, millieOpen]);

  // Fäll ut konversationen när Millie svarat (men inte när gammal historik
  // läses in vid start).
  const prevMsgCount = useRef(0);
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (messages.length > prevMsgCount.current && last && !last.transient && restoredAtRef.current > 0 && Date.now() - restoredAtRef.current > 1500 && ((last.options && last.options.length > 0) || last.unsupported)) {
      // Chatten vecklas bara ut av sig själv när Millie ställer en fråga med
      // svarsval eller inte kan göra det som önskades. Annars räcker raden
      // med senaste svaret, Ångra och Historik ovanför skrivfältet.
      setMillieOpen(true);
    }
    prevMsgCount.current = messages.length;
  }, [messages]);

  // Laddar upp EN fil och returnerar dess Attachment — kastar med ett
  // svenskt felmeddelande om något går fel. handleFiles nedan kör den här
  // för varje vald fil i tur och ordning.
  const uploadOneFile = async (file: File): Promise<Attachment> => {
    const isImage = IMAGE_TYPES.includes(file.type);
    const isPlainText = PLAIN_TEXT_TYPES.includes(file.type) || /\.(txt|md)$/i.test(file.name);
    const isExtractableDoc = EXTRACTABLE_DOC_TYPES.includes(file.type);

    if (!isImage && !isPlainText && !isExtractableDoc) {
      throw new Error(t("{name}: filtypen stöds inte — använd en bild (PNG/JPG/WEBP/GIF), PDF, Word (.docx) eller en textfil.", { name: file.name }));
    }
    const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_DOC_BYTES;
    if (file.size > maxBytes) {
      throw new Error(t("{name}: filen är större än {v2} MB.", { name: file.name, v2: Math.round(maxBytes / (1024 * 1024)) }));
    }

    if (demo) throw demoNoUpload();
    if (isImage) file = await prepareImage(file);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error(t("Du är inte inloggad längre — ladda om sidan."));

    const ext = file.name.split(".").pop() || "bin";
    const path = `${user.id}/chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("uploads")
      .upload(path, file, { contentType: file.type || undefined });
    if (uploadError) throw new Error(t("Gick inte att ladda upp {name}: {message}", { name: file.name, message: uploadError.message }));
    const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path);

    if (isImage) {
      return { kind: "image", url: pub.publicUrl, name: file.name, mimeType: file.type };
    }

    if (isPlainText) {
      const text = await file.text();
      return { kind: "document", url: pub.publicUrl, name: file.name, mimeType: file.type || "text/plain", text };
    }

    // PDF/Word kräver serverkod för att läsa ut texten.
    const res = await fetch("/api/sites/attachments/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileUrl: pub.publicUrl, mimeType: file.type }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || t("Kunde inte läsa {name}.", { name: file.name }));
    return { kind: "document", url: pub.publicUrl, name: file.name, mimeType: file.type, text: data.text };
  };

  // Tar emot EN ELLER FLERA valda filer på en gång (t.ex. en hög bilder till
  // ett nytt bildgalleri) — laddar upp dem i tur och ordning och lägger till
  // dem i samma bilage-lista. En fil som misslyckas stoppar inte de andra;
  // felet visas, men det som faktiskt gick bra läggs ändå till.
  // Bilder kan redigeras efter uppladdning via knappen "Redigera" bredvid
  // filnamnet (se editAtt nedan) — ingen ruta öppnas av sig själv.
  const [editAtt, setEditAtt] = useState<number | null>(null);
  const [savingAtt, setSavingAtt] = useState(false);
  const saveEditedAttachment = async (blob: Blob) => {
    const i = editAtt;
    if (i === null || !attachments[i]) return;
    setSavingAtt(true);
    try {
      if (demo) throw demoNoUpload();
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error(t("Du är inte inloggad längre — ladda om sidan."));
      const png = blob.type === "image/png";
      const path = `${user.id}/chat-edit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${png ? "png" : "jpg"}`;
      const { error: upErr } = await supabase.storage.from("uploads").upload(path, blob, { contentType: png ? "image/png" : "image/jpeg" });
      if (upErr) throw new Error(t("Gick inte att ladda upp bilden: {message}", { message: upErr.message }));
      const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path);
      setAttachments((prev) =>
        prev.map((a, j) =>
          j === i
            ? { ...a, url: pub.publicUrl, mimeType: png ? "image/png" : "image/jpeg", name: a.name.replace(/\.[^.]+$/, "") + (png ? ".png" : ".jpg") }
            : a
        )
      );
      setEditAtt(null);
    } catch (e: any) {
      setAttachError(e.message || t("Det gick inte att spara bilden."));
      setEditAtt(null);
    } finally {
      setSavingAtt(false);
    }
  };
  const handleFiles = async (files: File[]) => {
    setAttachError("");
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      setAttachError(`Max ${MAX_ATTACHMENTS} bilagor i samma meddelande.`);
      return;
    }
    const toUpload = files.slice(0, room);
    if (files.length > toUpload.length) {
      setAttachError(t("Max {MAX_ATTACHMENTS} bilagor i samma meddelande — tog med de första {length}.", { MAX_ATTACHMENTS, length: toUpload.length }));
    }

    setAttaching(true);
    const uploaded: Attachment[] = [];
    const errors: string[] = [];
    for (const file of toUpload) {
      try {
        uploaded.push(await uploadOneFile(file));
      } catch (e: any) {
        errors.push(e.message);
      }
    }
    if (uploaded.length > 0) setAttachments((prev) => [...prev, ...uploaded]);
    if (errors.length > 0) setAttachError(errors.join(" "));
    setAttaching(false);
  };

  // Tidigare uppladdade bilder: bifogas som vanliga egna bilder (samma regler
  // som en ny uppladdning — de ligger redan i kundens egen mapp).
  const pickMyImages = (imgs: MyImage[]) => {
    const room = MAX_ATTACHMENTS - attachments.length;
    setAttachError(imgs.length > room ? `Max ${MAX_ATTACHMENTS} bilagor i samma meddelande.` : "");
    setAttachments((prev) => [
      ...prev,
      ...imgs
        .filter((im) => !prev.some((a) => a.url === im.url))
        .slice(0, Math.max(0, room))
        .map((im): Attachment => ({ kind: "image", url: im.url, name: im.name.slice(0, 100), mimeType: /\.png$/i.test(im.name) ? "image/png" : /\.webp$/i.test(im.name) ? "image/webp" : /\.gif$/i.test(im.name) ? "image/gif" : "image/jpeg" })),
    ]);
    draftInputRef.current?.focus();
  };

  const pickStockPhoto = (photo: StockPhoto) => {
    if (attachments.length >= MAX_ATTACHMENTS) {
      setAttachError(`Max ${MAX_ATTACHMENTS} bilagor i samma meddelande.`);
      return;
    }
    setAttachError("");
    setAttachments((prev) => [
      ...prev,
      {
        kind: "image",
        url: photo.url,
        name: `Stockbild: ${photo.alt || "foto"} (${photo.photographer})`.slice(0, 100),
        mimeType: "image/jpeg",
        credit: { name: photo.photographer, profileUrl: photo.profileUrl },
      },
    ]);
    draftInputRef.current?.focus();
  };

  // Chattens historia sparas i webbläsaren per sajt (de senaste 20
  // ändringarna, alltså 40 meddelanden) så den finns kvar när man laddar om.
  // Den inledande presentationen, hälsningen och tipsen är "transient" och
  // sparas inte. Finns historik visas en "välkommen tillbaka"-hälsning
  // (en av tio, aldrig samma två gånger i rad) i stället för presentationen.
  const chatKey = site?.id ? `yourcosite-chat-${site.id}` : null;
  const chatRestored = useRef(false);
  // Förra besökets sista "sedd"-tid, läst innan den här sidan hunnit skriva över den.
  const prevSeenRef = useRef(0);
  useEffect(() => {
    if (!chatKey || !content || chatRestored.current || !site?.id) return;
    let cancelled = false;
    (async () => {
      let stored: ChatMessage[] = [];
      const valid = (list: any): ChatMessage[] =>
        Array.isArray(list)
          ? list.filter((m: any) => m && (m.from === "user" || m.from === "bot") && typeof m.text === "string")
          : [];
      // 1) Servern (följer med mellan dator och mobil)
      try {
        const res = await fetch(`/api/sites/chat?siteId=${encodeURIComponent(site.id)}`);
        if (res.ok) {
          const data = await res.json();
          stored = valid(data.messages);
        }
      } catch {
        // Ingen kontakt — prova webbläsarens egen kopia.
      }
      let lastGreeting = -1;
      let hintSeen = false;
      // Var kunden här alldeles nyss (t.ex. tillbaka från Nyheter-fliken)?
      // Då visas bara historiken, utan ny hälsning.
      let justBack = false;
      const last = prevSeenRef.current;
      justBack = last > 0 && Date.now() - last < 30 * 60 * 1000;
      try {
        // 2) Webbläsarens kopia, om servern inte hade något (eller saknar kolumnen)
        if (stored.length === 0) {
          const raw = JSON.parse(localStorage.getItem(chatKey) || "null");
          stored = valid(raw?.messages);
        }
        lastGreeting = Number(localStorage.getItem(`${chatKey}-greeting`) ?? -1);
        hintSeen = localStorage.getItem(`${chatKey}-hint`) === "1";
      } catch {
        // Blockerad lagring — då börjar chatten om som vanligt.
      }
      if (cancelled) return;
      chatRestored.current = true;
      restoredAtRef.current = Date.now();
      const next: ChatMessage[] = [];
      if (stored.length > 0) {
        next.push(...stored);
        let g = Math.floor(Math.random() * WELCOME_BACK.length);
        if (g === lastGreeting) g = (g + 1) % WELCOME_BACK.length;
        try {
          localStorage.setItem(`${chatKey}-greeting`, String(g));
        } catch {}
        setDockQuip(t(WELCOME_BACK[g]));
        if (!justBack) {
          next.push({ from: "bot", text: t(WELCOME_BACK[g]), transient: true });
        }
      }
      // Förstasidan har exempelinnehåll (citat, nyckeltal, frågor) — Millie
      // nämner det en enda gång per sajt.
      if (content.exampleContent && !hintSeen) {
        try {
          localStorage.setItem(`${chatKey}-hint`, "1");
        } catch {}
        next.push({
          from: "bot",
          transient: true,
          text: t("Obs: förstasidan har exempeltexter som jag lagt dit för att visa vad som går att ha — kundcitat, nyckeltal och vanliga frågor. De är påhittade, så byt ut dem mot era egna eller ta bort dem innan ni publicerar."),
          chips: [
            t("Byt ut exempelcitaten mot mina egna"),
            t("Ta bort alla exempelcitat"),
            t("Ta bort nyckeltalen"),
            t("Ta bort vanliga frågor"),
          ],
        });
      }
      if (next.length > 0) {
        // Finns historik ersätter den presentationen; annars behålls
        // presentationen och ett eventuellt tips läggs efter.
        restoredLenRef.current = stored.length > 0 ? next.length : -1;
        setMessages((m) => (stored.length > 0 ? next : [...m, ...next]));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatKey, !!content]);

  // Håller koll på när kunden senast var i redigeraren (se justBack ovan).
  useEffect(() => {
    if (!chatKey) return;
    try {
      prevSeenRef.current = Number(localStorage.getItem(`${chatKey}-lastseen`) ?? 0);
    } catch {}
    const mark = () => {
      try {
        localStorage.setItem(`${chatKey}-lastseen`, String(Date.now()));
      } catch {}
    };
    mark();
    const t = setInterval(mark, 20000);
    window.addEventListener("pagehide", mark);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", mark);
      mark();
    };
  }, [chatKey]);

  useEffect(() => {
    if (!chatKey || !chatRestored.current) return;
    const toSave = messages.filter((m) => !m.transient).slice(-40).map(({ options, optionPreviews, ...rest }) => rest);
    if (toSave.length === 0) return; // skriv aldrig över sparad historik med tomt
    try {
      localStorage.setItem(chatKey, JSON.stringify({ messages: toSave }));
    } catch {
      // Full eller blockerad lagring — webbläsarkopian sparas helt enkelt inte.
    }
    // Servern (dator och mobil delar historik) — dröjsmål så flera
    // meddelanden i rad blir ett enda anrop. Misslyckas det är
    // webbläsarkopian fortfarande kvar.
    const siteIdForSave = site?.id;
    const timer = setTimeout(() => {
      fetch("/api/sites/chat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: siteIdForSave, messages: toSave }),
      }).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [messages, chatKey]);

  // Hjälpen öppnas av sig själv de tre första gångerna redigeraren visas
  // (räknas i webbläsaren), därefter bara via "Tips"-knappen.
  useEffect(() => {
    if (!content || demo) return;
    // Nya kunder får guiden i stället; Tips-rutan finns kvar under Tips.
    if (siteIsNewForTour((site as { created_at?: string | null } | null)?.created_at)) return;
    try {
      const seen = parseInt(localStorage.getItem(MILLIE_HELP_SEEN_KEY) || "0", 10) || 0;
      if (seen < 3) {
        localStorage.setItem(MILLIE_HELP_SEEN_KEY, String(seen + 1));
        setHelpOpen(true);
      }
    } catch {
      // localStorage kan vara blockerat — då visas hjälpen bara via knappen.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!content]);

  const undo = async () => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous || undoing || sending) return;
    setUndoing(true);
    try {
      const res = await fetch("/api/sites/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site?.id, content: previous }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setContent(data.content);
      setUndoStack((st) => st.slice(0, -1));
      setMessages((m) => [...m, { from: "bot", text: t("Klart, jag har ångrat din senaste ändring.") }]);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Det gick inte att ångra: {message}", { message: e.message }) }]);
    } finally {
      setUndoing(false);
    }
  };

  // Bildredigeraren: öppnas för den markerade bilden. Resultatet laddas upp
  // till kundens egen mapp och byts in på exakt den bilden — utan AI.
  const [imageEditorOpen, setImageEditorOpen] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  // Utkast på fokuspunkt medan panelen är öppen: visas live i sektionen men sparas inte förrän man trycker Spara.
  const [focusDraft, setFocusDraft] = useState<{ sel: any; url: string; x: number; y: number; m: { x: number; y: number } | null } | null>(null);
  const [savingFocus, setSavingFocus] = useState(false);
  const selKeyForFocus = selection ? selection.key : null;
  useEffect(() => { setFocusDraft(null); }, [selKeyForFocus]);
  const selectedImageUrl = (() => {
    if (!content || selection?.target !== "image") return null;
    const section = content.pages.find((p) => p.path === selection.pagePath)?.sections.find((sec) => sec.id === selection.sectionId) as any;
    if (!section) return null;
    if (selection.kind === "hero") return (section.imageUrl as string | undefined) || null;
    return (section.items?.[selection.itemIndex ?? -1]?.imageUrl as string | undefined) || null;
  })();
  // Startar beskärningspanelen för en bild: huvudbilden i en sektion (kind hero)
  // eller en bild i en ruta/ett galleri.
  const startFocus = (sel: { pagePath: string; sectionId: string; kind: "hero" | "gridItem" | "galleryItem"; itemIndex?: number }) => {
    const sec: any = content?.pages.find((pg) => pg.path === sel.pagePath)?.sections.find((sc) => sc.id === sel.sectionId);
    if (!sec) return;
    const holder = sel.kind === "hero" ? sec : sec.items?.[sel.itemIndex ?? -1];
    const url = holder?.imageUrl as string | undefined;
    if (!url) return;
    const cur = sel.kind === "hero" ? sec.imageFocus : holder.focus;
    setFocusDraft({ sel, url, x: cur?.x ?? 50, y: cur?.y ?? 50, m: cur?.m ?? null });
  };
  // Sektionens huvudbild (hero, bakgrund, bild bredvid text), om den har en.
  const selectedSectionImage: string | null = (() => {
    if (!content || !selection || selection.target === "image") return null;
    const sec: any = content.pages.find((pg) => pg.path === selection.pagePath)?.sections.find((sc) => sc.id === selection.sectionId);
    return (sec?.imageUrl as string | undefined) || null;
  })();
  const saveFocus = async (pos: { x: number; y: number } | null, mobile: { x: number; y: number } | null = null) => {
    if (!focusDraft || !content) return;
    const sel = focusDraft.sel;
    setSavingFocus(true);
    try {
      const res = await fetch("/api/sites/image-focus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site?.id, selection: { pagePath: sel.pagePath, sectionId: sel.sectionId, kind: sel.kind, itemIndex: sel.itemIndex }, x: pos?.x ?? null, y: pos?.y ?? null, mx: mobile?.x ?? null, my: mobile?.y ?? null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setFocusDraft(null);
      setMessages((m) => [...m, { from: "bot", text: pos || mobile ? t("Klart! Bilden beskärs nu runt den punkt du valde, bara här. Du kan ångra med knappen om du ändrar dig.") : t("Klart! Bilden beskärs mot mitten igen.") }]);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Beskärningen kunde inte sparas: {message}", { message: e.message }) }]);
      setFocusDraft(null);
    } finally {
      setSavingFocus(false);
    }
  };
  const saveEditedImage = async (blob: Blob) => {
    if (selection?.target !== "image" || !content) return;
    const sel = selection;
    setSavingImage(true);
    try {
      if (demo) throw demoNoUpload();
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error(t("Du är inte inloggad längre — ladda om sidan."));
      const isPng = blob.type === "image/png";
      const path = `${user.id}/edit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${isPng ? "png" : "jpg"}`;
      const { error: uploadError } = await supabase.storage.from("uploads").upload(path, blob, { contentType: isPng ? "image/png" : "image/jpeg" });
      if (uploadError) throw new Error(t("Gick inte att ladda upp bilden: {message}", { message: uploadError.message }));
      const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path);
      const res = await fetch("/api/sites/replace-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: site?.id,
          imageUrl: pub.publicUrl,
          selection: { pagePath: sel.pagePath, sectionId: sel.sectionId, kind: sel.kind, itemIndex: sel.itemIndex },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setImageEditorOpen(false);
      setSelection(null);
      setMessages((m) => [...m, { from: "bot", text: t("Klart! Jag har sparat den redigerade bilden ({label}). Du kan ångra med knappen om du ändrar dig.", { label: sel.label }) }]);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Bilden kunde inte sparas: {message}", { message: e.message }) }]);
      setImageEditorOpen(false);
    } finally {
      setSavingImage(false);
    }
  };

  // Manuell textredigering: kunden skriver om den markerade texten själv,
  // utan Millie. Sparas via /api/sites/edit-text och går att ångra.
  const [textEditOpen, setTextEditOpen] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [savingText, setSavingText] = useState(false);
  const selectedFieldText = (() => {
    if (!content || selection?.target !== "field") return null;
    // Knappen i menyn: texten som visas på knappen nu.
    if (selection.sectionId === HEADER_SECTION_ID) return headerButtonValues(content as any).label;
    const section = content.pages.find((p) => p.path === selection.pagePath)?.sections.find((sec) => sec.id === selection.sectionId);
    if (!section) return null;
    const tf = textFieldFor(selection.field);
    return tf ? getFieldText(section, tf) : null;
  })();
  // Nyckeltal har två delar: siffran och texten under.
  const selectedStat = (() => {
    if (!content || selection?.target !== "field") return null;
    const section = content.pages.find((p) => p.path === selection.pagePath)?.sections.find((sec) => sec.id === selection.sectionId);
    return section ? getStat(section, selection.field) : null;
  })();
  const [statValueDraft, setStatValueDraft] = useState("");
  const [statLabelDraft, setStatLabelDraft] = useState("");
  const openTextEditor = () => {
    if (selectedStat) {
      setStatValueDraft(selectedStat.value);
      setStatLabelDraft(selectedStat.label);
      setTextEditOpen(true);
      return;
    }
    if (selectedFieldText === null) return;
    setTextDraft(selectedFieldText);
    setTextEditOpen(true);
  };
  const saveEditedText = async () => {
    if (selection?.target !== "field" || !content) return;
    const sel = selection;
    setSavingText(true);
    try {
      const res = await fetch("/api/sites/edit-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: site?.id,
          text: textDraft,
          ...(selectedStat ? { statValue: statValueDraft, statLabel: statLabelDraft } : {}),
          selection: { pagePath: sel.pagePath, sectionId: sel.sectionId, field: textFieldFor(sel.field) || sel.field },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setTextEditOpen(false);
      setSelection(null);
      setMessages((m) => [...m, { from: "bot", text: t("Klart! Din text är sparad. Du kan ångra med knappen om du ändrar dig.") }]);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Texten kunde inte sparas: {message}", { message: e.message }) }]);
      setTextEditOpen(false);
    } finally {
      setSavingText(false);
    }
  };


  // Visuella väljare: ikon för en ruta och layout för en rutnätssektion.
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [buttonStyleOpen, setButtonStyleOpen] = useState(false);
  const [sectionColorOpen, setSectionColorOpen] = useState(false);
  const [savingPick, setSavingPick] = useState(false);
  const [customBtnColor, setCustomBtnColor] = useState<string | null>(null);
  const pickedSection = (() => {
    if (!content || !selection) return null;
    return (content.pages.find((p) => p.path === selection.pagePath)?.sections.find((sec) => sec.id === selection.sectionId) as any) ?? null;
  })();
  const iconFieldMatch = selection?.target === "field" ? selection.field.match(/^items\.(\d+)\.icon$/) : null;
  const pickedIconIndex = iconFieldMatch ? Number(iconFieldMatch[1]) : null;
  const pickedIconId =
    pickedIconIndex !== null && pickedSection?.type === "grid" ? iconsForItems(pickedSection.items)[pickedIconIndex] ?? null : null;
  const canPickIcon = pickedIconIndex !== null && pickedSection?.type === "grid";
  const canPickLayout = !!selection && selection.target !== "image" && (pickedSection?.type === "grid" || pickedSection?.type === "gallery" || pickedSection?.type === "team" || pickedSection?.type === "menu" || pickedSection?.type === "fixtures");
  const layoutChoices: string[] = pickedSection?.type === "gallery" ? GALLERY_LAYOUTS : pickedSection?.type === "team" ? TEAM_LAYOUTS : pickedSection?.type === "menu" ? MENU_LAYOUTS : pickedSection?.type === "fixtures" ? FIXTURES_LAYOUTS : GRID_LAYOUTS;
  const layoutLabelOf = (l: string) =>
    pickedSection?.type === "menu"
      ? (MENU_LAYOUT_LABELS as Record<string, string>)[l] ?? l
      : pickedSection?.type === "team"
      ? (TEAM_LAYOUT_LABELS as Record<string, string>)[l] ?? l
      : pickedSection?.type === "fixtures"
      ? (l === "cards" ? t("Kort") : t("Lista"))
      : (GRID_LAYOUT_LABELS as Record<string, string>)[l] ?? (GALLERY_LAYOUT_LABELS as Record<string, string>)[l] ?? l;
  const buttonItemMatch = selection?.target === "field" ? selection.field.match(/^items\.(\d+)\.link$/) : null;
  const buttonItemIndex = buttonItemMatch ? Number(buttonItemMatch[1]) : null;
  const isHeaderBtn = selection?.target === "field" && selection.sectionId === "__header__";
  const canPickButtonStyle = isHeaderBtn || (selection?.target === "field" && !!pickedSection && /(^|\.)(ctaLabel|ctaLink|link)$/.test(selection.field));
  const pickedBtn: any = isHeaderBtn ? content?.theme.headerCta : buttonItemIndex !== null ? pickedSection?.items?.[buttonItemIndex] : pickedSection;
  const pickedBtnStyle: string | null = (isHeaderBtn ? pickedBtn?.style : pickedBtn?.ctaStyle) ?? null;
  const pickedBtnColor: string | null = (isHeaderBtn ? pickedBtn?.color : pickedBtn?.ctaColor) ?? null;
  const btnColorChoices: string[] = Array.from(new Set([
    content?.theme.accentColor, ...((content?.theme.secondaryColors as string[] | undefined) ?? []), "#FFFFFF", "#17171A", "#C0392B", "#2E7D5B", "#2F6FDE", "#E0A526",
  ].filter((c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c)).map((c) => c.toUpperCase())));
  const BUTTON_STYLE_CHOICES: { id: string | null; label: string }[] = [
    { id: null, label: msg("Som resten av sajten") },
    { id: "pill", label: msg("Rund") },
    { id: "rounded", label: msg("Mjukt rundad") },
    { id: "square", label: msg("Kantig") },
    { id: "soft", label: msg("Mjuk ton") },
    { id: "outline", label: msg("Ram") },
    { id: "gradient", label: msg("Färgton") },
    { id: "underline", label: msg("Understruken") },
  ];
  const savePick = async (url: string, payload: Record<string, unknown>, okText: string) => {
    if (!selection || !content) return;
    setSavingPick(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site?.id, pagePath: selection.pagePath, sectionId: selection.sectionId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setIconPickerOpen(false);
      setLayoutPickerOpen(false);
      setButtonStyleOpen(false);
      setCustomBtnColor(null);
      setTeamOpen(false);
      setEmbedOpen(false);
      setMenuOpen(false);
      setFixturesOpen(false);
      setSelection(null);
      setMessages((m) => [...m, { from: "bot", text: okText }]);
    } catch (e: any) {
      setIconPickerOpen(false);
      setLayoutPickerOpen(false);
      setMessages((m) => [...m, { from: "bot", text: t("Ändringen kunde inte sparas: {message}", { message: e.message }) }]);
    } finally {
      setSavingPick(false);
    }
  };
  // Mallgalleriet byter layout direkt, utan Millie och utan att räknas som
  // en ändring: den markerade sektionen om den är av rätt typ, annars den
  // första sektionen av typen på sidan som visas, annars på någon annan sida.
  const applyGalleryLayout = async (pick: { type: string; layout: string; noun: string }) => {
    if (!content) return;
    const say = (text: string) => setMessages((m) => [...m, { from: "bot", text }]);
    const markedPage = selection ? content.pages.find((p) => p.path === selection.pagePath) : undefined;
    const marked = markedPage?.sections.find((sec) => sec.id === selection?.sectionId);
    let target: { pagePath: string; sectionId: string } | null = null;
    // Den markerade sektionen går alltid först: är den av en annan typ byter
    // den typ (rubrik, text och bild följer med där det går).
    if (marked) target = { pagePath: markedPage!.path, sectionId: marked.id };
    if (!target) {
      const page = content.pages.find((p) => p.path === activePath);
      const sec = page?.sections.find((x) => x.type === pick.type);
      if (page && sec) target = { pagePath: page.path, sectionId: sec.id };
    }
    if (!target) {
      // Ingen sektion av typen på sidan: erbjud knappar direkt i chatten.
      const page = content.pages.find((p) => p.path === activePath);
      const first = page?.sections[0];
      const actions: { label: string; run: () => void }[] = [];
      const canMake = CONVERTIBLE_TYPES.includes(pick.type);
      if (!canMake) {
        say(t("Den här sidan har ingen {section}-sektion. Markera en sektion i förhandsvisningen och välj layouten igen, så byter den typ.", { section: pick.noun }));
        return;
      }
      if (page && first) {
        actions.push({ label: t("Byt översta sektionen till {section}", { section: pick.noun }), run: () => { void applyGalleryLayoutTo(pick, { pagePath: page.path, sectionId: first.id }); } });
      }
      if (page) {
        actions.push({ label: t("Lägg till en ny {section}-sektion", { section: pick.noun }), run: () => { void applyGalleryLayoutTo(pick, { pagePath: page.path, add: true }); } });
      }
      setMessages((m) => [...m, { from: "bot", text: t("Den här sidan har ingen {section}-sektion. Vad vill du göra?", { section: pick.noun }), actions }]);
      return;
    }
    // Passar mallen inte innehållet (text utan textplats, flera bilder men en bildplats)
    // föreslås mallar där allt får plats, med möjlighet att välja den ändå.
    const targetSec = content.pages.find((p) => p.path === target!.pagePath)?.sections.find((x) => x.id === target!.sectionId);
    const fit = targetSec ? checkTemplateFit(targetSec as any, pick) : null;
    if (fit && fit.suggestions.length) {
      const actions = [
        ...fit.suggestions.map((sg) => ({ label: t(sg.label), run: () => { void applyGalleryLayoutTo({ type: sg.type, layout: sg.layout, noun: sg.noun }, target!); } })),
        { label: t("Använd ändå"), run: () => { void applyGalleryLayoutTo(pick, target!); } },
      ];
      const text = fit.reason === "no-text"
        ? t("Den valda mallen har ingen plats för sektionens rubrik och text. Vill du hellre använda någon av de här, där allt får plats?")
        : t("Sektionen har flera bilder men den valda mallen visar bara en. Vill du hellre använda någon av de här, där alla bilder får plats?");
      setMessages((m) => [...m, { from: "bot", text, actions }]);
      return;
    }
    await applyGalleryLayoutTo(pick, target);
  };
  const applyGalleryLayoutTo = async (pick: { type: string; layout: string; noun: string }, target: { pagePath: string; sectionId?: string; add?: boolean }) => {
    if (!content) return;
    const say = (text: string) => setMessages((m) => [...m, { from: "bot", text }]);
    const targetSec: any = content.pages.find((p) => p.path === target.pagePath)?.sections.find((x) => x.id === target.sectionId);
    const targetName: string = String(targetSec?.headline || targetSec?.heading || pick.noun).slice(0, 40);
    setSavingPick(true);
    try {
      const res = await fetch("/api/sites/edit-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site?.id, ...target, layout: pick.layout, type: pick.type }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setSelection(null);
      if (target.add) say(t("Klart! En ny {section}-sektion är tillagd med layouten {layout}. Du kan ångra med knappen om du ändrar dig.", { section: pick.noun, layout: pick.layout }));
      else {
        say(t("Klart! Sektionen ”{name}” har fått layouten {layout}. Du kan ångra med knappen om du ändrar dig.", { name: targetName, layout: pick.layout }));
        // Mallar utan textplats: texten ligger kvar sparad och kommer tillbaka vid byte tillbaka.
        const hadText = !!(targetSec?.body || targetSec?.heading || targetSec?.headline || (Array.isArray(targetSec?.items) && targetSec.items.some((i: any) => i?.title || i?.body || i?.question)));
        if (hadText && (pick.type === "image" || pick.type === "gallery") && pick.layout !== "captioned") {
          say(t("Den här mallen har ingen plats för text. Rubriken och texten är sparade och kommer tillbaka när du byter till en mall med text."));
        }
      }
    } catch (e: any) {
      say(t("Ändringen kunde inte sparas: {message}", { message: e.message }));
    } finally {
      setSavingPick(false);
    }
  };
  // Luftigare/tätare på den markerade sektionen (hero har inget avstånd att ändra).
  const canSpacing = !!selection && selection.sectionId !== "__header__" && !!pickedSection && pickedSection.type !== "hero";
  const saveSpacing = (dir: "more" | "less") => {
    const cur: string = pickedSection?.spacing ?? "normal";
    const next = dir === "more" ? (cur === "compact" ? "normal" : "airy") : cur === "airy" ? "normal" : "compact";
    if (next === cur) {
      setMessages((m) => [...m, { from: "bot", text: dir === "more" ? t("Sektionen har redan så mycket luft det går.") : t("Sektionen är redan så tät det går.") }]);
      return;
    }
    return savePick("/api/sites/edit-section-style", { spacing: next }, t("Klart! Avståndet i sektionen är ändrat. Du kan ångra med knappen om du ändrar dig."));
  };
  // Egen bakgrundsfärg på den markerade sektionen (hero undantagen, precis som avståndet).
  const saveSectionColor = async (color: string | null) => {
    await savePick("/api/sites/edit-section-style", { bgColor: color }, color ? t("Klart! Bakgrundsfärgen i sektionen är ändrad. Du kan ångra med knappen om du ändrar dig.") : t("Klart! Sektionen har fått sajtens vanliga bakgrund igen. Du kan ångra med knappen om du ändrar dig."));
    setSectionColorOpen(false);
  };
  // Utfällbara rutor: knappen sitter i själva sektionen (SitePreview) och växlar
  // mellan första, alla och ingen utfälld från start. Ingen markering krävs.
  cycleToggleOpenRef.current = async (pagePath: string, sectionId: string) => {
    if (!content || savingPick) return;
    const sec: any = content.pages.find((p) => p.path === pagePath)?.sections.find((x) => x.id === sectionId);
    if (!sec || sec.type !== "toggle") return;
    const cur: string = sec.openState ?? "first";
    const next = cur === "first" ? "all" : cur === "all" ? "none" : "first";
    setSavingPick(true);
    try {
      const res = await fetch("/api/sites/edit-section-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site?.id, pagePath, sectionId, openState: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setMessages((m) => [...m, { from: "bot", text: t("Klart! Nu är {state} när sidan laddas. Du kan ångra med knappen om du ändrar dig.", { state: next === "all" ? t("alla rutor utfällda") : next === "none" ? t("alla rutor hopfällda") : t("första rutan utfälld") }) }]);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Ändringen kunde inte sparas: {message}", { message: e.message }) }]);
    } finally {
      setSavingPick(false);
    }
  };
  const saveButtonStyle = (style: string | null) =>
    savePick("/api/sites/edit-button-style", { style, itemIndex: buttonItemIndex, header: isHeaderBtn }, t("Klart! Knappstilen är bytt. Du kan ångra med knappen om du ändrar dig."));
  const saveButtonColor = (color: string | null) =>
    savePick("/api/sites/edit-button-style", { color, itemIndex: buttonItemIndex, header: isHeaderBtn }, t("Klart! Knappfärgen är bytt. Du kan ångra med knappen om du ändrar dig."));
  const saveIcon = (icon: string | null) =>
    savePick("/api/sites/edit-icon", { itemIndex: pickedIconIndex, icon }, t("Klart! Ikonen är bytt. Du kan ångra med knappen om du ändrar dig."));
  // Galleri: lägg till många bilder på en gång (utan AI) och ta bort enskilda.
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const canAddGalleryImages = !!selection && pickedSection?.type === "gallery";
  const selectedGalleryIndex =
    selection?.target === "image" && selection.kind === "galleryItem" && selection.itemIndex !== undefined ? selection.itemIndex : null;
  const addGalleryImages = async (files: File[]) => {
    if (!selection || !content || files.length === 0 || pickedSection?.type !== "gallery") return;
    const have = (pickedSection.items as any[]).length;
    const room = MAX_GALLERY_IMAGES - have + (pickedSection.items as any[]).filter((i) => !i.imageUrl).length;
    if (room <= 0) {
      setMessages((m) => [...m, { from: "bot", text: t("Ett galleri kan ha högst {max} bilder.", { max: MAX_GALLERY_IMAGES }) }]);
      return;
    }
    setGalleryBusy(true);
    const urls: string[] = [];
    const errors: string[] = [];
    for (const file of files.slice(0, Math.min(room, 40))) {
      if (!file.type.startsWith("image/")) { errors.push(t("{name}: filtypen stöds inte — använd en bild (PNG/JPG/WEBP/GIF), PDF, Word (.docx) eller en textfil.", { name: file.name })); continue; }
      try {
        urls.push((await uploadOneFile(file)).url);
      } catch (e: any) {
        errors.push(e.message);
      }
    }
    try {
      if (urls.length > 0) {
        await savePick("/api/sites/edit-gallery", { action: "add", urls }, t("Klart! {n} bilder är tillagda i galleriet. Du kan ångra med knappen om du ändrar dig.", { n: urls.length }));
      }
      if (errors.length > 0) setMessages((m) => [...m, { from: "bot", text: errors.join(" ") }]);
    } finally {
      setGalleryBusy(false);
      if (galleryFileRef.current) galleryFileRef.current.value = "";
    }
  };
  const replaceFileRef = useRef<HTMLInputElement>(null);
  // "Byt bild": kunden väljer en ny bild för den markerade ytan (sektionens
  // huvudbild eller en markerad bild). Ersätter bara just den platsen.
  const replaceImageWithFile = async (file: File | undefined) => {
    if (!file || !selection || !content) return;
    if (!file.type.startsWith("image/")) {
      setMessages((m) => [...m, { from: "bot", text: t("{name}: filtypen stöds inte — använd en bild (PNG/JPG/WEBP/GIF), PDF, Word (.docx) eller en textfil.", { name: file.name }) }]);
      return;
    }
    const sel = selection.target === "image" ? { kind: selection.kind, itemIndex: selection.itemIndex } : { kind: "hero" as const };
    setGalleryBusy(true);
    try {
      const { url } = await uploadOneFile(file);
      await savePick("/api/sites/replace-image", { imageUrl: url, selection: { pagePath: selection.pagePath, sectionId: selection.sectionId, ...sel } }, t("Klart! Bilden är utbytt. Du kan ångra med knappen om du ändrar dig."));
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: e.message }]);
    } finally {
      setGalleryBusy(false);
      if (replaceFileRef.current) replaceFileRef.current.value = "";
    }
  };
  const removeGalleryImage = () =>
    selectedGalleryIndex !== null
      ? savePick("/api/sites/edit-gallery", { action: "remove", index: selectedGalleryIndex }, t("Klart! Bilden är borttagen från galleriet. Du kan ångra med knappen om du ändrar dig."))
      : undefined;
  // Personsektion (team): en egen redigeringsruta för alla personer.
  type TeamDraft = { key: string; imageUrl: string; name: string; title: string; email: string; phone: string; busy?: boolean };
  const [teamOpen, setTeamOpen] = useState(false);
  const [teamDraft, setTeamDraft] = useState<TeamDraft[]>([]);
  const [teamError, setTeamError] = useState("");
  // Inbäddad kod (embed): kunden klistrar in kod från t.ex. sitt bokningssystem.
  const [embedOpen, setEmbedOpen] = useState(false);
  const [embedCode, setEmbedCode] = useState("");
  const [embedHeight, setEmbedHeight] = useState("");
  const [embedError, setEmbedError] = useState("");
  const canEditEmbed = !!selection && pickedSection?.type === "embed";
  const openEmbedEditor = () => {
    if (pickedSection?.type !== "embed") return;
    setEmbedCode(pickedSection.code || "");
    setEmbedHeight(pickedSection.height ? String(pickedSection.height) : "");
    setEmbedError("");
    setEmbedOpen(true);
  };
  const saveEmbed = async () => {
    const h = embedHeight.trim();
    if (h && !(Number(h) >= 100 && Number(h) <= 3000)) {
      setEmbedError(t("Höjden ska vara mellan 100 och 3000 pixlar, eller tom för automatisk höjd."));
      return;
    }
    setEmbedError("");
    await savePick("/api/sites/edit-embed", { code: embedCode, height: h ? Number(h) : null }, t("Klart! Koden är sparad. Du kan ångra med knappen om du ändrar dig."));
  };
  // Meny (menu): en egen redigeringsruta för kategorier och rätter.
  type MenuDraftItem = { key: string; name: string; description: string; price: string; tags: string[] };
  type MenuDraftCat = { key: string; name: string; description: string; items: MenuDraftItem[] };
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuDraft, setMenuDraft] = useState<MenuDraftCat[]>([]);
  const [menuNote, setMenuNote] = useState("");
  const [menuError, setMenuError] = useState("");
  const canEditMenu = !!selection && pickedSection?.type === "menu";
  const menuKeyRef = useRef(0);
  const mk = () => `k${++menuKeyRef.current}`;
  const newMenuItem = (it?: any): MenuDraftItem => ({ key: mk(), name: it?.name ?? "", description: it?.description ?? "", price: it?.price ?? "", tags: Array.isArray(it?.tags) ? it.tags : [] });
  const newMenuCat = (c?: any): MenuDraftCat => ({ key: mk(), name: c?.name ?? "", description: c?.description ?? "", items: (c?.items ?? []).map(newMenuItem) });
  const openMenuEditor = () => {
    if (pickedSection?.type !== "menu") return;
    const cats = ((pickedSection.categories as any[]) ?? []).map(newMenuCat);
    setMenuDraft(cats.length ? cats : [newMenuCat()]);
    setMenuNote(pickedSection.note || "");
    setMenuError("");
    setMenuOpen(true);
  };
  const patchMenuCat = (ck: string, patch: Partial<MenuDraftCat>) => setMenuDraft((cs) => cs.map((c) => (c.key === ck ? { ...c, ...patch } : c)));
  const patchMenuItem = (ck: string, ik: string, patch: Partial<MenuDraftItem>) =>
    setMenuDraft((cs) => cs.map((c) => (c.key === ck ? { ...c, items: c.items.map((i) => (i.key === ik ? { ...i, ...patch } : i)) } : c)));
  const moveIn = <T,>(arr: T[], i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= arr.length) return arr;
    const next = [...arr];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  };
  const saveMenu = async () => {
    const cats = menuDraft.filter((c) => c.name.trim() || c.items.some((i) => i.name.trim()));
    for (const c of cats) {
      if (!c.name.trim()) { setMenuError(t("Alla kategorier behöver ett namn.")); return; }
    }
    setMenuError("");
    await savePick(
      "/api/sites/edit-menu",
      {
        note: menuNote,
        categories: cats.map((c) => ({
          name: c.name,
          description: c.description,
          items: c.items.filter((i) => i.name.trim()).map((i) => ({ name: i.name, description: i.description, price: i.price, tags: i.tags })),
        })),
      },
      t("Klart! Menyn är sparad. Du kan ångra med knappen om du ändrar dig.")
    );
  };
  type FixtureDraft = { key: string; id: string; date: string; time: string; opponent: string; home: boolean; venue: string; competition: string; status: string; ourScore: string; theirScore: string; note: string };
  const [fixturesOpen, setFixturesOpen] = useState(false);
  const [fixturesDraft, setFixturesDraft] = useState<FixtureDraft[]>([]);
  const [fixturesTeam, setFixturesTeam] = useState("");
  const [fixturesError, setFixturesError] = useState("");
  const [fxPasteOpen, setFxPasteOpen] = useState(false);
  const [fxPasteText, setFxPasteText] = useState("");
  const [fxParsing, setFxParsing] = useState(false);
  const [fxNote, setFxNote] = useState("");
  const parseFixturesText = async () => {
    setFxParsing(true);
    setFixturesError("");
    setFxNote("");
    try {
      const res = await fetch("/api/sites/parse-fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: fxPasteText, teamName: fixturesTeam }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFixturesError(data.error || t("Kunde inte läsa schemat just nu.")); return; }
      const added = (data.fixtures as any[]).map((f) => newFixtureRow({ ...f, id: undefined }));
      setFixturesDraft((rows) => [...rows.filter((r) => r.date || r.opponent.trim()), ...added]);
      if (data.teamName && !fixturesTeam.trim()) setFixturesTeam(data.teamName);
      setFxNote(t("{n} matcher inlästa. Kontrollera dem nedan och tryck Spara.", { n: added.length }) + (data.notes ? " " + data.notes : ""));
      setFxPasteText("");
      setFxPasteOpen(false);
    } catch {
      setFixturesError(t("Kunde inte läsa schemat just nu."));
    } finally {
      setFxParsing(false);
    }
  };
  const canEditFixtures = !!selection && pickedSection?.type === "fixtures";
  const fixKeyRef = useRef(0);
  const newFixtureRow = (f?: any): FixtureDraft => ({
    key: `x${++fixKeyRef.current}`,
    id: f?.id ?? "",
    date: f?.date ?? "",
    time: f?.time ?? "",
    opponent: f?.opponent ?? "",
    home: f?.home !== false,
    venue: f?.venue ?? "",
    competition: f?.competition ?? "",
    status: f?.status ?? "scheduled",
    ourScore: typeof f?.ourScore === "number" ? String(f.ourScore) : "",
    theirScore: typeof f?.theirScore === "number" ? String(f.theirScore) : "",
    note: f?.note ?? "",
  });
  const openFixturesEditor = () => {
    if (pickedSection?.type !== "fixtures") return;
    const rows = ((pickedSection.items as any[]) ?? [])
      .slice()
      .sort((a, b) => ((a.date + (a.time || "")) < (b.date + (b.time || "")) ? -1 : 1))
      .map(newFixtureRow);
    setFixturesDraft(rows.length ? rows : [newFixtureRow()]);
    setFixturesTeam(pickedSection.teamName || "");
    setFixturesError("");
    setFxNote("");
    setFxPasteOpen(false);
    setFixturesOpen(true);
  };
  const patchFixture = (key: string, patch: Partial<FixtureDraft>) =>
    setFixturesDraft((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const saveFixtures = async () => {
    const rows = fixturesDraft.filter((r) => r.date || r.opponent.trim() || r.ourScore || r.theirScore);
    for (let n = 0; n < rows.length; n++) {
      const r = rows[n];
      if (!r.date || !r.opponent.trim()) { setFixturesError(t("Match {n}: datum och motståndare krävs.", { n: n + 1 })); return; }
      if (r.status === "played" && (r.ourScore === "" || r.theirScore === "")) { setFixturesError(t("Match {n}: skriv in båda resultatsiffrorna eller välj en annan status.", { n: n + 1 })); return; }
    }
    setFixturesError("");
    await savePick(
      "/api/sites/edit-fixtures",
      {
        teamName: fixturesTeam,
        fixtures: rows.map((r) => ({
          id: r.id || undefined,
          date: r.date,
          time: r.time,
          opponent: r.opponent,
          home: r.home,
          venue: r.venue,
          competition: r.competition,
          status: r.status,
          ourScore: r.status === "played" ? Number(r.ourScore) : undefined,
          theirScore: r.status === "played" ? Number(r.theirScore) : undefined,
          note: r.note,
        })),
      },
      t("Klart! Matcherna är sparade. Du kan ångra med knappen om du ändrar dig.")
    );
  };
  const canEditTeam = !!selection && pickedSection?.type === "team";
  const teamKeyRef = useRef(0);
  const newTeamRow = (m?: Partial<TeamDraft>): TeamDraft => ({
    key: `m${++teamKeyRef.current}`,
    imageUrl: m?.imageUrl ?? "",
    name: m?.name ?? "",
    title: m?.title ?? "",
    email: m?.email ?? "",
    phone: m?.phone ?? "",
  });
  const openTeamEditor = () => {
    if (pickedSection?.type !== "team") return;
    const rows = (pickedSection.items as any[]).map((it) => newTeamRow(it));
    setTeamDraft(rows.length ? rows : [newTeamRow()]);
    setTeamError("");
    setTeamOpen(true);
  };
  const patchTeamRow = (key: string, patch: Partial<TeamDraft>) =>
    setTeamDraft((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const moveTeamRow = (index: number, dir: -1 | 1) =>
    setTeamDraft((rows) => {
      const j = index + dir;
      if (j < 0 || j >= rows.length) return rows;
      const next = [...rows];
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
  const uploadTeamPhoto = async (key: string, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setTeamError(t("{name}: filtypen stöds inte — använd en bild (PNG/JPG/WEBP/GIF), PDF, Word (.docx) eller en textfil.", { name: file.name }));
      return;
    }
    patchTeamRow(key, { busy: true });
    setTeamError("");
    try {
      patchTeamRow(key, { imageUrl: (await uploadOneFile(file)).url, busy: false });
    } catch (e: any) {
      patchTeamRow(key, { busy: false });
      setTeamError(e.message);
    }
  };
  const saveTeam = async () => {
    for (let n = 0; n < teamDraft.length; n++) {
      const r = teamDraft[n];
      if (r.busy) { setTeamError(t("Vänta tills fotot är uppladdat.")); return; }
      if (!r.imageUrl || !r.name.trim() || !r.title.trim()) {
        setTeamError(t("Person {n}: foto, namn och titel krävs.", { n: n + 1 }));
        return;
      }
    }
    setTeamError("");
    await savePick(
      "/api/sites/edit-team",
      { members: teamDraft.map((r) => ({ imageUrl: r.imageUrl, name: r.name, title: r.title, email: r.email, phone: r.phone })) },
      t("Klart! Personerna är sparade. Du kan ångra med knappen om du ändrar dig.")
    );
  };
  const saveLayout = (layout: string) =>
    savePick("/api/sites/edit-layout", { layout }, t("Klart! Layouten är bytt. Du kan ångra med knappen om du ändrar dig."));

  // Byta länk för en knapp eller "Läs mer"-rad — samma flöde som texten.
  const [linkEditOpen, setLinkEditOpen] = useState(false);
  const [linkChoice, setLinkChoice] = useState(""); // "", en sidväg eller "__egen"
  const [linkCustom, setLinkCustom] = useState("");
  const [linkNewTab, setLinkNewTab] = useState(false);
  // Uppladdat dokument som länkmål (PDF, Word, Excel …).
  const [linkDocUrl, setLinkDocUrl] = useState("");
  const [linkDocName, setLinkDocName] = useState("");
  const [linkDocBusy, setLinkDocBusy] = useState(false);
  const [linkDocError, setLinkDocError] = useState("");
  const isUploadedDoc = (url: string) => /^https:\/\/.+\/uploads\/[^/]+\/doc-/.test(url);
  const docNameFromUrl = (url: string) => {
    const last = decodeURIComponent(url.split("/").pop() || "");
    return last.replace(/^doc-\d+-[a-z0-9]+-/, "");
  };
  const uploadLinkDoc = async (file: File) => {
    setLinkDocError("");
    if (file.size > MAX_DOC_BYTES) {
      setLinkDocError(t("Filen är för stor. Max 10 MB."));
      return;
    }
    if (!/\.(pdf|docx?|xlsx?|pptx?|txt|csv|zip)$/i.test(file.name)) {
      setLinkDocError(t("Den filtypen går inte att länka till. Välj PDF, Word, Excel, PowerPoint, text, CSV eller zip."));
      return;
    }
    setLinkDocBusy(true);
    try {
      if (demo) throw demoNoUpload();
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error(t("Du är inte inloggad längre — ladda om sidan."));
      const dot = file.name.lastIndexOf(".");
      const ext = file.name.slice(dot + 1).toLowerCase();
      const base = file.name.slice(0, dot).toLowerCase().replace(/[åä]/g, "a").replace(/ö/g, "o").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "dokument";
      const path = `${user.id}/doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base}.${ext}`;
      const { error: upErr } = await supabase.storage.from("uploads").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (upErr) throw new Error(t("Gick inte att ladda upp filen: {message}", { message: upErr.message }));
      const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path);
      setLinkDocUrl(pub.publicUrl);
      setLinkDocName(file.name);
      setLinkNewTab(true);
    } catch (e: any) {
      setLinkDocError(e.message);
    } finally {
      setLinkDocBusy(false);
    }
  };
  const selectedLinkField = selection?.target === "field" ? linkFieldFor(selection.field) : null;
  // Papperskorgen bredvid pennan i förhandsvisningen: samma borttagning som i
  // Redigera-menyn, med en fråga först. Går att ångra.
  const removeSelectedField = () => {
    if (!selection || savingPick) return;
    if (selection.target === "image") {
      if (!window.confirm(t("Vill du verkligen ta bort {name}? Du kan ångra direkt efteråt.", { name: selection.label }))) return;
      if (selectedGalleryIndex !== null) { void removeGalleryImage(); return; }
      void savePick(
        "/api/sites/remove",
        { mode: "image", kind: selection.kind, itemIndex: selection.itemIndex },
        t("Klart! Bilden är borttagen. Du kan ångra med knappen om du ändrar dig.")
      );
      return;
    }
    if (selection.target !== "field" || selection.sectionId === "__header__") return;
    if (!window.confirm(t("Vill du verkligen ta bort {name}? Du kan ångra direkt efteråt.", { name: selection.label }))) return;
    const isLink = !!linkFieldFor(selection.field);
    void savePick(
      "/api/sites/remove",
      { mode: "field", field: selection.field },
      isLink ? t("Klart! Knappen är borttagen. Du kan ångra med knappen om du ändrar dig.") : t("Klart! Texten är borttagen. Du kan ångra med knappen om du ändrar dig.")
    );
  };
  // Några markerade ord i en text som görs till en länk: [orden](mål).
  const [inlineLinkText, setInlineLinkText] = useState<string | null>(null);
  // Markering i textrutan "Ändra text" (start, slut). Där vet vi exakt var länken ska ligga.
  const [draftRange, setDraftRange] = useState<[number, number] | null>(null);
  const [inlineLinkRange, setInlineLinkRange] = useState<[number, number] | null>(null);
  const openInlineLinkInDraft = () => {
    if (!draftRange) return;
    let [s, e] = draftRange;
    while (s < e && /\s/.test(textDraft[s])) s++;
    while (e > s && /\s/.test(textDraft[e - 1])) e--;
    const words = textDraft.slice(s, e);
    if (!words) return;
    if (/[\[\]\n]/.test(words)) {
      setMessages((m) => [...m, { from: "bot", text: t("Markera ord på en rad och utan hakparenteser för att göra dem till en länk.") }]);
      return;
    }
    setInlineLinkText(words);
    setInlineLinkRange([s, e]);
    setLinkChoice("");
    setLinkCustom("https://");
    setLinkDocUrl("");
    setLinkDocName("");
    setLinkDocError("");
    setLinkNewTab(false);
    setLinkEditOpen(true);
  };
  const openInlineLink = (words: string) => {
    if (selection?.target !== "field" || selectedFieldText === null) return;
    // Orden måste finnas på exakt ett ställe i texten, annars vet vi inte vilka som ska bli länk.
    if (selectedFieldText.split(words).length - 1 !== 1) {
      setMessages((m) => [...m, { from: "bot", text: t("Orden finns flera gånger i texten. Markera en längre bit, så att det bara blir en träff.") }]);
      return;
    }
    setInlineLinkText(words);
    setLinkChoice("");
    setLinkCustom("https://");
    setLinkDocUrl("");
    setLinkDocName("");
    setLinkDocError("");
    setLinkNewTab(false);
    setLinkEditOpen(true);
  };
  const saveInlineLink = async () => {
    if (selection?.target !== "field" || selectedFieldText === null || inlineLinkText === null || !content) return;
    const sel = selection;
    const words = inlineLinkText;
    let value = linkChoice === "__egen" ? linkCustom.trim() : linkChoice === "__doc" ? linkDocUrl : linkChoice;
    if (linkChoice === "__doc" && !linkDocUrl) { setLinkDocError(t("Välj en fil att ladda upp först.")); return; }
    if (!value) { setLinkDocError(t("Välj vart länken ska leda.")); return; }
    if (!/^(\/|https?:\/\/|mailto:|tel:)/i.test(value)) value = `https://${value}`;
    value = value.replace(/\s/g, "%20").replace(/\)/g, "%29");
    if (/[\[\]]/.test(words)) { setLinkDocError(t("Orden får inte innehålla hakparenteser.")); return; }
    if (inlineLinkRange) {
      // Från textrutan: lägg länken i utkastet, sparas när kunden trycker Spara.
      const [s, e] = inlineLinkRange;
      setTextDraft((d) => `${d.slice(0, s)}[${words}](${value})${d.slice(e)}`);
      setLinkEditOpen(false);
      setInlineLinkText(null);
      setInlineLinkRange(null);
      setDraftRange(null);
      return;
    }
    const raw = selectedFieldText;
    const marks = Array.from(raw.matchAll(/\[[^\]\n]*\]\([^)\s]*\)/g)).map((m) => [m.index as number, (m.index as number) + m[0].length]);
    let idx = -1;
    for (let from = 0; ; from = idx + 1) {
      idx = raw.indexOf(words, from);
      if (idx < 0 || !marks.some(([a, b]) => idx < b && idx + words.length > a)) break;
    }
    if (idx < 0) { setLinkDocError(t("Hittade inte de markerade orden i texten. Är de redan en länk?")); return; }
    const next = `${raw.slice(0, idx)}[${words}](${value})${raw.slice(idx + words.length)}`;
    setSavingText(true);
    try {
      const res = await fetch("/api/sites/edit-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: site?.id,
          text: next,
          selection: { pagePath: sel.pagePath, sectionId: sel.sectionId, field: textFieldFor(sel.field) || sel.field },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setLinkEditOpen(false);
      setInlineLinkText(null);
      setSelection(null);
      setMessages((m) => [...m, { from: "bot", text: t("Klart! Orden är nu en länk. Du kan ångra med knappen om du ändrar dig.") }]);
    } catch (e: any) {
      setLinkDocError(e.message);
    } finally {
      setSavingText(false);
    }
  };
  const openLinkEditor = () => {
    setInlineLinkText(null);
    setInlineLinkRange(null);
    if (selection?.target !== "field" || !selectedLinkField || !content) return;
    const isHeader = selection.sectionId === HEADER_SECTION_ID;
    const hv = isHeader ? headerButtonValues(content as any) : null;
    const section = isHeader ? null : content.pages.find((p) => p.path === selection.pagePath)?.sections.find((sec) => sec.id === selection.sectionId);
    const current = hv ? hv.path : section ? getLinkValue(section, selectedLinkField) : "";
    const isPage = content.pages.some((p) => p.path === current);
    const isDoc = isUploadedDoc(current);
    setLinkChoice(current === "" ? "" : isPage ? current : isDoc ? "__doc" : "__egen");
    setLinkCustom(current !== "" && !isPage && !isDoc ? current : "https://");
    setLinkDocUrl(isDoc ? current : "");
    setLinkDocName(isDoc ? docNameFromUrl(current) : "");
    setLinkDocError("");
    // Utan eget val: externa adresser öppnas i ett nytt fönster, egna sidor i samma.
    setLinkNewTab((hv ? hv.newTab : section ? getNewTab(section, selectedLinkField) : undefined) ?? (current !== "" && !isPage));
    setLinkEditOpen(true);
  };
  const saveLink = async () => {
    if (inlineLinkText !== null) return saveInlineLink();
    if (selection?.target !== "field" || !selectedLinkField || !content) return;
    const sel = selection;
    const value = linkChoice === "__egen" ? linkCustom.trim() : linkChoice === "__doc" ? linkDocUrl : linkChoice;
    if (linkChoice === "__doc" && !linkDocUrl) {
      setLinkDocError(t("Välj en fil att ladda upp först."));
      return;
    }
    setSavingText(true);
    try {
      const res = await fetch("/api/sites/edit-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: site?.id,
          kind: "link",
          text: value,
          newTab: linkNewTab,
          selection: { pagePath: sel.pagePath, sectionId: sel.sectionId, field: selectedLinkField },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
      setLinkEditOpen(false);
      setSelection(null);
      setMessages((m) => [...m, { from: "bot", text: t("Klart! Länken är sparad. Du kan ångra med knappen om du ändrar dig.") }]);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Länken kunde inte sparas: {message}", { message: e.message }) }]);
      setLinkEditOpen(false);
    } finally {
      setSavingText(false);
    }
  };

  // Testa länken: i redigeraren markeras en knapp när man klickar på den,
  // så länken följs bara när kunden uttryckligen ber om det.
  const selectedLinkValue = (() => {
    if (!content || selection?.target !== "field" || !selectedLinkField) return "";
    if (selection.sectionId === HEADER_SECTION_ID) return headerButtonValues(content as any).path;
    const section = content.pages.find((p) => p.path === selection.pagePath)?.sections.find((sec) => sec.id === selection.sectionId);
    return section ? getLinkValue(section, selectedLinkField) : "";
  })();
  const testLink = () => {
    if (!selectedLinkValue) return;
    if (/^(https?:\/\/|mailto:|tel:)/i.test(selectedLinkValue)) {
      window.open(selectedLinkValue, "_blank", "noopener,noreferrer");
    } else {
      setSelection(null);
      setActivePath(selectedLinkValue);
    }
  };

  // Stabilt context-värde: funktionerna ovan skapas om varje rendering, men
  // vi anropar alltid senaste versionen via en ref. Utan det skulle varje
  // tecken i chatten få alla textfält i förhandsvisningen att ritas om.
  const fieldEditLatest = useRef({ openTextEditor, openLinkEditor, testLink, openIconPicker: () => setIconPickerOpen(true), removeSelectedField, openInlineLink });
  fieldEditLatest.current = { openTextEditor, openLinkEditor, testLink, openIconPicker: () => setIconPickerOpen(true), removeSelectedField, openInlineLink };
  const canEditText = selection?.target === "field" && (selectedFieldText !== null || selectedStat !== null);
  const canEditLink = !!selectedLinkField;
  const canTestLink = selectedLinkValue !== "";
  const canRemove =
    !savingPick &&
    ((selection?.target === "field" && selection.sectionId !== "__header__") ||
      (selection?.target === "image" && (selectedGalleryIndex !== null || !!selectedImageUrl)));
  const canLinkSelection = canEditText && !selectedStat && !(selection?.target === "field" && selection.sectionId === HEADER_SECTION_ID);
  const fieldEditValue = useMemo(
    () => ({
      canEditText,
      onEditText: () => fieldEditLatest.current.openTextEditor(),
      canEditLink,
      onEditLink: () => fieldEditLatest.current.openLinkEditor(),
      canTestLink,
      onTestLink: () => fieldEditLatest.current.testLink(),
      canPickIcon,
      onPickIcon: () => fieldEditLatest.current.openIconPicker(),
      canRemove,
      onRemove: () => fieldEditLatest.current.removeSelectedField(),
      canLinkSelection,
      onLinkSelection: (words: string) => fieldEditLatest.current.openInlineLink(words),
    }),
    [canEditText, canEditLink, canTestLink, canPickIcon, canRemove, canLinkSelection]
  );

  const send = async (override?: string) => {
    const text = (override ?? draft).trim();
    if ((!text && attachments.length === 0) || sending || attaching) return;
    recognitionRef.current?.abort?.();
    setListening(false);
    setMicError(null);
    const history = messages.filter((m) => !m.transient);
    const currentAttachments = attachments;
    const currentSelection = selection;
    setMessages((m) => [
      ...m,
      {
        from: "user",
        text: text || "(bifogad fil)",
        attachmentNames: currentAttachments.length > 0 ? currentAttachments.map((a) => a.name) : undefined,
      },
    ]);
    setDraft("");
    setAttachments([]);
    setSelection(null);
    setSending(true);
    try {
      const res = await fetch("/api/sites/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message:
            text ||
            (currentAttachments.length === 1
              ? `Se bifogad fil: ${currentAttachments[0].name}`
              : `Se bifogade filer: ${currentAttachments.map((a) => a.name).join(", ")}`),
          history,
          attachments: currentAttachments,
          currentPath: activePath,
          siteId: site?.id,
          selection: currentSelection
            ? currentSelection.target === "image"
              ? {
                  target: "image",
                  pagePath: currentSelection.pagePath,
                  sectionId: currentSelection.sectionId,
                  kind: currentSelection.kind,
                  itemIndex: currentSelection.itemIndex,
                  label: currentSelection.label,
                }
              : currentSelection.target === "field"
              ? {
                  target: "field",
                  pagePath: currentSelection.pagePath,
                  sectionId: currentSelection.sectionId,
                  field: currentSelection.field,
                  label: currentSelection.label,
                }
              : {
                  target: "section",
                  pagePath: currentSelection.pagePath,
                  sectionId: currentSelection.sectionId,
                  label: currentSelection.label,
                }
            : null,
        }),
      });
      const data = await res.json();
      if (res.status === 402 && data.limitReached) {
        setUsage({ used: data.used, limit: data.limit });
        setMessages((m) => [...m, { from: "bot", text: data.error, buyMore: true }]);
        setAddonLimitHit(true);
        setAddonOpen(true);
        return;
      }
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      if (data.usage) setUsage({ used: data.usage.used, limit: data.usage.limit });
      const isQuestion = Array.isArray(data.options) && data.options.length >= 2;
      if (!isQuestion && !data.noChange) {
        if (content) setUndoStack((st) => [...st.slice(-9), content]);
        setContent(data.content);
      }
      // Millie kan ha skapat en ny nyhetsartikel i samma svar (se
      // app/api/sites/edit/route.ts) — lägg in den i listan direkt så en
      // "newsList"-sektion i förhandsvisningen visar den utan omladdning.
      if (data.siteLanguage) setSite((prev) => (prev ? { ...prev, language: data.siteLanguage } : prev));
      if (data.newsArticle) {
        setNewsArticles((prev) => [data.newsArticle, ...prev.filter((a) => a.id !== data.newsArticle.id)]);
        setPreviewNewsId(data.newsArticle.id);
      }
      if (data.usage && data.usage.limit - data.usage.used <= 5) lowWarnedRef.current = true;
      setMessages((m) => [
        ...m,
        {
          from: "bot",
          text: data.summary || t("Klart!"),
          unsupported: !!data.unsupported,
          options: isQuestion ? data.options : Array.isArray(data.nextOptions) && data.nextOptions.length >= 2 ? data.nextOptions : undefined,
          optionPreviews: isQuestion && Array.isArray(data.optionPreviews) && data.optionPreviews.length === data.options.length ? data.optionPreviews : undefined,
          requestText: text || currentAttachments.map((a) => a.name).join(", "),
        },
        // Varning från servern (t.ex. en nyhet utan nyhetslista att visas i)
        // kommer som ett eget meddelande, med klickbara förslag.
        ...(data.usage && data.usage.limit - data.usage.used <= 5 && !lowWarnedRef.current
          ? [
              {
                from: "bot" as const,
                text: data.usage.limit - data.usage.used <= 0
                  ? t("Det var din sista ändring för den här månaden. Du kan lägga till fler när du vill.")
                  : t("Du har {n} ändringar kvar den här månaden. Behöver du fler kan du lägga till 50 extra.", { n: data.usage.limit - data.usage.used }),
                buyMore: true,
              },
            ]
          : []),
        // Utkastläge: Millies ändring syns inte för besökarna än. En liten ruta
        // med en knapp så man kan publicera direkt härifrån.
        ...(!isQuestion && !data.noChange && !demo && site?.status === "live" && site?.publish_mode === "draft"
          ? [
              {
                from: "bot" as const,
                text: t("Ligger som utkast. Besökarna ser den förra versionen tills du publicerar."),
                actions: [
                  {
                    label: t("Publicera ändringar"),
                    run: () => {
                      void draftAction("publish").then((ok) => {
                        if (ok) setMessages((m) => [...m, { from: "bot", text: t("Publicerat! Besökarna ser nu den nya versionen.") }]);
                      });
                    },
                  },
                ],
              },
            ]
          : []),
        ...(data.warning
          ? [
              {
                from: "bot" as const,
                text: `⚠️ ${data.warning}`,
                options: Array.isArray(data.followUp) && data.followUp.length > 0 ? data.followUp : undefined,
              },
            ]
          : []),
      ]);
    } catch (e: any) {
      const netErr = e instanceof TypeError || /load failed|failed to fetch|networkerror|network connection/i.test(String(e?.message));
      setMessages((m) => [...m, { from: "bot", text: netErr ? t("Anslutningen bröts innan Millie hann svara. Försök igen om en stund. Ladda gärna om sidan först, ändringen kan ha hunnit sparas.") : t("Det gick inte: {message}", { message: e.message }) }]);
    } finally {
      // Fyll stapeln till 100 % en kort stund så det känns avslutat.
      setProgress(1);
      await new Promise((r) => setTimeout(r, 350));
      setSending(false);
    }
  };

  // Designpanelen: sparar ett tema-val direkt (utan Millie) och går att ångra.
  const saveTheme = async (patch: Record<string, unknown>) => {
    if (!content || savingTheme) return;
    setSavingTheme(true);
    try {
      const res = await fetch("/api/sites/edit-theme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site?.id, patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setUndoStack((st) => [...st.slice(-9), content]);
      setContent(data.content);
    } catch (e: any) {
      setMessages((m) => [...m, { from: "bot", text: t("Ändringen kunde inte sparas: {message}", { message: e.message }) }]);
      setMillieOpen(true);
    } finally {
      setSavingTheme(false);
    }
  };

  // Antal saker kvar att göra i Förbättra (röd siffra i sidofältet).
  // Senaste svaret från Millie (efter välkomstmeddelandet), visas i dockan
  // tillsammans med Ångra och Historik.
  const sessionBot = [...messages].slice(Math.max(restoredLenRef.current, 0)).reverse().find((m) => m.from === "bot" && !m.transient && m.text);
  const barText = sessionBot?.text ?? dockQuip;
  useEffect(() => { setBarExpanded(false); }, [barText]);
  const wide = panel === "pages" || panel === "news" || panel === "bookings" || panel === "improve";
  const baseLang = site?.language || "sv";
  const translations: SiteTranslations = site?.translations || {};
  const extraLangs = Object.keys(translations);
  const activeView = viewLang && translations[viewLang] ? viewLang : null;
  // Språkväljaren som besökarna får i menyn, så den syns och går att prova i
  // redigeraren också. Ett klick byter förhandsvisningens språk.
  const previewLanguageLinks = useMemo(
    () =>
      extraLangs.length === 0
        ? undefined
        : [baseLang, ...extraLangs].map((code) => ({
            code,
            label: (LOCALE_NAMES as Record<string, string>)[code] || code,
            href: "#",
            current: (activeView ?? baseLang) === code,
            onSelect: () => setViewLang(code === baseLang ? null : code),
          })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseLang, extraLangs.join(","), activeView, setViewLang]
  );
  const viewContent = useMemo(() => {
    let c = content && activeView ? applyTranslations(content, translations[activeView].memo) : content;
    // Förhandsvisa en osparad fokuspunkt direkt i sektionen.
    if (c && focusDraft) {
      const s = focusDraft.sel;
      c = {
        ...c,
        pages: c.pages.map((pg) => pg.path !== s.pagePath ? pg : {
          ...pg,
          sections: pg.sections.map((sc: any) => {
            if (sc.id !== s.sectionId) return sc;
            const f = { x: focusDraft.x, y: focusDraft.y, ...(focusDraft.m ? { m: focusDraft.m } : {}) };
            if (s.kind === "hero") return { ...sc, imageFocus: f };
            return { ...sc, items: (sc.items || []).map((it: any, i: number) => (i === s.itemIndex ? { ...it, focus: f } : it)) };
          }),
        }),
      } as SiteContent;
    }
    return c;
  }, [content, activeView, site?.translations, focusDraft]);
  // Nyheter kan ha ändrats i Nyheter-panelen: hämta om listan när panelerna
  // Nyheter eller Förbättra stängs respektive öppnas, så betyget stämmer.
  useEffect(() => {
    if (!site?.id || (panel !== "improve" && panel !== null)) return;
    fetch(`/api/news?siteId=${encodeURIComponent(site.id)}`)
      .then((r) => r.json())
      .then((d) => Array.isArray(d.articles) && setNewsArticles(d.articles))
      .catch(() => {});
  }, [panel, site?.id]);
  const improveCount = useMemo(() => (content ? analyzeSeo(content, newsArticles, new Date(), extraLangs.length).todo : 0), [content, newsArticles, extraLangs.length]);

  // Förslag i Millies fält som hör till det som är markerat. Bara sådant
  // Millie faktiskt kan göra.
  // Förslag som passar det som är markerat: en knapp får knappförslag, en
  // rubrik rubrikförslag, en kontaktuppgift en påbörjad mening osv. Fältnamnet
  // är sista delen av sökvägen ("items.1.title" blir "title").
  const fieldChips = (field: string): string[] => {
    const name = field.split(".").pop() || "";
    if (["ctaLabel", "submitLabel", "linkLabel"].includes(name))
      return [t("Skriv en kortare och tydligare knapptext"), t("Låt knappen länka till kontaktsidan"), t("Byt knappens text till något mer inbjudande")];
    if (["headline", "headlineEmphasis", "heading", "title"].includes(name))
      return [t("Skriv en kortare rubrik"), t("Gör rubriken mer lockande")];
    if (name === "eyebrow") return [t("Skriv en kortare förtext"), t("Gör förtexten mer lockande")];
    if (name === "question") return [t("Skriv om frågan så den blir tydligare")];
    if (name === "quote") return [t("Gör citatet kortare")];
    if (name === "name" || name === "author") return [t("Ändra namnet till ")];
    if (name === "phone") return [t("Ändra telefonnumret till ")];
    if (name === "email") return [t("Ändra e-postadressen till ")];
    if (name === "address") return [t("Ändra adressen till ")];
    return [t("Skriv om texten så den blir kortare"), t("Gör texten mer inbjudande")];
  };
  const selectionChips: string[] = !selection
    ? [t("Gör rubrikerna större"), t("Lägg till vanliga frågor längst ner"), t("Skriv bildtexter för alla bilder")]
    : selection.target === "image"
    ? [t("Skriv en bildtext för den här bilden"), t("Byt ut bilden mot den jag bifogar")]
    : selection.target === "field"
    ? fieldChips(selection.field)
    : [t("Gör sektionen mörk"), t("Ändra bakgrundsfärgen på sektionen till "), t("Centrera texten i sektionen"), t("Flytta sektionen längst ner på sidan")];
  // "Optimera för Google": visas på texter och sektioner. Ett klick skickar
  // uppdraget direkt till Millie, som använder sajtens sökord (eller frågar).
  // Är sökordet redan med i den markerade texten visas det på knappen.
  const googleName = selection?.target === "field" ? (selection.field || "").split(".").pop() || "" : "";
  const googleEligible =
    !!selection &&
    ((selection.target === "field" && ["headline", "headlineEmphasis", "heading", "body", "intro", "title", "eyebrow"].includes(googleName)) ||
      (selection.target === "section" && selection.sectionId !== "__header__"));
  const seoWords = (content?.seoKeyword || "").toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const googleHit =
    !!selectedFieldText && seoWords.length > 0 && seoWords.every((w) => selectedFieldText.toLowerCase().includes(w.slice(0, Math.max(4, w.length - 2))));
  useEffect(() => {
    setDockMenu(null);
  }, [selection?.key]);
  // Adressen sajten nås på: den egna domänen om en är kopplad, annars gratisadressen.
  const siteAddr = site ? siteAddress(site) : null;
  const capFirst = (x: string) => (x ? x.charAt(0).toLocaleUpperCase(locale || "sv") + x.slice(1) : x);
  const dockBtn = "flex items-center gap-1.5 text-[12px] font-semibold bg-surface border border-line rounded-full px-2.5 py-1 text-ink hover:border-ink flex-shrink-0 disabled:opacity-60";


  return (
    <div className="h-screen h-dvh flex font-sans overflow-hidden overscroll-none bg-[#E5E3DD]">
      {tourOpen && <EditorTour demo={demo} onClose={() => setTourOpen(false)} />}
      {newTour && !tourOpen && <EditorTour news steps={newTour.steps} onClose={() => { markNewToursSeen(newTour.ids); setNewTour(null); }} />}
      {tourAskOpen && (
        <TourRepeatPrompt
          onSolo={() => { markTourAsked(); setTourAskOpen(false); startNewTourSoon((site as { created_at?: string | null } | null)?.created_at, 2); }}
          onRepeat={() => { markTourAsked(); setTourAskOpen(false); setPanel(null); setTourOpen(true); }}
        />
      )}
      <Rail
        siteId={site?.id}
        panel={panel}
        onPanel={(p) => { if (p === "campaigns") campaignsPin.dismiss(); setPanel(p); }}
        onGuide={() => { setPanel(null); setTourOpen(true); }}
        campaignsPin={<NewPin id="campaigns-2026-11" show={campaignsPin.show} onDismiss={campaignsPin.dismiss} />}
        canUndo={undoStack.length > 0}
        undoing={undoing}
        onUndo={undo}
        improveCount={improveCount}
        demo={demo}
      />
      <div className="flex-1 min-w-0 flex flex-col relative">
        {demo && (
          <div className="flex-shrink-0 bg-accent text-accent-ink text-[12.5px] md:text-[13px] font-semibold px-3.5 py-2 flex items-center justify-center gap-x-4 gap-y-1 flex-wrap text-center">
            <span>{t("Det här är en demo med ett påhittat företag. Klicka på texter och bilder, eller be Millie ändra något. Inget sparas.")}</span>
            <Link href="/skapa-konto" className="underline underline-offset-2 whitespace-nowrap">{t("Skapa din egen sajt")}</Link>
          </div>
        )}
        {/* Överrad: sajtnamn, Dator/Mobil, Nytt, Tips, Förhandsgranska */}
        <div className="h-14 flex-shrink-0 bg-surface border-b border-line flex items-center justify-between gap-3 px-3.5 md:px-5 relative z-40">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href={demo ? "/" : "/dashboard"} title={demo ? t("Till YourCoSite") : t("Tillbaka till kundzonen")} className="flex-shrink-0 flex items-center">
              <span className="md:hidden"><Logo light={false} compact /></span>
              <span className="hidden md:inline"><Logo light={false} /></span>
            </Link>
            <div className="hidden sm:block w-px h-6 bg-line flex-shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold truncate">{site?.name || t("Din sajt")}</div>
              <div className="text-[11.5px] text-ink-dim truncate">
                {site ? (site.status === "live" ? t("Live") : t("Utkast")) : "…"}
                {siteAddr ? ` · ${siteAddr}` : t(" · ingen domän ännu")}
                {site?.custom_domain && site.custom_domain_status !== "active" && <span className="text-[#B45309] font-semibold">{t(" (väntar på DNS)")}</span>}
              </div>
            </div>
          </div>
          <div className="hidden md:flex items-center bg-bg border border-line rounded-full p-0.5 text-[12.5px] font-semibold">
            {([["desktop", t("Dator")], ["mobile", t("Mobil")]] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setDevice(id)} className={`px-3.5 py-1 rounded-full ${device === id ? "bg-ink text-white" : "text-ink-dim"}`}>
                {label}
              </button>
            ))}
          </div>
          {device === "desktop" && (
            <div className="hidden md:flex items-center bg-bg border border-line rounded-full p-0.5 text-[12.5px] font-semibold" role="group" aria-label={t("Zooma sidan")}>
              <button type="button" onClick={() => changeZoom(1)} disabled={zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1]} title={t("Zooma ut sidan")} aria-label={t("Zooma ut sidan")} className="w-7 h-7 rounded-full text-ink disabled:opacity-30">−</button>
              <span className="px-1 min-w-[38px] text-center tabular-nums text-ink-dim" aria-live="polite">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => changeZoom(-1)} disabled={zoom >= 1} title={t("Zooma in sidan")} aria-label={t("Zooma in sidan")} className="w-7 h-7 rounded-full text-ink disabled:opacity-30">+</button>
            </div>
          )}
          {extraLangs.length > 0 && (
            <div className="flex items-center gap-1" role="group" aria-label={t("Språk")}>
              {[baseLang, ...extraLangs].map((l) => {
                const on = (activeView ?? baseLang) === l;
                return (
                  <button key={l} type="button" onClick={() => setViewLang(l === baseLang ? null : l)} title={l} aria-pressed={on} className={`rounded-full p-0.5 ${on ? "ring-2 ring-ink" : "opacity-60 hover:opacity-100"}`}>
                    <Flag lang={l} size={22} />
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-center gap-2 flex-shrink-0">
            {usage && !demo && (
              <button
                type="button"
                onClick={() => setAddonOpen(true)}
                title={t("Ändringar kvar den här månaden")}
                className={`hidden sm:flex items-center gap-1.5 text-[12.5px] font-semibold border rounded-full px-3 py-1.5 ${usage.limit - usage.used <= 0 ? "bg-red-50 border-red-300 text-red-700" : usage.limit - usage.used <= 5 ? "bg-amber-50 border-amber-300 text-amber-800" : "bg-bg border-line text-ink"}`}
              >
                {t("{n} ändringar kvar", { n: Math.max(0, usage.limit - usage.used) })}
              </button>
            )}
            <button type="button" onClick={openNews} title={t("Se vad som är nytt")} className="relative flex items-center gap-1.5 text-[12.5px] font-semibold text-ink bg-bg border border-line rounded-full px-3 py-1.5">
              <YIcon name="bell" size={16} />
              {t("Nytt")}
              {hasUnseenNews && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-surface" aria-label={t("Nya nyheter")} />}
            </button>
            <button type="button" onClick={() => setHelpOpen(true)} title={t("Se vad du kan be Millie om")} className="hidden sm:flex items-center gap-1.5 text-[12.5px] font-semibold text-ink bg-bg border border-line rounded-full px-3 py-1.5">
              <YIcon name="bulb" size={16} />
              {t("Tips")}
            </button>
            {demo ? (
              <Link href="/skapa-konto" className="hidden md:block text-[13px] font-semibold bg-ink text-white px-3.5 py-2 rounded-lg whitespace-nowrap">
                {t("Skapa din egen sajt")}
              </Link>
            ) : (
              <>
            <Link href={`/forhandsgranska${site ? `?site=${site.id}` : ""}`} className="hidden md:block text-[13px] font-semibold text-ink border border-line px-3.5 py-2 rounded-lg">
              {t("Förhandsgranska")}
            </Link>
            <button type="button" data-tour="publish" onClick={() => setPublishOpen(true)} disabled={!site} className="hidden md:flex items-center gap-1.5 text-[13px] font-semibold bg-accent text-accent-ink px-3.5 py-2 rounded-lg disabled:opacity-60">
              {site?.status === "live" && <span className={`w-2 h-2 rounded-full ${unpublished ? "bg-[#D97706]" : "bg-[#16A34A]"}`} />}
              {unpublished ? t("Publicera ändringar") : site?.status === "live" ? t("Publicerad") : t("Publicera")}
              <NewPin id="draft-publish-2026-12" show={publishPin.show} onDismiss={publishPin.dismiss} />
            </button>
              </>
            )}
            <button type="button" data-tour="mobile-menu" onClick={() => setMobileMenuOpen((v) => !v)} aria-label={t("Fler alternativ")} aria-expanded={mobileMenuOpen} className="md:hidden w-9 h-9 rounded-lg border border-line bg-bg flex items-center justify-center text-ink">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </button>
          </div>
        {mobileMenuOpen && (
          <div className="md:hidden absolute top-full right-3.5 mt-1.5 w-[230px] bg-surface border border-line rounded-xl shadow-[0_12px_30px_rgba(0,0,0,0.14)] p-1.5 z-50">
            <Link href={demo ? "/" : "/dashboard"} onClick={() => setMobileMenuOpen(false)} className="flex w-full items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-semibold text-ink text-left">
              {demo ? t("Till YourCoSite") : t("Tillbaka till kundzonen")}
            </Link>
            <div className="h-px bg-line my-1.5" />
            {([
              [t("Sidor"), () => setPanel("pages")],
              [t("Design"), () => setPanel("design")],
              [t("Nyheter"), () => setPanel("news")],
              [t("Kampanjer"), () => setPanel("campaigns")],
              ...(demo ? [] : [[t("Bokningar"), () => setPanel("bookings")] as [string, () => void]]),
              [t("Förbättra"), () => setPanel("improve")],
              ...(demo ? [] : [[t("Inställningar"), () => setPanel("settings")] as [string, () => void]]),
              [t("Guide"), () => { setPanel(null); setTourOpen(true); }],
            ] as [string, () => void][]).map(([label, fn]) => (
              <button key={label} type="button" onClick={() => { setMobileMenuOpen(false); fn(); }} className="flex w-full items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-semibold text-ink text-left">
                {label}
              </button>
            ))}
            {(demo ? [] : [
              [t("Förhandsgranska"), "/forhandsgranska"],
            ] as [string, string][]).map(([label, href]) => (
              <Link key={href} href={`${href}${site ? `?site=${site.id}` : ""}`} onClick={() => setMobileMenuOpen(false)} className="flex w-full items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-semibold text-ink text-left">
                {label}
              </Link>
            ))}
            <div className="h-px bg-line my-1.5" />
            <div className="px-3 py-2 text-[12.5px] text-ink-dim leading-relaxed">
              {demo ? <Link href="/skapa-konto" className="font-semibold underline">{t("Skapa din egen sajt")}</Link> : (
                <button type="button" onClick={() => { setMobileMenuOpen(false); setPublishOpen(true); }} className="font-semibold underline">
                  {site?.status === "live" ? t("Publicerad") : t("Publicera")}
                </button>
              )}
            </div>
          </div>
        )}
        </div>

        {unpublished && (
          <div className="flex-shrink-0 bg-[#FEF3C7] border-b border-[#F3D98B] text-[#7C4A03] px-3.5 md:px-5 py-2 flex items-center gap-3 flex-wrap text-[13px]" role="status">
            <span className="w-2 h-2 rounded-full bg-[#D97706] flex-shrink-0" />
            <span className="font-semibold">{t("Du har ändringar som inte är publicerade än.")}</span>
            <span className="hidden md:inline">{t("Besökarna ser fortfarande den förra versionen.")}</span>
            {draftError && <span className="text-red-700">{draftError}</span>}
            <span className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => draftAction("discard")} disabled={!!draftBusy} className="font-semibold underline disabled:opacity-60">
                {draftBusy === "discard" ? t("Kastar …") : t("Kasta ändringarna")}
              </button>
              <button type="button" data-tour="publish-changes" onClick={() => draftAction("publish")} disabled={!!draftBusy} className="font-semibold bg-[#7C4A03] text-white rounded-lg px-3.5 py-1.5 disabled:opacity-60">
                {draftBusy === "publish" ? t("Publicerar …") : t("Publicera ändringar")}
              </button>
            </span>
          </div>
        )}

        <div className="flex-1 min-h-0 relative">
          {loadError && (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="bg-white rounded-2xl p-10 text-center text-ink-dim text-[14.5px] max-w-[420px]">
                {loadError}{" "}
                <Link href="/onboarding/1" className="font-semibold underline">
                  {t("Gå till onboardingen")}
                </Link>
              </div>
            </div>
          )}
          {!loadError && !content && (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="bg-white rounded-2xl p-10 text-center text-ink-dim text-[14.5px]">{t("Hämtar din sajt …")}</div>
            </div>
          )}

          {content && (
            <div className="absolute inset-0 flex justify-center p-2.5 md:p-5">
              <div className={`h-full bg-white rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.12)] overflow-hidden flex flex-col ${device === "mobile" ? "w-[390px] max-w-full" : "w-full max-w-[1500px]"}`} style={device === "desktop" && zoom < 1 ? { width: `${zoom * 100}%` } : undefined}>
                <div className="h-[34px] bg-[#F1EFE9] flex items-center gap-1.5 px-3.5 flex-shrink-0">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#E4635A]" />
                  <div className="w-2.5 h-2.5 rounded-full bg-[#E8B14A]" />
                  <div className="w-2.5 h-2.5 rounded-full bg-[#58C36C]" />
                  <div className="flex-1 text-center text-[11.5px] text-ink-dim truncate px-2">
                    {siteAddr || `${site?.name?.toLowerCase().replace(/\s+/g, "")}.yourcosite.com`}{activePath !== "/" ? activePath : ""}
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto relative" onClick={() => panel && setPanel(null)}>
                  {sending && (
                    <div className="absolute inset-0 bg-white/40 z-40 flex items-start justify-center pt-10 pointer-events-none">
                      <div className="bg-ink text-white text-[12.5px] font-semibold pl-2 pr-4 py-1.5 rounded-full shadow-lg flex items-center gap-2">
                        <Millie active size={26} />
                        <div className="w-[230px]">
                          <div className="truncate">{thinkingPhrase}</div>
                          <div className="mt-1.5 h-1 w-full rounded-full bg-white/25 overflow-hidden">
                            <div className="h-full bg-white rounded-full transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  {activeView && (
                    <div className="sticky top-0 z-30 bg-ink text-white text-[12.5px] px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                      <span>{languageStatus(content!, translations[activeView]) === "done" ? t("Du tittar på den översatta sajten. Byt till huvudspråket för att redigera.") : t("Några texter har ändrats sedan översättningen. Uppdatera för att få med dem.")}</span>
                      <button type="button" onClick={() => setPanel("settings")} className="font-semibold underline">{t("Språkinställningar")}</button>
                      <button type="button" onClick={() => setViewLang(null)} className="font-semibold underline">{t("Tillbaka till redigering")}</button>
                    </div>
                  )}
                  <div ref={zoomHostRef} data-tour="preview">
                  <div style={device === "desktop" && zoom < 1 ? ({ zoom, width: zoomHostW ? zoomHostW / zoom : undefined } as React.CSSProperties) : undefined}>
                  <FieldEditContext.Provider value={fieldEditValue}>
                    <MemoSitePreview
                      bookingPreviewSiteId={site?.id}
                      content={viewContent!}
                      siteName={site?.name}
                      lang={activeView ?? site?.language}
                      languageLinks={previewLanguageLinks}
                      currency={site?.currency}
                      activePath={activePath}
                      onNavigate={onPreviewNavigate}
                      privacyPolicyMode={site?.privacy_policy_mode}
                      privacyPolicyFileUrl={site?.privacy_policy_file_url}
                      privacyPolicyText={site?.privacy_policy_text}
                      newsArticles={newsArticles}
                      editable={!activeView}
                      selectedImageKey={selection?.target === "image" ? selection.key : null}
                      onSelectImage={onPreviewSelectImage}
                      selectedSectionKey={selection?.target === "section" ? selection.key : null}
                      onSelectSection={onPreviewSelectSection}
                      selectedFieldKey={selection?.target === "field" ? selection.key : null}
                      onSelectField={onPreviewSelectField}
                    />
                  </FieldEditContext.Provider>
                  </div>
                  </div>
                  <div className="h-40" />
                </div>
              </div>
            </div>
          )}

          {/* Sidopanel: Design eller Inställningar */}
          {panel && content && (
            <div className={`absolute left-0 top-0 bottom-0 w-full ${wide ? "md:w-[460px]" : "md:w-[360px]"} bg-[#F7F5F2] shadow-[12px_0_40px_rgba(0,0,0,0.18)] z-40`}>
              {panel === "pages" && (
                <PanelFrame title={t("Sidor")} subtitle={t("Sidorna på sajten och i vilken ordning de ligger i menyn.")} onClose={() => setPanel(null)}>
                  <PagesManager
                    key={site?.id}
                    siteId={site?.id}
                    embedded
                    onContentChange={(c) => {
                      setContent(c);
                      setActivePath((p) => (c.pages.some((x) => x.path === p) ? p : "/"));
                    }}
                    onOpenPage={(path) => { setActivePath(path); setPanel(null); }}
                  />
                </PanelFrame>
              )}
              {panel === "improve" && (
                <PanelFrame title={t("Förbättra")} subtitle={t("Tips för att synas bättre på Google, baserat på din sajt.")} onClose={() => setPanel(null)}>
                  <ImproveManager
                    embedded
                    content={content}
                    news={newsArticles}
                    extraLanguages={extraLangs.length}
                    onAsk={(ask) => { setDraft(ask.slice(0, 400)); setPanel(null); setTimeout(() => draftInputRef.current?.focus(), 50); }}
                  />
                </PanelFrame>
              )}
              {panel === "news" && site && (
                <PanelFrame title={t("Nyheter")} subtitle={t("Skriv och publicera nyheter. En publicerad nyhet syns genast i nyhetslistan på sajten.")} onClose={() => setPanel(null)}>
                  <NewsPanel key={site.id} siteId={site.id} />
                </PanelFrame>
              )}
              {panel === "campaigns" && (
                <PanelFrame title={t("Kampanjer")} subtitle={t("Toppremsor, textband och rutor som du schemalägger själv. Texterna ändrar du här.")} onClose={() => setPanel(null)}>
                  <CampaignPanel
                    key={site?.id}
                    siteId={site?.id}
                    campaigns={content.campaigns ?? []}
                    pages={content.pages.map((p) => ({ path: p.path, label: p.label }))}
                    onSaved={(next) => { setUndoStack((st) => [...st.slice(-9), content]); setContent(next); }}
                    content={content}
                    siteName={site?.name ?? undefined}
                    onPageCreated={(next, page) => { setUndoStack((st) => [...st.slice(-9), content]); setContent(next); setActivePath(page.path); setPanel(null); }}
                  />
                </PanelFrame>
              )}
              {panel === "bookings" && site && (
                <PanelFrame title={t("Bokningar")} subtitle={t("Bokningar, paket och tider. Besökarna bokar via bokningssektionen på sajten.")} onClose={() => setPanel(null)}>
                  <BookingClient key={site.id} siteId={site.id} />
                </PanelFrame>
              )}
              {panel === "design" && <DesignPanel hasLanguages={extraLangs.length > 0} content={content} busy={savingTheme} onChange={saveTheme} onClose={() => setPanel(null)} />}
              {panel === "settings" && (
                <SettingsPanel
                  siteId={site?.id}
                  gaMeasurementId={content.gaMeasurementId}
                  metaPixelId={content.metaPixelId}
                  shareImageUrl={content.shareImageUrl}
                  faviconUrl={content.faviconUrl}
                  shareTitle={(content.pages.find((p) => p.path === "/") ?? content.pages[0])?.seoTitle}
                  shareDescription={(content.pages.find((p) => p.path === "/") ?? content.pages[0])?.seoDescription}
                  onTextSaved={(v) => setContent((c) => {
                    if (!c) return c;
                    const idx = Math.max(0, c.pages.findIndex((p) => p.path === "/"));
                    return { ...c, pages: c.pages.map((p, i) => (i === idx ? { ...p, seoTitle: v.title, seoDescription: v.description } : p)) };
                  })}
                  onMetaSaved={(values) => setContent((c) => (c ? { ...c, shareImageUrl: values.shareImageUrl, faviconUrl: values.faviconUrl } : c))}
                  onSaved={(values) => setContent((c) => (c ? { ...c, gaMeasurementId: values.gaMeasurementId, metaPixelId: values.metaPixelId } : c))}
                  onDirtyChange={(d) => { settingsDirtyRef.current = d; }}
                  onClose={() => setPanel(null)}
                >
                  <LanguageSection
                    siteId={site?.id}
                    baseLang={baseLang}
                    content={content}
                    translations={translations}
                    onChanged={(tr) => setSite((prev) => (prev ? { ...prev, translations: tr } : prev))}
                    onView={setViewLang}
                  />
                </SettingsPanel>
              )}
            </div>
          )}

          {publishOpen && site && !demo && (
            <PublishModal
              siteId={site.id}
              status={site.status}
              publishMode={site.publish_mode === "draft" ? "draft" : "direct"}
              hasUnpublished={unpublished}
              onPublishMode={(m, live) => setSite((prev) => (prev ? { ...prev, publish_mode: m, live_content: live } : prev))}
              onStatus={(st) => setSite((prev) => (prev ? { ...prev, status: st } : prev))}
              onAddress={(a) => setSite((prev) => (prev ? { ...prev, custom_domain: a.custom_domain, custom_domain_status: a.status, ...(a.slug ? { slug: a.slug } : {}) } : prev))}
              onClose={() => setPublishOpen(false)}
            />
          )}

          {addonOpen && (
            <div className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-4" onClick={() => { setAddonOpen(false); setAddonLimitHit(false); }}>
              <div className="bg-surface rounded-2xl p-6 w-full max-w-[420px] shadow-xl" onClick={(e) => e.stopPropagation()}>
                <div className="font-semibold text-[18px] mb-1.5">{addonLimitHit ? t("Dina ändringar är slut för den här månaden") : t("Fler ändringar")}</div>
                {addonLimitHit && (
                  <p className="text-[13.5px] mb-3">{t("Din senaste begäran gjordes inte. Lägg till fler ändringar för att fortsätta direkt, annars nollställs räknaren när en ny månad börjar.")}</p>
                )}
                {usage && (
                  <p className="text-[13.5px] text-ink-dim mb-4">
                    {t("Du har använt {used} av {limit} ändringar den här månaden. De nollställs när en ny månad börjar.", { used: usage.used, limit: usage.limit })}
                  </p>
                )}
                <p className="text-[12.5px] text-ink-dim mb-4">{t("En ändring är något Millie gör åt dig. Ändrar du en text själv i redigeraren räknas det inte.")}</p>
                <div className="border border-line rounded-xl p-4 flex items-center justify-between gap-4 mb-4">
                  <div>
                    <div className="font-semibold text-[14.5px]">{t("50 extra ändringar")}</div>
                    <div className="text-[12.5px] text-ink-dim">{t("Gäller den månaden")}</div>
                  </div>
                  <div className="font-semibold whitespace-nowrap">
                    {formatMoney(currencyForLocale(locale) === "EUR" ? ADDON_PRICES.changes50.EUR : ADDON_PRICES.changes50.SEK, currencyForLocale(locale), locale)}
                  </div>
                </div>
                {addonDone ? (
                  <p className="text-[13.5px] text-ink mb-4">{addonAuto ? t("Klart! Du har fått 50 extra ändringar. Tillägget har dragits från ditt kort.") : t("Tack! Vi lägger till ändringarna och fakturerar tillägget. Du hör av oss inom ett dygn.")}</p>
                ) : (
                  <p className="text-[12.5px] text-ink-dim mb-4">{t("Betalar du med kort dras tillägget direkt, annars faktureras det tillsammans med din ordinarie faktura. Alla priser exkl. moms.")}</p>
                )}
                {addonError && <p className="text-[13px] text-red-700 mb-3">{addonError}</p>}
                <div className="flex gap-2.5 justify-end">
                  <button type="button" onClick={() => { setAddonOpen(false); setAddonLimitHit(false); }} className="text-[13.5px] font-semibold border border-line rounded-lg px-4 py-2">{t("Stäng")}</button>
                  {!addonDone && (
                    <button type="button" onClick={orderAddon} disabled={addonBusy} className="text-[13.5px] font-semibold bg-accent text-accent-ink rounded-lg px-4 py-2 disabled:opacity-60">
                      {addonBusy ? t("Skickar …") : t("Beställ 50 extra")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {versionsOpen && (
            <VersionsModal
              siteId={site?.id}
              onClose={() => setVersionsOpen(false)}
              onRestored={(restored, when) => {
                setContent(restored);
                setUndoStack([]);
                setVersionsOpen(false);
                setMessages((m) => [...m, { from: "bot", text: t("Klart, jag har återställt sajten till versionen från {time}.", { time: when }) }]);
              }}
            />
          )}
          {/* Millie: flytande fält längst ner, konversationen viks ut över sajten */}
          <div className={`${activeView ? "hidden " : ""}${panel ? "max-md:hidden " : ""}absolute -translate-x-1/2 bottom-3 md:bottom-4 z-[45] flex flex-col gap-2 ${panel ? (wide ? "left-1/2 md:left-[calc(50%+230px)] w-[min(780px,calc(100%-20px))] md:w-[min(780px,calc(100%-500px))]" : "left-1/2 md:left-[calc(50%+180px)] w-[min(780px,calc(100%-20px))] md:w-[min(780px,calc(100%-400px))]") : "left-1/2 w-[min(780px,calc(100%-20px))]"}`}>
            {millieOpen && (
              <div className="bg-white rounded-2xl border border-line shadow-[0_12px_40px_rgba(0,0,0,0.22)] flex flex-col max-h-[48vh]">
                <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line flex-shrink-0">
                  <Millie size={24} />
                  <div className="text-[13.5px] font-semibold">{t("Historik")}</div>
                  <div className="ml-auto flex items-center gap-1.5">
                    <button type="button" onClick={() => setGalleryOpen(true)} className="text-[12px] font-semibold text-ink bg-bg border border-line rounded-full px-3 py-1">
                      <span className="flex items-center gap-1.5"><YIcon name="layout" size={15} />{t("Mallar")}</span>
                    </button>
                    <button type="button" onClick={() => setVersionsOpen(true)} className="text-[12px] font-semibold text-ink bg-bg border border-line rounded-full px-3 py-1">
                      <span className="flex items-center gap-1.5"><YIcon name="history" size={15} />{t("Tidigare versioner")}</span>
                    </button>
                    {undoStack.length > 0 && (
                      <button type="button" onClick={undo} disabled={undoing || sending} className="text-[12px] font-semibold text-ink bg-bg border border-line rounded-full px-3 py-1 disabled:opacity-60">
                        <span className="flex items-center gap-1.5"><YIcon name="undo" size={15} />{undoing ? t("Ångrar …") : t("Ångra senaste ändringen")}</span>
                      </button>
                    )}
                    <button type="button" onClick={() => setMillieOpen(false)} className="text-[12px] font-semibold text-ink-dim px-2 py-1">
                      {t("Minimera")}
                    </button>
                  </div>
                </div>
                <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3.5 flex flex-col gap-3.5">
            {messages.map((m, i) => (
              <div key={i} className={`flex items-end gap-2 ${m.from === "user" ? "self-end flex-row-reverse" : "self-start"}`}>
                {m.from === "bot" && <Millie size={22} />}
                <div
                  className={`max-w-[min(520px,85%)] text-[13.5px] leading-relaxed px-3.5 py-2.5 ${
                    m.from === "user"
                      ? "bg-accent text-accent-ink rounded-[14px_14px_4px_14px]"
                      : "bg-bg rounded-[14px_14px_14px_4px]"
                  }`}
                >
                  {m.attachmentNames && m.attachmentNames.length > 0 && (
                    <div className={`text-[12px] mb-1 flex items-center gap-1 ${m.from === "user" ? "text-accent-ink/70" : "text-ink-dim"}`}>
                      📎 {m.attachmentNames.join(", ")}
                    </div>
                  )}
                  {m.text}
                  {m.chips && m.chips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {m.chips.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setDraft(c);
                            draftInputRef.current?.focus();
                          }}
                          className="text-[12px] font-semibold bg-surface border border-line rounded-full px-2.5 py-1 text-ink"
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                  {m.options && m.options.length > 0 && i === messages.length - 1 && !sending && (
                    <div className="flex flex-col gap-1.5 mt-2.5">
                      {m.options.map((o, oi) => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => send(o)}
                          className="text-left text-[12.5px] font-semibold bg-surface border border-line rounded-xl px-3 py-2 text-ink hover:border-ink flex items-center gap-3"
                        >
                          {m.optionPreviews?.[oi] && <MenuStyleThumb style={m.optionPreviews[oi]} accent={content?.theme.accentColor} />}
                          <span>{o}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {m.actions && m.actions.length > 0 && i === messages.length - 1 && !sending && (
                    <div className="flex flex-col gap-1.5 mt-2.5">
                      {m.actions.filter((a) => typeof a.run === "function").map((a) => (
                        <button
                          key={a.label}
                          type="button"
                          disabled={savingPick}
                          onClick={a.run}
                          className="text-left text-[12.5px] font-semibold bg-surface border border-line rounded-xl px-3 py-2 text-ink hover:border-ink"
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {m.buyMore && (
                    <button type="button" onClick={() => setAddonOpen(true)} className="mt-2.5 block text-[12.5px] font-semibold underline text-ink">
                      {t("Lägg till fler ändringar →")}
                    </button>
                  )}
                  {m.unsupported && (
                    <button
                      type="button"
                      onClick={() => {
                        setSupportDraft({
                          message: m.requestText ? t("Jag vill kunna: {requestText}", { requestText: m.requestText }) : "",
                          context: `Önskemål i chattredigeraren: "${m.requestText || ""}"\nMillies svar: "${m.text}"`,
                          wish: false,
                        });
                        setSupportOpen(true);
                      }}
                      className="mt-2.5 block text-[12.5px] font-semibold underline text-ink"
                    >
                      {t("Skicka önskemålet till oss →")}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="self-start flex items-end gap-2">
                <Millie active size={22} />
                <div className="bg-bg rounded-[14px_14px_14px_4px] text-[13.5px] text-ink-dim px-3.5 py-2.5 w-[min(320px,85%)]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate">{thinkingPhrase}</span>
                    <span className="text-[12px] font-semibold tabular-nums w-9 text-right flex-shrink-0">{Math.round(progress * 100)}%</span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-line overflow-hidden">
                    <div className="h-full bg-accent rounded-full transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                  </div>
                </div>
              </div>
            )}
                </div>
              </div>
            )}
            <div className="bg-white rounded-2xl border border-line shadow-[0_12px_40px_rgba(0,0,0,0.22)] p-2.5">
              {!millieOpen && (sending || barText) && (
                <div className="flex items-center justify-between gap-3 px-1.5 pb-2 mb-2 border-b border-line text-[13px]">
                  {sending ? (
                    // Medan Millie jobbar: samma rad visar vad hon gör och hur långt hon kommit.
                    <span className="min-w-0 flex-1 flex items-center gap-2.5" aria-live="polite">
                      <Millie active size={20} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-3 text-ink-dim">
                          <span className="truncate">{thinkingPhrase}</span>
                          <span className="text-[12px] font-semibold tabular-nums flex-shrink-0">{Math.round(progress * 100)}%</span>
                        </span>
                        <span className="mt-1.5 block h-1.5 rounded-full bg-line overflow-hidden">
                          <span className="block h-full bg-accent rounded-full transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                        </span>
                      </span>
                    </span>
                  ) : barText ? (
                  // Långa svar kortas till två rader — klick fäller ut hela texten.
                  <span
                    className={`min-w-0 ${barExpanded ? "max-h-[40vh] overflow-y-auto" : "line-clamp-2"} ${barText.length > 110 ? "cursor-pointer" : ""}`}
                    onClick={() => barText.length > 110 && setBarExpanded((v) => !v)}
                    title={barText.length > 110 ? (barExpanded ? t("Visa mindre") : t("Visa hela svaret")) : undefined}
                  >
                    <b>Millie:</b> {barText}
                    {barText.length > 110 && <span className="text-ink-dim font-semibold"> {barExpanded ? t("Visa mindre") : t("Visa mer")}</span>}
                  </span>
                  ) : null}
                </div>
              )}
              {attachError && <p className="text-[12px] text-red-600 mb-2">{attachError}</p>}
              <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                {selection && content && (
                  <>
<span className="text-[12px] font-semibold rounded-full pl-2.5 pr-1.5 py-1 bg-accent-soft border border-line max-w-[260px] flex items-center gap-1.5">
                      <YIcon name={selection.target === "image" ? "image" : selection.target === "field" ? "pencil" : "section"} size={15} />
                      <span className="truncate">{capFirst(selection.label)}</span>
                      <button type="button" onClick={() => setSelection(null)} aria-label={t("Ta bort markeringen")} className="text-ink-dim text-[14px] font-bold leading-none px-0.5">×</button>
                    </span>
                                      </>
                )}
                {dockMenu && (
                  <button
                    type="button"
                    onClick={() => setDockMenu(null)}
                    aria-label={t("Minimera")}
                    title={t("Minimera rutan")}
                    className="ml-auto flex items-center gap-1 text-[12px] font-semibold text-ink border border-line rounded-full px-2.5 py-1 bg-bg hover:border-ink"
                  >
                    {t("Minimera")}
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="6 9 12 15 18 9" /></svg>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mb-2" role="toolbar" aria-label={t("Verktyg")}>
                <input ref={replaceFileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => void replaceImageWithFile(e.target.files?.[0])} />
                <button type="button" data-tour="chat-mallar" onClick={() => setGalleryOpen(true)} className="text-[12px] font-semibold rounded-full px-3 py-1 border border-line bg-accent text-accent-ink flex items-center gap-1.5"><YIcon name="layout" size={14} />{t("Mallar")}</button>
                {selection && content && (
                  <button type="button" aria-expanded={dockMenu === "edit"} onClick={() => { setDockMenu((m) => (m === "edit" ? null : "edit")); editPin.dismiss(); }} className={`relative text-[12px] font-semibold rounded-full px-3 py-1 border border-line flex items-center gap-1 ${dockMenu === "edit" ? "bg-accent text-accent-ink" : "bg-bg text-ink"}`}>
                    {t("Redigera")} <span aria-hidden>▾</span>
                    <NewPin id="field-tools-2026-12" show={editPin.show} onDismiss={editPin.dismiss} />
                  </button>
                )}
                <button type="button" data-tour="chat-forslag" aria-expanded={dockMenu === "tips"} onClick={() => setDockMenu((m) => (m === "tips" ? null : "tips"))} className={`text-[12px] font-semibold rounded-full px-3 py-1 border border-line flex items-center gap-1 ${dockMenu === "tips" ? "bg-accent text-accent-ink" : "bg-bg text-ink"}`}>
                  {t("Förslag")} <span aria-hidden>▾</span>
                </button>
                <button type="button" aria-pressed={millieOpen} onClick={() => setMillieOpen((v) => !v)} className={`text-[12px] font-semibold rounded-full px-3 py-1 border border-line flex items-center gap-1.5 ${millieOpen ? "bg-accent text-accent-ink" : "bg-bg text-ink"}`}><YIcon name="history" size={14} />{t("Historik")}</button>
                <button type="button" onClick={undo} disabled={undoStack.length === 0 || undoing || sending} className="ml-auto text-[12px] font-semibold text-[#3B5300] disabled:opacity-40 flex items-center gap-1.5">
                  <YIcon name="undo" size={15} />
                  {undoing ? t("Ångrar …") : t("Ångra")}
                </button>
              </div>
              {dockMenu && (
                <div
                  className="mb-2 max-h-[42vh] overflow-y-auto rounded-xl border border-line bg-surface p-2.5 grid gap-3"
                  onClick={(e) => { if ((e.target as HTMLElement).closest("button")) setDockMenu(null); }}
                >
                  {dockMenu === "edit" && selection && content && (
                    <>
{(selection.target === "image" || canAddGalleryImages || !!selectedSectionImage) && (
<div className="grid gap-1.5">
<div className="text-[10.5px] tracking-wider uppercase font-semibold text-ink-dim">{t("Bilden")}</div>
<div className="flex flex-wrap gap-1.5">
{(selectedSectionImage || (selection.target === "image" && !!selectedImageUrl && selectedGalleryIndex === null)) && (
                  <button type="button" onClick={() => replaceFileRef.current?.click()} disabled={sending || galleryBusy || savingPick} className={dockBtn}>
                    <YIcon name="image" size={15} />{t("Byt bild")}
                  </button>
                )}
{selection.target === "image" && selectedImageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageEditorOpen(true)}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="crop" size={15} />{t("Redigera bild")}
                  </button>
                )}
{selection.target === "image" && selectedImageUrl && (
                  <button type="button" onClick={() => { if (selection?.target === "image") startFocus(selection); }} disabled={sending} className={dockBtn}>
                    <YIcon name="crop" size={15} />{t("Justera beskärning")}
                  </button>
                )}
{canAddGalleryImages && (
                  <>
                    <input
                      ref={galleryFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      className="hidden"
                      onChange={(e) => addGalleryImages(Array.from(e.target.files || []))}
                    />
                    <button
                      type="button"
                      onClick={() => galleryFileRef.current?.click()}
                      disabled={sending || galleryBusy || savingPick}
                      className={dockBtn}
                    >
                      <YIcon name="plus" size={15} />{galleryBusy || savingPick ? t("Laddar upp …") : t("Lägg till bilder")}
                    </button>
                  </>
                )}
{selectedSectionImage && (
                  <button type="button" onClick={() => { if (selection && selection.target !== "image") startFocus({ pagePath: selection.pagePath, sectionId: selection.sectionId, kind: "hero" }); }} disabled={sending} className={dockBtn}>
                    <YIcon name="crop" size={15} />{t("Justera beskärning")}
                  </button>
                )}
                {selection.target === "image" && !selectedImageUrl && (
                <span className="text-[11.5px] text-ink-dim flex-shrink-0">{t("Ingen bild att redigera ännu")}</span>
              )}
              </div>
</div>
)}
{(canEditEmbed || canEditMenu || canEditFixtures || canEditTeam) && (
<div className="grid gap-1.5">
<div className="text-[10.5px] tracking-wider uppercase font-semibold text-ink-dim">{t("Texten och rutorna")}</div>
<div className="flex flex-wrap gap-1.5">
{canEditEmbed && (
                  <button
                    type="button"
                    onClick={openEmbedEditor}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="code" size={15} />{t("Klistra in kod")}
                  </button>
                )}
{canEditMenu && (
                  <button
                    type="button"
                    onClick={openMenuEditor}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="plate" size={15} />{t("Redigera meny")}
                  </button>
                )}
{canEditFixtures && (
                  <button
                    type="button"
                    onClick={openFixturesEditor}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="ball" size={15} />{t("Redigera matcher")}
                  </button>
                )}
{canEditTeam && (
                  <button
                    type="button"
                    onClick={openTeamEditor}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="people" size={15} />{t("Redigera personer")}
                  </button>
                )}
</div>
</div>
)}
{(canPickButtonStyle || canSpacing || canPickLayout || canPickIcon) && (
<div className="grid gap-1.5">
<div className="text-[10.5px] tracking-wider uppercase font-semibold text-ink-dim">{t("Utseende")}</div>
<div className="flex flex-wrap gap-1.5">
{canPickButtonStyle && (
                  <button
                    type="button"
                    onClick={() => setButtonStyleOpen(true)}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="button" size={15} />{t("Byt knappstil")}
                  </button>
                )}
{canSpacing && (
                  <button type="button" onClick={() => setSectionColorOpen(true)} disabled={sending || savingPick} className={dockBtn}>
                    <YIcon name="design" size={15} />{t("Bakgrundsfärg")}
                  </button>
                )}
{canSpacing && (
                  <>
                    <button type="button" onClick={() => saveSpacing("more")} disabled={sending || savingPick} className={dockBtn}>
                      <YIcon name="layout" size={15} />{t("Mer luft")}
                    </button>
                    <button type="button" onClick={() => saveSpacing("less")} disabled={sending || savingPick} className={dockBtn}>
                      <YIcon name="layout" size={15} />{t("Mindre luft")}
                    </button>
                  </>
                )}
{canPickLayout && (
                  <button
                    type="button"
                    onClick={() => setLayoutPickerOpen(true)}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="layout" size={15} />{t("Byt layout")}
                  </button>
                )}
{canPickIcon && (
                  <button
                    type="button"
                    onClick={() => setIconPickerOpen(true)}
                    disabled={sending}
                    className={dockBtn}
                  >
                    <YIcon name="shapes" size={15} />{t("Byt ikon")}
                  </button>
                )}
              </div>
</div>
)}
{(selection.target !== "section" && selection.sectionId !== "__header__") && (
<div className="grid gap-1.5">
<div className="text-[10.5px] tracking-wider uppercase font-semibold text-ink-dim">{t("Sektionen")}</div>
<div className="flex flex-wrap gap-1.5">
<button
                  type="button"
                  onClick={() => setSelection({ target: "section", key: `${selection.pagePath}::section::${selection.sectionId}`, pagePath: selection.pagePath, sectionId: selection.sectionId, label: t("hela sektionen") })}
                  className={dockBtn}
                >
                  <YIcon name="sectionUp" size={15} />{t("Markera hela sektionen")}
                </button>
</div>
</div>
)}
{(googleEligible) && (
<div className="grid gap-1.5">
<div className="text-[10.5px] tracking-wider uppercase font-semibold text-ink-dim">{t("Sök")}</div>
<div className="flex flex-wrap gap-1.5">
{googleEligible && (
                      <button
                        type="button"
                        disabled={sending}
                        title={googleHit ? t("Texten innehåller redan sökordet") : undefined}
                        onClick={() => send(selection.target === "section" ? t("Optimera den markerade sektionen för Google") : t("Optimera den markerade texten för Google"))}
                        className="text-[12px] font-semibold rounded-full px-2.5 py-1 bg-accent text-accent-ink flex-shrink-0 disabled:opacity-60 flex items-center gap-1.5"
                      >
                        <YIcon name={googleHit ? "check" : "search"} size={15} accent="rgba(12,16,4,0.2)" />
                        {googleHit ? t("Innehåller sökordet") : t("Optimera för Google")}
                      </button>
                    )}
</div>
</div>
)}
                      <div className="grid gap-1.5">
                        <div className="text-[10.5px] tracking-wider uppercase font-semibold text-red-700">{t("Ta bort")}</div>
                        <div className="flex flex-wrap gap-1.5">
{selectedGalleryIndex !== null && (
                  <button
                    type="button"
                    onClick={removeGalleryImage}
                    disabled={sending || galleryBusy || savingPick}
                    className={dockBtn}
                  >
                    <YIcon name="trash" size={15} />{t("Ta bort bilden")}
                  </button>
                )}
{/* Ta bort det markerade: sektion, text, knapp/länk, ruta eller bild. Går att ångra. */}
                {(() => {
                  const del = "flex items-center gap-1.5 text-[12px] font-semibold bg-surface border border-red-300 text-red-700 rounded-full px-2.5 py-1 hover:bg-red-50 flex-shrink-0 disabled:opacity-60";
                  const busy = sending || savingPick || savingText;
                  const isItemField = selection.target === "field" && (/^(items|testimonials|quotes|faqs|questions)\.\d+\./.test(selection.field) || /^stats\.\d+$/.test(selection.field));
                  const isLinkField = selection.target === "field" && !!linkFieldFor(selection.field);
                  const run = (payload: Record<string, unknown>, ok: string, ask?: string) => {
                    if (ask && !window.confirm(ask)) return;
                    void savePick("/api/sites/remove", payload, ok);
                  };
                  if (selection.target === "section" && selection.sectionId !== "__header__") {
                    return (
                      <button type="button" disabled={busy} className={del} onClick={() => run({ mode: "section" }, t("Klart! Sektionen är borttagen. Du kan ångra med knappen om du ändrar dig."), t("Ta bort hela sektionen ”{name}”? Du kan ångra direkt efteråt.", { name: selection.label }))}>
                        <YIcon name="trash" size={15} />{t("Ta bort sektionen")}
                      </button>
                    );
                  }
                  if (selection.target === "field" && selection.sectionId !== "__header__") {
                    return (
                      <>
                        <button type="button" disabled={busy} className={del} onClick={() => run({ mode: "field", field: selection.field }, isLinkField ? t("Klart! Knappen är borttagen. Du kan ångra med knappen om du ändrar dig.") : t("Klart! Texten är borttagen. Du kan ångra med knappen om du ändrar dig."), t("Vill du verkligen ta bort {name}? Du kan ångra direkt efteråt.", { name: selection.label }))}>
                          <YIcon name="trash" size={15} />{isLinkField ? t("Ta bort knappen") : /^stats\.\d+$/.test(selection.field) ? t("Ta bort nyckeltalet") : t("Ta bort texten")}
                        </button>
                        {isItemField && !/^stats\.\d+$/.test(selection.field) && (
                          <button type="button" disabled={busy} className={del} onClick={() => run({ mode: "item", field: selection.field }, t("Klart! Rutan är borttagen. Du kan ångra med knappen om du ändrar dig."), t("Ta bort hela rutan?"))}>
                            <YIcon name="trash" size={15} />{t("Ta bort hela rutan")}
                          </button>
                        )}
                      </>
                    );
                  }
                  if (selection.target === "image" && selectedGalleryIndex === null && selectedImageUrl) {
                    return (
                      <button type="button" disabled={busy} className={del} onClick={() => run({ mode: "image", kind: selection.kind, itemIndex: selection.itemIndex }, t("Klart! Bilden är borttagen. Du kan ångra med knappen om du ändrar dig."), t("Vill du verkligen ta bort {name}? Du kan ångra direkt efteråt.", { name: selection.label }))}>
                        <YIcon name="trash" size={15} />{t("Ta bort bilden")}
                      </button>
                    );
                  }
                  return null;
                })()}
                        </div>
                      </div>
                    </>
                  )}
                  {dockMenu === "tips" && (
                    <div className="grid gap-1.5">
                      <div className="text-[10.5px] tracking-wider uppercase font-semibold text-ink-dim">
                        {!selection ? t("Sajten") : selection.target === "image" ? t("Bild") : selection.target === "field" ? t("Text") : t("Layout")}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectionChips.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setDraft(c);
                              draftInputRef.current?.focus();
                            }}
                            className="text-[12px] font-semibold bg-surface border border-line rounded-full px-2.5 py-1 text-ink"
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            {micError && (
              <div className="text-[12px] text-red-600 px-1 pb-1.5" role="status">
                {micError}
              </div>
            )}
            {attachments.length > 0 && (
              <div className="flex flex-col gap-1.5 mb-2">
                {attachments.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 bg-bg border border-line rounded-lg px-3 py-2">
                    {a.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={a.url} alt="" className="w-7 h-7 rounded object-cover flex-shrink-0" />
                    ) : (
                      <YIcon name="pages" size={18} className="text-ink-dim" />
                    )}
                    <span className="text-[12.5px] truncate flex-1">{a.name}</span>
                    {a.kind === "image" && !a.credit && (
                      <button
                        type="button"
                        onClick={() => setEditAtt(i)}
                        disabled={sending}
                        className="text-[12px] font-semibold bg-surface border border-line rounded-full px-2.5 py-1 text-ink flex-shrink-0 disabled:opacity-60 flex items-center gap-1"
                      >
                        <YIcon name="crop" size={14} />{t("Redigera")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                      aria-label={t("Ta bort bilagan")}
                      className="text-[13px] text-ink-dim font-bold flex-shrink-0 px-1"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2.5 bg-bg border border-line rounded-xl py-1.5 pl-2 pr-1.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,.txt,.md,text/plain,text/markdown,.pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) handleFiles(Array.from(e.target.files));
                  e.target.value = "";
                }}
              />
              <div className="relative flex-shrink-0">
                              <button
                  type="button"
                  onClick={() => setAttachMenuOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={attachMenuOpen}
                  disabled={sending || attaching || !content}
                  aria-label={t("Bifoga filer")}
                  title={t("Bifoga en eller flera bilder/textdokument — t.ex. flera bilder på en gång till ett bildgalleri")}
                  className="w-[30px] h-[30px] rounded-[8px] flex items-center justify-center flex-shrink-0 text-ink-dim disabled:opacity-60 mb-[1px]"
                >
                  {attaching ? (
                    <span className="text-[11px]">…</span>
                  ) : (
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21.44 11.05l-9.19 9.19a5 5 0 01-7.07-7.07l9.19-9.19a3.5 3.5 0 014.95 4.95l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                    </svg>
                  )}
                </button>
                {attachMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setAttachMenuOpen(false)} />
                    <div role="menu" className="absolute bottom-full left-0 mb-2 z-40 w-[230px] bg-surface border border-line rounded-xl shadow-lg p-1.5 flex flex-col">
                      <button type="button" role="menuitem" onClick={() => { setAttachMenuOpen(false); fileInputRef.current?.click(); }} className="text-left text-[13.5px] px-3 py-2 rounded-lg hover:bg-bg">
                        <span className="flex items-center gap-2.5"><YIcon name="upload" size={17} />{t("Ladda upp")}</span>
                      </button>
                      <button type="button" role="menuitem" onClick={() => { setAttachMenuOpen(false); setMyImagesOpen(true); }} className="text-left text-[13.5px] px-3 py-2 rounded-lg hover:bg-bg">
                        <span className="flex items-center gap-2.5"><YIcon name="folder" size={17} />{t("Mina bilder")}</span>
                      </button>
                      <button type="button" role="menuitem" onClick={() => { setAttachMenuOpen(false); setStockOpen(true); }} className="text-left text-[13.5px] px-3 py-2 rounded-lg hover:bg-bg">
                        <span className="flex items-center gap-2.5"><YIcon name="image" size={17} />{t("Stockbilder")}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
              {micSupported && (
                <button
                  type="button"
                  onClick={toggleListening}
                  disabled={sending || attaching || !content}
                  aria-label={listening ? t("Sluta lyssna") : t("Prata in meddelandet")}
                  aria-pressed={listening}
                  title={listening ? t("Tryck för att sluta lyssna") : t("Prata in ditt meddelande ({språk})", { språk: LOCALE_NAMES[locale] })}
                  className={`w-[30px] h-[30px] rounded-[8px] flex items-center justify-center flex-shrink-0 disabled:opacity-60 mb-[1px] ${
                    listening ? "bg-red-500 text-white animate-pulse" : "text-ink-dim"
                  }`}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="2" width="6" height="12" rx="3" />
                    <path d="M5 11a7 7 0 0014 0" />
                    <line x1="12" y1="18" x2="12" y2="22" />
                  </svg>
                </button>
              )}
              <textarea
                ref={draftInputRef}
                data-tour="chat"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  // Enter skickar, Shift+Enter gör en ny rad — precis som i
                  // de flesta chattverktyg.
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder={listening ? t("Jag lyssnar … prata på") : t("Skriv till Millie …")}
                disabled={sending || !content}
                rows={1}
                className="flex-1 text-[13.5px] bg-transparent outline-none text-ink-dim placeholder:text-ink-dim disabled:opacity-60 resize-none py-1.5 leading-[1.4] max-h-[160px] overflow-y-auto"
              />
              <button
                onClick={() => send()}
                disabled={sending || attaching || !content || (!draft.trim() && attachments.length === 0)}
                aria-label={t("Skicka")}
                className="w-[34px] h-[34px] rounded-[9px] bg-accent flex items-center justify-center flex-shrink-0 disabled:opacity-60 mb-[1px]"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#0C1004" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="19" x2="12" y2="5" />
                  <polyline points="5 12 12 5 19 12" />
                </svg>
              </button>
            </div>
            </div>
          </div>
        </div>
      </div>

            {linkEditOpen && content && (
              <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-md shadow-xl">
                  <div className="text-[14px] font-semibold mb-2">{inlineLinkText !== null ? t("Gör orden till en länk") : t("Ändra länk")}</div>
                  <div className="text-[12px] text-ink-dim mb-2 truncate">{inlineLinkText !== null ? `”${inlineLinkText}”` : selection?.label}</div>
                  <select
                    value={linkChoice}
                    onChange={(e) => setLinkChoice(e.target.value)}
                    className="w-full bg-bg border border-line rounded-lg p-2 text-[14px]"
                  >
                    <option value="">{inlineLinkText !== null ? t("Välj vart länken ska leda …") : selection?.target === "field" && selection.sectionId === HEADER_SECTION_ID ? t("Automatisk sida (bokning eller kontakt)") : t("Ingen länk")}</option>
                    {content.pages.map((p) => (
                      <option key={p.path} value={p.path}>{rich(t, "Sidan “{v1}”", {}, { v1: p.label })}</option>
                    ))}
                    <option value="__egen">{t("Egen webbadress …")}</option>
                    <option value="__doc">{t("Dokument (PDF, Word, Excel …)")}</option>
                  </select>
                  {linkChoice === "__doc" && (
                    <div className="mt-2">
                      {linkDocUrl && (
                        <div className="text-[13px] mb-1.5 flex items-center gap-2">
                          <YIcon name="pages" size={16} />
                          <span className="truncate">{linkDocName}</span>
                        </div>
                      )}
                      <label className="inline-block text-[13px] font-semibold border border-line rounded-full px-3.5 py-1.5 cursor-pointer bg-bg">
                        {linkDocBusy ? t("Laddar upp …") : linkDocUrl ? t("Byt dokument") : t("Välj dokument att ladda upp")}
                        <input
                          type="file"
                          className="hidden"
                          disabled={linkDocBusy}
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) uploadLinkDoc(f);
                          }}
                        />
                      </label>
                      <div className="text-[11.5px] text-ink-dim mt-1">{t("Max 10 MB. Besökaren kan öppna eller ladda ner filen.")}</div>
                      {linkDocError && <div className="text-[12px] text-red-600 mt-1">{linkDocError}</div>}
                    </div>
                  )}
                  {linkChoice === "__egen" && (
                    <input
                      value={linkCustom}
                      onChange={(e) => setLinkCustom(e.target.value)}
                      placeholder="https://"
                      className="w-full mt-2 bg-bg border border-line rounded-lg p-2 text-[14px] outline-none"
                    />
                  )}
                  {inlineLinkText !== null && linkDocError && linkChoice !== "__doc" && <div className="text-[12px] text-red-600 mt-1.5">{linkDocError}</div>}
                  {linkChoice !== "" && inlineLinkText === null && (
                    <div className="mt-3">
                      <div className="text-[12px] font-semibold text-ink-dim mb-1.5">{t("Hur ska länken öppnas?")}</div>
                      <label className="flex items-center gap-2 text-[13.5px] py-1 cursor-pointer">
                        {rich(t, "{input}I samma fönster", {}, { input: <input type="radio" name="linkTarget" checked={!linkNewTab} onChange={() => setLinkNewTab(false)} /> })}</label>
                      <label className="flex items-center gap-2 text-[13.5px] py-1 cursor-pointer">
                        {rich(t, "{input}I ett nytt fönster", {}, { input: <input type="radio" name="linkTarget" checked={linkNewTab} onChange={() => setLinkNewTab(true)} /> })}</label>
                    </div>
                  )}
                  <div className="flex justify-end gap-2 mt-3">
                    <button type="button" onClick={() => setLinkEditOpen(false)} disabled={savingText} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Avbryt")}
                    </button>
                    <button type="button" onClick={saveLink} disabled={savingText || linkDocBusy} className="text-[13px] font-semibold bg-accent text-accent-ink px-3 py-1.5 rounded-full disabled:opacity-60">
                      {savingText ? t("Sparar …") : t("Spara")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {iconPickerOpen && canPickIcon && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-md shadow-xl max-h-[85vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Välj ikon")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">{t("Klicka på en ikon för att använda den i rutan.")}</div>
                  <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 overflow-y-auto pr-1">
                    {GRID_ICON_IDS.map((id) => (
                      <button
                        key={id}
                        type="button"
                        disabled={savingPick}
                        onClick={() => saveIcon(id)}
                        aria-label={id}
                        className={`aspect-square rounded-xl border flex items-center justify-center disabled:opacity-60 ${id === pickedIconId ? "border-accent bg-accent-soft" : "border-line hover:bg-bg"}`}
                      >
                        <GridIcon id={id} size={24} color="currentColor" />
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-between gap-2 mt-3">
                    <button type="button" onClick={() => saveIcon(null)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Välj automatiskt")}
                    </button>
                    <button type="button" onClick={() => setIconPickerOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Avbryt")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {menuOpen && canEditMenu && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-3" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-2xl shadow-xl max-h-[92vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Meny")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">{t("Lägg till kategorier och rätter. Bara namnet krävs på en rätt. Pris skriver du som text, till exempel 165 kr.")}</div>
                  <div className="overflow-y-auto pr-1 flex flex-col gap-4">
                    {menuDraft.map((c, ci) => (
                      <div key={c.key} className="border border-line rounded-xl p-3">
                        <div className="flex gap-2 items-start">
                          <div className="flex-1 min-w-0 grid gap-2">
                            <input value={c.name} onChange={(e) => patchMenuCat(c.key, { name: e.target.value })} maxLength={80} placeholder={t("Kategori (t.ex. Förrätter)")} aria-label={t("Kategori (t.ex. Förrätter)")} className="bg-bg border border-line rounded-lg p-2 text-[14px] font-semibold outline-none min-w-0" />
                            <input value={c.description} onChange={(e) => patchMenuCat(c.key, { description: e.target.value })} maxLength={300} placeholder={t("Text under kategorin (valfritt)")} aria-label={t("Text under kategorin (valfritt)")} className="bg-bg border border-line rounded-lg p-2 text-[13px] outline-none min-w-0" />
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <button type="button" onClick={() => setMenuDraft((cs) => moveIn(cs, ci, -1))} disabled={ci === 0} aria-label={t("Flytta upp")} className="w-7 h-7 rounded-full border border-line text-[13px] disabled:opacity-30">↑</button>
                            <button type="button" onClick={() => setMenuDraft((cs) => moveIn(cs, ci, 1))} disabled={ci === menuDraft.length - 1} aria-label={t("Flytta ner")} className="w-7 h-7 rounded-full border border-line text-[13px] disabled:opacity-30">↓</button>
                            <button type="button" onClick={() => setMenuDraft((cs) => cs.filter((x) => x.key !== c.key))} aria-label={t("Ta bort kategorin")} className="w-7 h-7 rounded-full border border-line text-[13px]">🗑</button>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 mt-3">
                          {c.items.map((it, ii) => (
                            <div key={it.key} className="rounded-lg bg-bg p-2 flex gap-2 items-start">
                              <div className="flex-1 min-w-0 grid gap-1.5">
                                <div className="flex gap-1.5">
                                  <input value={it.name} onChange={(e) => patchMenuItem(c.key, it.key, { name: e.target.value })} maxLength={120} placeholder={t("Rätt")} aria-label={t("Rätt")} className="flex-1 min-w-0 bg-surface border border-line rounded-md p-1.5 text-[13.5px] outline-none" />
                                  <input value={it.price} onChange={(e) => patchMenuItem(c.key, it.key, { price: e.target.value })} maxLength={40} placeholder={t("Pris")} aria-label={t("Pris")} className="w-24 bg-surface border border-line rounded-md p-1.5 text-[13.5px] outline-none" />
                                </div>
                                <input value={it.description} onChange={(e) => patchMenuItem(c.key, it.key, { description: e.target.value })} maxLength={400} placeholder={t("Beskrivning (valfritt)")} aria-label={t("Beskrivning (valfritt)")} className="bg-surface border border-line rounded-md p-1.5 text-[12.5px] outline-none min-w-0" />
                                <div className="flex flex-wrap gap-1.5">
                                  {MENU_TAGS.map((tg) => {
                                    const on = it.tags.includes(tg);
                                    return (
                                      <button
                                        key={tg}
                                        type="button"
                                        aria-pressed={on}
                                        title={tg === "v" ? t("Vegetarisk") : tg === "vg" ? t("Vegansk") : tg === "gf" ? t("Glutenfri") : tg === "lf" ? t("Laktosfri") : t("Stark")}
                                        onClick={() => patchMenuItem(c.key, it.key, { tags: on ? it.tags.filter((x) => x !== tg) : [...it.tags, tg] })}
                                        className={`text-[11px] font-bold rounded-full px-2 py-0.5 border ${on ? "bg-accent text-accent-ink border-accent" : "border-line text-ink-dim"}`}
                                      >
                                        {tg === "hot" ? "🌶" : tg.toUpperCase()}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <div className="flex flex-col gap-1 flex-shrink-0">
                                <button type="button" onClick={() => patchMenuCat(c.key, { items: moveIn(c.items, ii, -1) })} disabled={ii === 0} aria-label={t("Flytta upp")} className="w-6 h-6 rounded-full border border-line text-[12px] disabled:opacity-30">↑</button>
                                <button type="button" onClick={() => patchMenuCat(c.key, { items: moveIn(c.items, ii, 1) })} disabled={ii === c.items.length - 1} aria-label={t("Flytta ner")} className="w-6 h-6 rounded-full border border-line text-[12px] disabled:opacity-30">↓</button>
                                <button type="button" onClick={() => patchMenuCat(c.key, { items: c.items.filter((x) => x.key !== it.key) })} aria-label={t("Ta bort rätten")} className="w-6 h-6 rounded-full border border-line text-[12px]">🗑</button>
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => patchMenuCat(c.key, { items: [...c.items, newMenuItem()] })}
                            disabled={c.items.length >= MAX_MENU_ITEMS}
                            className="text-[12.5px] font-semibold border border-dashed border-line rounded-lg py-1.5 disabled:opacity-40"
                          >
                            <span className="inline-flex items-center gap-1.5"><YIcon name="plus" size={15} />{t("Lägg till rätt")}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setMenuDraft((cs) => [...cs, newMenuCat()])}
                      disabled={menuDraft.length >= MAX_MENU_CATEGORIES}
                      className="text-[13px] font-semibold border border-dashed border-line rounded-xl py-2 disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5"><YIcon name="plus" size={15} />{t("Lägg till kategori")}</span>
                    </button>
                    <label className="block">
                      <span className="block text-[11.5px] font-semibold text-ink-dim mb-1">{t("Text längst ned, till exempel om allergier (valfritt)")}</span>
                      <textarea value={menuNote} onChange={(e) => setMenuNote(e.target.value)} rows={2} maxLength={500} className="w-full bg-bg border border-line rounded-lg p-2 text-[13px] outline-none resize-y" />
                    </label>
                  </div>
                  {menuError && <div className="text-[12.5px] text-red-600 mt-2" role="alert">{menuError}</div>}
                  <div className="flex justify-end gap-2 mt-3">
                    <button type="button" onClick={() => setMenuOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">{t("Avbryt")}</button>
                    <button type="button" onClick={saveMenu} disabled={savingPick} className="text-[13px] font-semibold px-3 py-1.5 rounded-full bg-accent text-accent-ink disabled:opacity-60">
                      {savingPick ? t("Sparar …") : t("Spara")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {embedOpen && canEditEmbed && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-xl shadow-xl max-h-[90vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Inbäddad kod")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">
                    {t("Klistra in koden från ditt bokningssystem eller din widget (script eller iframe), eller bara adressen till sidan som börjar med https://. Koden körs i en säker, isolerad ruta på sidan. Tjänster som kräver cookies eller lagring på din egen sajt kan behöva visas via sin egen länk i stället.")}
                  </div>
                  <textarea
                    value={embedCode}
                    onChange={(e) => setEmbedCode(e.target.value)}
                    rows={9}
                    spellCheck={false}
                    placeholder={'<script src="https://…"></script>'}
                    aria-label={t("Inbäddad kod")}
                    className="w-full bg-bg border border-line rounded-lg p-2 text-[12.5px] font-mono outline-none resize-y"
                  />
                  <label className="flex items-center gap-2 mt-3 text-[12.5px]">
                    <span className="text-ink-dim">{t("Höjd i pixlar (tomt = automatisk)")}</span>
                    <input
                      value={embedHeight}
                      onChange={(e) => setEmbedHeight(e.target.value.replace(/[^0-9]/g, ""))}
                      inputMode="numeric"
                      placeholder="700"
                      className="w-24 bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none"
                    />
                  </label>
                  {embedError && <div className="text-[12.5px] text-red-600 mt-2" role="alert">{embedError}</div>}
                  <div className="flex justify-end gap-2 mt-3">
                    <button type="button" onClick={() => setEmbedOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Avbryt")}
                    </button>
                    <button type="button" onClick={saveEmbed} disabled={savingPick} className="text-[13px] font-semibold px-3 py-1.5 rounded-full bg-accent text-accent-ink disabled:opacity-60">
                      {savingPick ? t("Sparar …") : t("Spara")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {fixturesOpen && canEditFixtures && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-3" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-2xl shadow-xl max-h-[92vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Matcher")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">{t("Skriv in kommande matcher och rapportera resultat. Datum och motståndare krävs. Välj status Spelad och skriv in målen för att visa ett resultat.")}</div>
                  <label className="block text-[12px] text-ink-dim mb-3">
                    {t("Lagets namn (visas i matchraden)")}
                    <input value={fixturesTeam} onChange={(e) => setFixturesTeam(e.target.value)} maxLength={80} placeholder={t("t.ex. Torpa FF P12")} className="mt-1 w-full bg-bg border border-line rounded-lg p-2 text-[13px] text-ink outline-none" />
                  </label>
                  <div className="mb-3">
                    {!fxPasteOpen ? (
                      <button type="button" onClick={() => setFxPasteOpen(true)} className="text-[13px] font-semibold underline">{t("Klistra in schema")}</button>
                    ) : (
                      <div className="border border-line rounded-xl p-3 grid gap-2">
                        <div className="text-[12px] text-ink-dim">{t("Klistra in ett spelschema som text, till exempel från ett mejl eller en tabell. Millie läser ut matcherna och du kontrollerar dem innan du sparar.")}</div>
                        <textarea value={fxPasteText} onChange={(e) => setFxPasteText(e.target.value)} rows={6} maxLength={30000} className="w-full bg-bg border border-line rounded-lg p-2 text-[13px] outline-none resize-y" />
                        <div className="flex gap-2 justify-end">
                          <button type="button" onClick={() => setFxPasteOpen(false)} disabled={fxParsing} className="text-[13px] px-3 py-1.5 rounded-full border border-line">{t("Avbryt")}</button>
                          <button type="button" onClick={parseFixturesText} disabled={fxParsing || fxPasteText.trim().length < 8} className="text-[13px] font-semibold px-3 py-1.5 rounded-full bg-accent text-accent-ink disabled:opacity-50">{fxParsing ? t("Läser …") : t("Läs ut matcher")}</button>
                        </div>
                      </div>
                    )}
                    {fxNote && <div className="text-[12.5px] mt-2 text-ink-dim">{fxNote}</div>}
                  </div>
                  <div className="overflow-y-auto pr-1 flex flex-col gap-3">
                    {fixturesDraft.map((r, ri) => (
                      <div key={r.key} className="border border-line rounded-xl p-3 grid gap-2">
                        <div className="flex gap-2 items-center">
                          <input type="date" value={r.date} onChange={(e) => patchFixture(r.key, { date: e.target.value })} aria-label={t("Datum")} className="bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none" />
                          <input type="time" value={r.time} onChange={(e) => patchFixture(r.key, { time: e.target.value })} aria-label={t("Tid")} className="bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none" />
                          <div className="flex-1" />
                          <button type="button" onClick={() => setFixturesDraft((rows) => moveIn(rows, ri, -1))} disabled={ri === 0} aria-label={t("Flytta upp")} className="w-7 h-7 rounded-full border border-line text-[13px] disabled:opacity-30">↑</button>
                          <button type="button" onClick={() => setFixturesDraft((rows) => moveIn(rows, ri, 1))} disabled={ri === fixturesDraft.length - 1} aria-label={t("Flytta ner")} className="w-7 h-7 rounded-full border border-line text-[13px] disabled:opacity-30">↓</button>
                          <button type="button" onClick={() => setFixturesDraft((rows) => rows.filter((x) => x.key !== r.key))} aria-label={t("Ta bort matchen")} className="w-7 h-7 rounded-full border border-line text-[13px] text-red-600">×</button>
                        </div>
                        <div className="flex gap-2">
                          <input value={r.opponent} onChange={(e) => patchFixture(r.key, { opponent: e.target.value })} maxLength={80} placeholder={t("Motståndare")} aria-label={t("Motståndare")} className="flex-1 min-w-0 bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none" />
                          <select value={r.home ? "home" : "away"} onChange={(e) => patchFixture(r.key, { home: e.target.value === "home" })} aria-label={t("Hemma eller borta")} className="bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none">
                            <option value="home">{t("Hemma")}</option>
                            <option value="away">{t("Borta")}</option>
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <input value={r.venue} onChange={(e) => patchFixture(r.key, { venue: e.target.value })} maxLength={100} placeholder={t("Plan eller arena (valfritt)")} aria-label={t("Plan eller arena")} className="flex-1 min-w-0 bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none" />
                          <input value={r.competition} onChange={(e) => patchFixture(r.key, { competition: e.target.value })} maxLength={80} placeholder={t("Serie (valfritt)")} aria-label={t("Serie")} className="flex-1 min-w-0 bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none" />
                        </div>
                        <div className="flex gap-2 items-center flex-wrap">
                          <select value={r.status} onChange={(e) => patchFixture(r.key, { status: e.target.value })} aria-label={t("Status")} className="bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none">
                            <option value="scheduled">{t("Kommande")}</option>
                            <option value="played">{t("Spelad")}</option>
                            <option value="cancelled">{t("Inställd")}</option>
                            <option value="postponed">{t("Uppskjuten")}</option>
                          </select>
                          {r.status === "played" && (
                            <div className="flex items-center gap-1.5 text-[12.5px]">
                              <span className="text-ink-dim">{t("Mål:")}</span>
                              <input inputMode="numeric" value={r.ourScore} onChange={(e) => patchFixture(r.key, { ourScore: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) })} aria-label={t("Egna mål")} className="w-12 bg-bg border border-line rounded-lg p-1.5 text-[13px] text-center outline-none" />
                              <span>–</span>
                              <input inputMode="numeric" value={r.theirScore} onChange={(e) => patchFixture(r.key, { theirScore: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) })} aria-label={t("Motståndarens mål")} className="w-12 bg-bg border border-line rounded-lg p-1.5 text-[13px] text-center outline-none" />
                              <span className="text-ink-dim">{t("(vårt lag först)")}</span>
                            </div>
                          )}
                          <input value={r.note} onChange={(e) => patchFixture(r.key, { note: e.target.value })} maxLength={200} placeholder={t("Anteckning (valfritt)")} aria-label={t("Anteckning")} className="flex-1 min-w-[140px] bg-bg border border-line rounded-lg p-1.5 text-[13px] outline-none" />
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setFixturesDraft((rows) => [...rows, newFixtureRow()])}
                      disabled={fixturesDraft.length >= MAX_FIXTURES}
                      className="text-[13px] font-semibold border border-dashed border-line rounded-xl py-2 disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5"><YIcon name="plus" size={15} />{t("Lägg till match")}</span>
                    </button>
                  </div>
                  {fixturesError && <div className="text-[12.5px] text-red-600 mt-2" role="alert">{fixturesError}</div>}
                  <div className="flex justify-end gap-2 mt-3">
                    <button type="button" onClick={() => setFixturesOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">{t("Avbryt")}</button>
                    <button type="button" onClick={saveFixtures} disabled={savingPick} className="text-[13px] font-semibold px-3 py-1.5 rounded-full bg-accent text-accent-ink disabled:opacity-50">
                      {savingPick ? t("Sparar …") : t("Spara")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {teamOpen && canEditTeam && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-xl shadow-xl max-h-[90vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Personer")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">{t("Foto, namn och titel krävs. E-post och telefon är valfria och visas bara om du fyller i dem.")}</div>
                  <div className="overflow-y-auto pr-1 flex flex-col gap-3">
                    {teamDraft.map((r, n) => (
                      <div key={r.key} className="border border-line rounded-xl p-3 flex gap-3">
                        <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
                          <label className="relative w-16 h-16 rounded-full overflow-hidden bg-bg border border-line flex items-center justify-center cursor-pointer text-[11px] text-ink-dim text-center">
                            {r.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={r.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                            ) : (
                              <span className="px-1">{r.busy ? t("Laddar upp …") : t("Välj foto")}</span>
                            )}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              disabled={savingPick || r.busy}
                              onChange={(e) => { uploadTeamPhoto(r.key, e.target.files?.[0]); e.target.value = ""; }}
                            />
                          </label>
                          {r.imageUrl && (
                            <span className="text-[11px] text-ink-dim">{r.busy ? t("Laddar upp …") : t("Klicka för att byta")}</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input value={r.name} onChange={(e) => patchTeamRow(r.key, { name: e.target.value })} maxLength={80} placeholder={t("Namn (krävs)")} aria-label={t("Namn (krävs)")} className="bg-bg border border-line rounded-lg p-2 text-[13.5px] outline-none min-w-0" />
                          <input value={r.title} onChange={(e) => patchTeamRow(r.key, { title: e.target.value })} maxLength={100} placeholder={t("Titel (krävs)")} aria-label={t("Titel (krävs)")} className="bg-bg border border-line rounded-lg p-2 text-[13.5px] outline-none min-w-0" />
                          <input type="email" value={r.email} onChange={(e) => patchTeamRow(r.key, { email: e.target.value })} maxLength={120} placeholder={t("E-post (valfritt)")} aria-label={t("E-post (valfritt)")} className="bg-bg border border-line rounded-lg p-2 text-[13.5px] outline-none min-w-0" />
                          <input type="tel" value={r.phone} onChange={(e) => patchTeamRow(r.key, { phone: e.target.value })} maxLength={40} placeholder={t("Telefon (valfritt)")} aria-label={t("Telefon (valfritt)")} className="bg-bg border border-line rounded-lg p-2 text-[13.5px] outline-none min-w-0" />
                        </div>
                        <div className="flex flex-col gap-1 flex-shrink-0">
                          <button type="button" onClick={() => moveTeamRow(n, -1)} disabled={n === 0} aria-label={t("Flytta upp")} className="w-7 h-7 rounded-full border border-line text-[13px] disabled:opacity-30">↑</button>
                          <button type="button" onClick={() => moveTeamRow(n, 1)} disabled={n === teamDraft.length - 1} aria-label={t("Flytta ner")} className="w-7 h-7 rounded-full border border-line text-[13px] disabled:opacity-30">↓</button>
                          <button type="button" onClick={() => setTeamDraft((rows) => rows.filter((x) => x.key !== r.key))} aria-label={t("Ta bort personen")} className="w-7 h-7 rounded-full border border-line text-[13px]">🗑</button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setTeamDraft((rows) => [...rows, newTeamRow()])}
                      disabled={teamDraft.length >= MAX_TEAM_MEMBERS}
                      className="text-[13px] font-semibold border border-dashed border-line rounded-xl py-2 disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5"><YIcon name="plus" size={15} />{t("Lägg till person")}</span>
                    </button>
                  </div>
                  {teamError && <div className="text-[12.5px] text-red-600 mt-2" role="alert">{teamError}</div>}
                  <div className="flex justify-end gap-2 mt-3">
                    <button type="button" onClick={() => setTeamOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Avbryt")}
                    </button>
                    <button type="button" onClick={saveTeam} disabled={savingPick || teamDraft.length === 0} className="text-[13px] font-semibold px-3 py-1.5 rounded-full bg-accent text-accent-ink disabled:opacity-60">
                      {savingPick ? t("Sparar …") : t("Spara")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {buttonStyleOpen && canPickButtonStyle && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-md shadow-xl max-h-[85vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Välj knappstil")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">{buttonItemIndex !== null || isHeaderBtn ? t("Gäller bara den här knappen. Resten av sajten påverkas inte.") : t("Gäller knapparna i den här sektionen. Resten av sajten påverkas inte.")}</div>
                  <div className="grid grid-cols-2 gap-3 overflow-y-auto pr-1">
                    {BUTTON_STYLE_CHOICES.map((c) => {
                      const accent = content?.theme.accentColor || "#2E7D5B";
                      const current = pickedBtnStyle === c.id;
                      const sample: React.CSSProperties =
                        c.id === "soft" ? { background: `color-mix(in srgb, ${accent} 20%, transparent)`, border: `1px solid color-mix(in srgb, ${accent} 45%, transparent)`, borderRadius: 12 }
                        : c.id === "outline" ? { border: `1.5px solid ${accent}`, borderRadius: 999 }
                        : c.id === "underline" ? { borderBottom: `2px solid ${accent}`, borderRadius: 0 }
                        : c.id === "square" ? { background: accent, borderRadius: 6 }
                        : c.id === "rounded" ? { background: accent, borderRadius: 12 }
                        : c.id === "gradient" ? { background: `linear-gradient(135deg, ${accent}, color-mix(in srgb, ${accent} 70%, transparent))`, borderRadius: 999 }
                        : c.id === "pill" ? { background: accent, borderRadius: 999 }
                        : { border: "1px dashed #999", borderRadius: 999 };
                      return (
                        <button
                          key={c.id ?? "auto"}
                          type="button"
                          disabled={savingPick}
                          onClick={() => saveButtonStyle(c.id)}
                          className={`rounded-xl border p-3 text-left disabled:opacity-60 ${current ? "border-accent bg-accent-soft" : "border-line hover:bg-bg"}`}
                        >
                          <div className="flex justify-center py-1.5">
                            <span className="inline-block text-[11px] font-semibold px-4 py-1.5" style={{ color: c.id === "pill" || c.id === "square" || c.id === "rounded" || c.id === "gradient" ? "#17171A" : undefined, ...sample }}>{t("Knapp")}</span>
                          </div>
                          <div className="text-[12.5px] font-semibold mt-1">{t(c.label)}</div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 border-t border-line pt-3">
                    <div className="text-[13px] font-semibold mb-2">{t("Knappfärg")}</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingPick}
                        onClick={() => saveButtonColor(null)}
                        className={`text-[12px] rounded-full border px-3 py-1.5 disabled:opacity-60 ${pickedBtnColor === null ? "border-accent bg-accent-soft" : "border-line hover:bg-bg"}`}
                      >
                        {t("Sajtens färg")}
                      </button>
                      {btnColorChoices.map((c) => (
                        <button
                          key={c}
                          type="button"
                          disabled={savingPick}
                          aria-label={c}
                          onClick={() => saveButtonColor(c)}
                          className={`w-8 h-8 rounded-full border-2 disabled:opacity-60 ${pickedBtnColor?.toUpperCase() === c ? "border-accent ring-2 ring-accent" : "border-line"}`}
                          style={{ background: c }}
                        />
                      ))}
                      <label className="text-[12px] flex items-center gap-1.5 rounded-full border border-line px-2 py-1 cursor-pointer">
                        {t("Egen färg")}
                        <input type="color" disabled={savingPick} value={customBtnColor ?? pickedBtnColor ?? content?.theme.accentColor ?? "#2E7D5B"} onChange={(e) => setCustomBtnColor(e.target.value.toUpperCase())} className="w-6 h-6 p-0 border-0 bg-transparent" />
                      </label>
                      {customBtnColor && (
                        <button type="button" disabled={savingPick} onClick={() => saveButtonColor(customBtnColor)} className="text-[12px] font-semibold bg-accent text-accent-ink rounded-full px-3 py-1.5 disabled:opacity-60">
                          {t("Använd")}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-end mt-3">
                    <button type="button" onClick={() => setButtonStyleOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Avbryt")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {sectionColorOpen && canSpacing && (
              <SectionColorModal
                current={typeof pickedSection?.bgColor === "string" ? pickedSection.bgColor : null}
                siteColors={[content?.theme.accentColor || "", ...(((content?.theme.secondaryColors as string[] | undefined) ?? []))]}
                busy={savingPick}
                onSave={saveSectionColor}
                onClose={() => setSectionColorOpen(false)}
              />
            )}
            {galleryOpen && (
              <SectionGalleryModal
                onClose={() => setGalleryOpen(false)}
                onUse={(pick) => { setGalleryOpen(false); applyGalleryLayout(pick); }}
              />
            )}
            {layoutPickerOpen && canPickLayout && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-lg shadow-xl max-h-[85vh] flex flex-col">
                  <div className="text-[14px] font-semibold mb-1">{t("Välj layout")}</div>
                  <div className="text-[12px] text-ink-dim mb-3">{t("Texterna och ikonerna behålls, bara uppställningen byts.")}</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 overflow-y-auto pr-1">
                    {layoutChoices.map((l) => (
                      <button
                        key={l}
                        type="button"
                        disabled={savingPick}
                        onClick={() => saveLayout(l)}
                        className={`rounded-xl border p-2 text-left disabled:opacity-60 ${l === pickedSection?.layout ? "border-accent bg-accent-soft" : "border-line hover:bg-bg"}`}
                      >
                        <GridLayoutThumb layout={l as GridLayout | GalleryLayout | TeamLayout | MenuLayout} accent={content?.theme.accentColor} />
                        <div className="text-[12.5px] font-semibold mt-1.5">{t(layoutLabelOf(l))}</div>
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-end mt-3">
                    <button type="button" onClick={() => setLayoutPickerOpen(false)} disabled={savingPick} className="text-[13px] px-3 py-1.5 rounded-full border border-line">
                      {t("Avbryt")}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {textEditOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true">
                <div className="bg-surface rounded-2xl p-4 w-full max-w-md shadow-xl">
                  <div className="text-[14px] font-semibold mb-2">{t("Ändra text")}</div>
                  <div className="text-[12px] text-ink-dim mb-2 truncate">{selection?.label}</div>
                  {selectedStat ? (
                    <div className="flex flex-col gap-2">
                      <label className="block">
                        <span className="block text-[11.5px] font-semibold text-ink-dim mb-1">{t("Siffra eller värde")}</span>
                        <input
                          value={statValueDraft}
                          onChange={(e) => setStatValueDraft(e.target.value)}
                          maxLength={40}
                          autoFocus
                          placeholder={t("t.ex. 15+")}
                          className="w-full bg-bg border border-line rounded-lg p-2 text-[14px] outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11.5px] font-semibold text-ink-dim mb-1">{t("Text under")}</span>
                        <input
                          value={statLabelDraft}
                          onChange={(e) => setStatLabelDraft(e.target.value)}
                          maxLength={120}
                          placeholder={t("t.ex. års erfarenhet")}
                          className="w-full bg-bg border border-line rounded-lg p-2 text-[14px] outline-none"
                        />
                      </label>
                    </div>
                  ) : (
                  <textarea
                    value={textDraft}
                    onChange={(e) => { setTextDraft(e.target.value); setDraftRange(null); }}
                    onSelect={(e) => { const el = e.currentTarget; setDraftRange(el.selectionEnd > el.selectionStart ? [el.selectionStart, el.selectionEnd] : null); }}
                    rows={6}
                    autoFocus
                    className="w-full bg-bg border border-line rounded-lg p-2 text-[14px] outline-none"
                  />
                  )}
                  {!selectedStat && (
                    <div className="mt-2 flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={openInlineLinkInDraft}
                        disabled={!draftRange || savingText}
                        className="text-[12px] font-semibold rounded-full px-3 py-1 border border-line bg-bg disabled:opacity-50"
                      >
                        {t("Gör markeringen till en länk")}
                      </button>
                      <span className="text-[11.5px] text-ink-dim">{t("Markera ord i rutan först.")}</span>
                    </div>
                  )}
                  <div className="flex justify-end gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => setTextEditOpen(false)}
                      disabled={savingText}
                      className="text-[13px] px-3 py-1.5 rounded-full border border-line"
                    >
                      {t("Avbryt")}
                    </button>
                    <button
                      type="button"
                      onClick={saveEditedText}
                      disabled={savingText || (selectedStat ? statValueDraft.trim() === "" : textDraft.trim() === "")}
                      className="text-[13px] font-semibold bg-accent text-accent-ink px-3 py-1.5 rounded-full disabled:opacity-60"
                    >
                      {savingText ? t("Sparar …") : t("Spara")}
                    </button>
                  </div>
                </div>
              </div>
            )}

      {content && (
        <NewsPreviewModal
          article={newsArticles.find((a) => a.id === previewNewsId) || null}
          content={content}
          siteName={site?.name}
          siteId={site?.id}
          onClose={() => setPreviewNewsId(null)}
          onPublished={(a, published) => {
            setNewsArticles((prev) => prev.map((x) => (x.id === a.id ? a : x)));
            if (published) setMessages((m) => [...m, { from: "bot", text: t("Nyheten är publicerad!") }]);
          }}
        />
      )}
      <WhatsNewModal
        open={newsOpen}
        onClose={() => setNewsOpen(false)}
        onTry={(text) => {
          setDraft(text);
          draftInputRef.current?.focus();
        }}
        onWish={() => {
          setSupportDraft({ message: "", context: t("Önskemål om ny funktion (från Nytt-rutan i redigeraren)"), wish: true });
          setSupportOpen(true);
        }}
      />
      <MillieHelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onGuide={() => { setHelpOpen(false); setPanel(null); setTourOpen(true); }}
        onPick={(text) => {
          setDraft(text);
          draftInputRef.current?.focus();
        }}
      />
      {focusDraft && (
        <ImageFocusPanel
          src={focusDraft.url}
          pos={{ x: focusDraft.x, y: focusDraft.y }}
          mobilePos={focusDraft.m}
          mode={device}
          onMode={(m) => setDevice(m)}
          onUseDesktop={() => setFocusDraft((d) => (d ? { ...d, m: null } : d))}
          hadSaved={(() => { const s = focusDraft.sel; const sec: any = content?.pages.find((pg) => pg.path === s.pagePath)?.sections.find((sc) => sc.id === s.sectionId); return !!(s.kind === "hero" ? sec?.imageFocus : sec?.items?.[s.itemIndex ?? -1]?.focus); })()}
          saving={savingFocus}
          onChange={(m, p) => setFocusDraft((d) => (d ? (m === "mobile" ? { ...d, m: p } : { ...d, ...p }) : d))}
          onCancel={() => setFocusDraft(null)}
          onSave={() => saveFocus({ x: focusDraft.x, y: focusDraft.y }, focusDraft.m)}
          onReset={() => saveFocus(null)}
        />
      )}
      {selectedImageUrl && (
        <ImageEditorModal
          open={imageEditorOpen}
          src={selectedImageUrl}
          saving={savingImage}
          onClose={() => setImageEditorOpen(false)}
          onSave={saveEditedImage}
        />
      )}
      {editAtt !== null && attachments[editAtt] && (
        <ImageEditorModal
          open
          src={attachments[editAtt].url}
          saving={savingAtt}
          title={t("Redigera bilden")}
          saveLabel={t("Använd den redigerade bilden")}
          onClose={() => setEditAtt(null)}
          onSave={saveEditedAttachment}
        />
      )}
      <MyImagesModal open={myImagesOpen} onClose={() => setMyImagesOpen(false)} onPick={pickMyImages} maxPick={Math.max(0, MAX_ATTACHMENTS - attachments.length)} />
      <StockPhotoModal open={stockOpen} onClose={() => setStockOpen(false)} onPick={pickStockPhoto} />

      <ContactSupportModal
        key={`${supportDraft.wish}-${supportDraft.context}`}
        open={supportOpen}
        onClose={() => setSupportOpen(false)}
        source="chattredigerare"
        context={supportDraft.context}
        defaultMessage={supportDraft.message}
        siteId={site?.id}
        title={supportDraft.wish ? t("Önska en ny funktion") : t("Skicka önskemål till oss")}
        intro={
          supportDraft.wish
            ? t("Vad skulle du vilja kunna göra på din sajt som du inte kan idag? Beskriv gärna så konkret du kan – vi läser alla förslag.")
            : t("Millie kan inte fixa det här själv än, men vi läser alla önskemål — skriv gärna lite mer om vad du vill kunna göra.")
        }
      />
    </div>
  );
}
