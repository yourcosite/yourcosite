// "Nytt-rundan": en kort rundtur i redigeraren som bara visar det som är nytt.
// Samma spotlight som guiden (components/EditorTour.tsx), men med just de
// nya stegen. Visas EN gång per post för återvändande kunder, och aldrig för
// kunder vars sajt skapades efter postens datum (de har fått hela guiden).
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

/** Posterna som den här kunden inte sett ännu, äldst först. */
export function pendingNewTours(siteCreatedAt?: string | null): NewTour[] {
  if (typeof window === "undefined" || !siteCreatedAt) return [];
  const created = Date.parse(siteCreatedAt);
  if (!Number.isFinite(created)) return [];
  const seen = readSeen();
  return NEW_TOURS.filter((e) => created < Date.parse(e.date) && !seen.includes(e.id)).reverse();
}

export function markNewToursSeen(ids: string[]) {
  try {
    const seen = readSeen();
    window.localStorage.setItem(KEY, JSON.stringify([...seen, ...ids.filter((i) => !seen.includes(i))].slice(-50)));
  } catch {
    /* ignoreras */
  }
}
