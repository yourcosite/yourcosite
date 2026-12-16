import { isValidSiteContent, type SiteContent } from "@/lib/contentModel";

// Utkast och publicera: sites.content är arbetskopian som redigeraren ändrar.
// I läget "draft" ser besökarna sites.live_content (senast publicerade) i
// stället, tills kunden publicerar ändringarna. I läget "direct" (och för alla
// sajter som saknar live_content) är det content som visas, precis som förut.

export type PublishRow = { content?: unknown; live_content?: unknown; publish_mode?: string | null };

/** Innehållet besökarna ska se. */
export function publicContentOf(row: PublishRow): unknown {
  if (row.publish_mode === "draft" && isValidSiteContent(row.live_content)) return row.live_content;
  return row.content;
}

/** JSON med sorterade nycklar, så två likadana innehåll jämförs lika oavsett nyckelordning. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}

/** Finns det ändringar i arbetskopian som inte är publicerade än? */
export function hasUnpublishedChanges(content: SiteContent | unknown, row: PublishRow & { status?: string | null }): boolean {
  if (row.publish_mode !== "draft" || row.status !== "live") return false;
  if (!isValidSiteContent(row.live_content)) return false;
  return stableStringify(content) !== stableStringify(row.live_content);
}
