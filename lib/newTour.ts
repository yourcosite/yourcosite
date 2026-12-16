// "Nytt-rundan": en kort rundtur i redigeraren som bara visar det som är nytt.
// Samma spotlight som guiden (components/EditorTour.tsx), men med just de
// nya stegen. Visas EN gång per post för återvändande kunder, och aldrig för
// Nya kunder får bara grundguiden första gången och rundan vid nästa besök.
//
// KONVENTION: när vi bygger en kundvänd funktion, lägg en post ÖVERST här med
// ett steg per ny sak. selectors pekar på element med data-tour="…" (se
// EditorView/Rail); tom lista ger en ruta i mitten. Steg vars mål inte syns
// (t.ex. på mobil) hoppas över. Ta bort poster efter någon månad.

import { msg } from "@/lib/i18n/config";

export type TourStep = { selectors: string[]; title: string; text: string };
export type NewTour = { id: string; date: string; steps: TourStep[] };

export const NEW_TOURS: NewTour[] = [
  {
    id: "fotomosaik-sektion-2026-12",
    date: "2026-12-16",
    steps: [
      {
        selectors: ['[data-tour="chat-mallar"]'],
        title: msg("Fotomosaik som egen sektion"),
        text: msg("Under Mallar finns nu Fotomosaik: en rörlig vägg av dina foton som du kan lägga var som helst på sidan. Välj en layout och tryck Använd."),
      },
    ],
  },
  {
    id: "utkast-publicera-2026-12",
    date: "2026-12-16",
    steps: [
      {
        selectors: ['[data-tour="publish"]'],
        title: msg("Ändra utan att publicera"),
        text: msg("Under Publicera väljer du om ändringar ska synas direkt eller först när du själv publicerar dem. Med utkast ser besökarna den gamla versionen tills du trycker Publicera ändringar."),
      },
    ],
  },
  {
    id: "mosaik-flikar-2026-12",
    date: "2026-12-11",
    steps: [
      {
        selectors: ['[data-tour="chat-mallar"]'],
        title: msg("Tre nya mallar"),
        text: msg("Under Mallar finns nu en rörlig fotomosaik till toppbilden, fotomosaik med glaskort som avslut och flikar med bild för dina tjänster."),
      },
    ],
  },
  {
    id: "field-tools-2026-12",
    date: "2026-12-04",
    steps: [
      {
        selectors: ['[data-tour="preview"]'],
        title: msg("Ta bort och länka direkt"),
        text: msg("Klicka på en text, knapp eller bild på sajten. Då får du en papperskorg bredvid pennan för att ta bort den. Markerar du ord i en text kan du göra dem till en länk."),
      },
    ],
  },
];

const KEY = "ycs_new_tours_seen";

function readSeen(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Högst så många steg i en runda, så den aldrig blir en ny lång guide. */
const MAX_STEPS = 4;

/**
 * Posterna som den här kunden inte sett ännu, äldst först.
 *  - Återvändande kunder (sajten skapad före postens datum) får den direkt.
 *  - Nya kunder får först bara den grundläggande guiden. Först vid ett senare
 *    besök (afterGuide: guiden avklarad eller överhoppad i ett tidigare besök)
 *    får de de nyare funktionerna.
 */
export function pendingNewTours(siteCreatedAt?: string | null, afterGuide = false): NewTour[] {
  if (typeof window === "undefined" || !siteCreatedAt) return [];
  const created = Date.parse(siteCreatedAt);
  if (!Number.isFinite(created)) return [];
  const seen = readSeen();
  const list = NEW_TOURS.filter((e) => !seen.includes(e.id) && (created < Date.parse(e.date) || afterGuide)).reverse();
  const out: NewTour[] = [];
  let steps = 0;
  for (const e of list) {
    if (out.length && steps + e.steps.length > MAX_STEPS) break;
    out.push(e);
    steps += e.steps.length;
  }
  return out;
}

export function markNewToursSeen(ids: string[]) {
  try {
    const seen = readSeen();
    window.localStorage.setItem(KEY, JSON.stringify([...seen, ...ids.filter((i) => !seen.includes(i))].slice(-50)));
  } catch {
    /* ignoreras */
  }
}
