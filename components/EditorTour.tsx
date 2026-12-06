"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/I18nProvider";
import { msg } from "@/lib/i18n/config";
import type { TourStep } from "@/lib/newTour";

// Guiden som visas första gången en kund kommer in i redigeraren: en ruta i
// taget som markerar ett ställe, förklarar det, och som man klickar bort för att
// gå vidare. Stegen pekar på element med data-tour="…". Finns inget av
// alternativen på skärmen (t.ex. Rail på mobil) hoppas steget över.

const KEY = "ycs_editor_tour_done";
// Sajter skapade före detta datum har redan använt redigeraren och får ingen guide
// av sig själv. De kan starta den med "Guide" i menyn.
const TOUR_FROM = "2026-12-02";

export function tourDone(): boolean {
  try { return window.localStorage.getItem(KEY) === "1"; } catch { return true; }
}
export function markTourDone() {
  try { window.localStorage.setItem(KEY, "1"); } catch { /* ignorera */ }
}
// Sajten skapades när guiden fanns, så kunden har aldrig sett redigeraren förut.
export function siteIsNewForTour(siteCreatedAt: string | null | undefined): boolean {
  if (!siteCreatedAt) return false;
  const d = new Date(siteCreatedAt).getTime();
  return Number.isFinite(d) && d >= new Date(TOUR_FROM).getTime();
}
export function shouldAutoStartTour(siteCreatedAt: string | null | undefined, demo: boolean): boolean {
  // Demon startar guiden vid varje sidladdning, för alla besökare.
  if (demo) return true;
  if (tourDone()) return false;
  return siteIsNewForTour(siteCreatedAt);
}

// Besök räknas en gång per webbläsarsession (inte vid varje omladdning).
const VISITS_KEY = "ycs_editor_visits";
const VISIT_SESSION_KEY = "ycs_editor_visit_counted";
const ASKED_KEY = "ycs_editor_tour_asked";
export function registerVisit(): number {
  try {
    const n = parseInt(window.localStorage.getItem(VISITS_KEY) || "0", 10) || 0;
    if (window.sessionStorage.getItem(VISIT_SESSION_KEY) === "1") return n;
    window.sessionStorage.setItem(VISIT_SESSION_KEY, "1");
    window.localStorage.setItem(VISITS_KEY, String(n + 1));
    return n + 1;
  } catch { return 0; }
}
// Andra gången (eller senare, om man missade den) frågar vi om man vill ta guiden igen.
export function shouldAskAboutTour(siteCreatedAt: string | null | undefined, demo: boolean, visits: number): boolean {
  if (demo || !tourDone() || !siteIsNewForTour(siteCreatedAt) || visits < 2) return false;
  try { return window.localStorage.getItem(ASKED_KEY) !== "1"; } catch { return false; }
}
export function markTourAsked() {
  try { window.localStorage.setItem(ASKED_KEY, "1"); } catch { /* ignorera */ }
}

export function TourRepeatPrompt({ onRepeat, onSolo }: { onRepeat: () => void; onSolo: () => void }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t("Guide")}>
      <div className="bg-surface text-ink rounded-2xl shadow-[0_18px_50px_rgba(0,0,0,0.35)] p-6 w-full max-w-[400px]">
        <div className="text-[19px] font-medium mb-2">{t("Välkommen tillbaka!")}</div>
        <p className="text-[14px] text-ink-dim leading-relaxed mb-5">
          {t("Vill du ta guiden genom redigeraren en gång till, eller känner du dig redo att köra själv? Du hittar guiden under Tips om du ändrar dig.")}
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button type="button" autoFocus onClick={onSolo} className="flex-1 text-[14px] font-semibold px-4 py-2.5 rounded-lg bg-accent text-accent-ink">{t("Jag kör själv")}</button>
          <button type="button" onClick={onRepeat} className="flex-1 text-[14px] font-semibold px-4 py-2.5 rounded-lg border border-line">{t("Ta guiden igen")}</button>
        </div>
      </div>
    </div>
  );
}

type Step = TourStep;

const STEPS: Step[] = [
  { selectors: [], title: msg("Välkommen!"), text: msg("Vi visar dig runt i redigeraren på en minut. Klicka på Nästa för att gå vidare, eller Hoppa över om du hellre tittar själv.") },
  { selectors: ['[data-tour="preview"]'], title: msg("Din sajt"), text: msg("Så här ser sajten ut. Klicka på en text, en bild eller en knapp för att markera den, och ändra den sedan.") },
  { selectors: ['[data-tour="chat"]'], title: msg("Be Millie om hjälp"), text: msg("Skriv här vad du vill ändra, till exempel ”gör rubriken kortare” eller ”byt bilden på startsidan”. Millie ändrar åt dig.") },
  { selectors: ['[data-tour="chat-mallar"]'], title: msg("Mallar"), text: msg("Här ser du alla sektionsmallar och layouter, med en bild på hur de ser ut. Klicka på Använd så hamnar en färdig fråga i Millies ruta. Det är det snabbaste sättet att byta utseende på en sektion eller lägga till en ny.") },
  { selectors: ['[data-tour="chat-forslag"]'], title: msg("Förslag"), text: msg("Markera en text, en bild eller en knapp på sajten och öppna Förslag. Då får du färdiga önskemål som passar just det du markerat. Klicka på ett så fylls det i Millies ruta, ändra gärna texten och skicka sedan.") },
  { selectors: ['[data-tour="rail-pages"]'], title: msg("Sidor"), text: msg("Här lägger du till, byter namn på, flyttar och tar bort sidor. Här skapar du också en kampanjsida från en mall.") },
  { selectors: ['[data-tour="rail-design"]'], title: msg("Design"), text: msg("Byt färger, typsnitt, knappar och layout för hela sajten med några klick.") },
  { selectors: ['[data-tour="rail-campaigns"]'], title: msg("Kampanjer"), text: msg("Lägg in en toppremsa, ett textband eller en ruta som glider in, och schemalägg när den ska visas. Du kan också skapa en egen kampanjsida.") },
  { selectors: ['[data-tour="rail-improve"]'], title: msg("Förbättra"), text: msg("En checklista med tips för att synas bättre på Google. Millie kan fixa dem åt dig.") },
  { selectors: ['[data-tour="mobile-menu"]'], title: msg("Fler alternativ"), text: msg("Här under de tre prickarna hittar du Sidor, Design, Kampanjer och Publicera.") },
  { selectors: ['[data-tour="rail-undo"]'], title: msg("Ångra"), text: msg("Blev det fel? Ångra den senaste ändringen med ett klick. Det går alltid att gå tillbaka.") },
  { selectors: ['[data-tour="publish"]'], title: msg("Publicera"), text: msg("När du är nöjd trycker du på Publicera. Besökarna ser inte dina ändringar förrän du gör det.") },
];

function visibleTarget(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    const els = Array.from(document.querySelectorAll<HTMLElement>(sel));
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== "hidden") return el;
    }
  }
  return null;
}

// steps/news: "Nytt-rundan" (lib/newTour.ts) återanvänder guiden med bara de nya
// stegen. Den sparar sin egen "sedd"-flagga (i onClose), inte guidens.
export default function EditorTour({ onClose, demo = false, steps = STEPS, news = false }: { onClose: () => void; demo?: boolean; steps?: Step[]; news?: boolean }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vp, setVp] = useState({ w: 1200, h: 800 });
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(240);
  useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); });

  // Steg utan synligt mål hoppas över (utom välkomststeget, som saknar mål).
  const available = useCallback((n: number) => steps[n].selectors.length === 0 || !!visibleTarget(steps[n].selectors), [steps]);
  const stepIdx = useMemo(() => {
    const list: number[] = [];
    for (let n = 0; n < steps.length; n++) if (available(n)) list.push(n);
    return list;
    // Beräknas en gång när guiden startar, när sidan är ritad.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const total = stepIdx.length;
  const step = steps[stepIdx[Math.min(i, total - 1)]];
  const last = i >= total - 1;

  // I demon sparas inget: guiden ska komma igen nästa gång, och en besökare som
  // provat demon ska fortfarande få guiden i sin egen, riktiga redigerare.
  const finish = useCallback(() => { if (!demo && !news) markTourDone(); onClose(); }, [onClose, demo, news]);

  const measure = useCallback(() => {
    setVp({ w: window.innerWidth, h: window.innerHeight });
    const el = step.selectors.length ? visibleTarget(step.selectors) : null;
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step]);

  useLayoutEffect(() => {
    const el = step.selectors.length ? visibleTarget(step.selectors) : null;
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [measure]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); last ? finish() : setI((n) => n + 1); }
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, last]);

  // Rutans plats: under målet om det finns plats, annars ovanför; vid sidofältet
  // till höger om det. Alltid inom skärmen.
  const CARD_W = Math.min(340, vp.w - 24);
  let left = Math.max(12, (vp.w - CARD_W) / 2);
  let top = Math.max(12, vp.h / 2 - 110);
  if (rect) {
    const pad = 12;
    if (rect.left < 90 && rect.width < 100) {
      left = rect.right + pad;
      top = Math.min(Math.max(12, rect.top - 8), vp.h - cardH - 12);
    } else if (rect.bottom + cardH + pad < vp.h) {
      top = rect.bottom + pad;
      left = Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_W / 2), vp.w - CARD_W - 12);
    } else {
      top = Math.max(12, rect.top - cardH - pad);
      left = Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_W / 2), vp.w - CARD_W - 12);
    }
    // Stort mål (förhandsvisningen): lägg rutan inne i mitten av det.
    if (rect.height > vp.h * 0.6 && rect.width > vp.w * 0.4) {
      top = rect.top + Math.min(rect.height / 2 - cardH / 2, vp.h / 2 - cardH / 2);
      left = Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_W / 2), vp.w - CARD_W - 12);
    }
  }

  return (
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label={t("Guide")}>
      {/* Fångar klick så att man bara kan gå vidare med guidens knappar. */}
      <div className="absolute inset-0" />
      {rect ? (
        <div
          aria-hidden
          className="absolute rounded-xl pointer-events-none transition-all duration-200"
          style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12, boxShadow: "0 0 0 9999px rgba(17,17,20,0.62)", outline: "2px solid #C6FF5E" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-[rgba(17,17,20,0.62)]" />
      )}
      <div ref={cardRef} className="absolute bg-surface text-ink rounded-2xl shadow-[0_18px_50px_rgba(0,0,0,0.35)] p-5" style={{ width: CARD_W, left, top }} aria-live="polite">
        <div className="text-[11.5px] font-semibold tracking-wide text-ink-dim mb-1">{news ? t("NYTT {n} AV {m}", { n: Math.min(i, total - 1) + 1, m: total }) : t("GUIDE {n} AV {m}", { n: Math.min(i, total - 1) + 1, m: total })}</div>
        <div className="text-[17px] font-semibold mb-1.5">{t(step.title)}</div>
        <p className="text-[14px] text-ink-dim leading-relaxed mb-4">{t(step.text)}</p>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={finish} className="text-[13px] text-ink-dim underline">{t("Hoppa över")}</button>
          <div className="flex items-center gap-2">
            {i > 0 && (
              <button type="button" onClick={() => setI((n) => Math.max(0, n - 1))} className="text-[13.5px] font-semibold px-3 py-2 rounded-lg border border-line">{t("Tillbaka")}</button>
            )}
            <button type="button" autoFocus onClick={() => (last ? finish() : setI((n) => n + 1))} className="text-[13.5px] font-semibold px-4 py-2 rounded-lg bg-accent text-accent-ink">
              {last ? t("Klar") : t("Nästa")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
