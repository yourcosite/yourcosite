import { inDemo } from "@/lib/demoStore";
import { createAdminClient } from "@/lib/supabase/admin";

// Loggar verklig förbrukning för varje AI-anrop (tabellen ai_usage), så att
// admin kan se vad varje kund faktiskt kostar. Priser i dollar per miljon
// tokens (Anthropics prislista); räkna om här om priserna ändras.
const PRICES: { match: RegExp; in: number; out: number; cacheRead: number; cacheWrite: number }[] = [
  { match: /haiku/i, in: 1, out: 5, cacheRead: 0.1, cacheWrite: 1.25 },
  { match: /./, in: 2, out: 10, cacheRead: 0.2, cacheWrite: 2.5 }, // Sonnet 5 / 5.5
];

type Usage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function costUsd(model: string, u: Usage): number {
  const p = PRICES.find((x) => x.match.test(model)) ?? PRICES[PRICES.length - 1];
  const inp = u.input_tokens ?? 0;
  const out = u.output_tokens ?? 0;
  const cr = u.cache_read_input_tokens ?? 0;
  const cw = u.cache_creation_input_tokens ?? 0;
  return (inp * p.in + out * p.out + cr * p.cacheRead + cw * p.cacheWrite) / 1_000_000;
}

// Sväljer alla fel — loggningen får aldrig stoppa ett riktigt anrop.
export async function logAiUsage(opts: {
  kind: "generate" | "edit" | "news" | "terms" | "translate" | "share";
  model: string;
  usage: Usage | null | undefined;
  userId?: string | null;
  siteId?: string | null;
}): Promise<void> {
  try {
    if (!opts.usage || inDemo()) return;
    const u = opts.usage;
    await createAdminClient().from("ai_usage").insert({
      user_id: opts.userId ?? null,
      site_id: opts.siteId ?? null,
      kind: opts.kind,
      model: opts.model,
      input_tokens: u.input_tokens ?? 0,
      output_tokens: u.output_tokens ?? 0,
      cache_read_tokens: u.cache_read_input_tokens ?? 0,
      cache_write_tokens: u.cache_creation_input_tokens ?? 0,
      cost_usd: costUsd(opts.model, u),
    });
  } catch (e) {
    console.error("[aiUsage] kunde inte logga", e);
  }
}

// Reservkurs (kronor per dollar) om kurskällan inte svarar.
export const USD_SEK = 10;

// Riktiga dagskurser USD till SEK (ECB via frankfurter.app, gratis, ingen
// nyckel). Cachas i en timme. rateFor(tidpunkt) ger kursen för just den dagen;
// helger och helgdagar (då ECB inte publicerar) får senaste kurs före dagen.
// Svarar källan inte används USD_SEK och `live` blir false.
export type DailyRates = { rateFor: (iso: string) => number; avg: number; live: boolean };

export async function usdSekDaily(from: Date, to: Date = new Date()): Promise<DailyRates> {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const end = to.getTime() > Date.now() ? new Date() : to;
  // Hämta en vecka före start så att en månad som börjar på en helg ändå får en kurs.
  const start = new Date(from.getTime() - 7 * 86400000);
  try {
    const res = await fetch(`https://api.frankfurter.app/${day(start)}..${day(end)}?from=USD&to=SEK`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const json = (await res.json()) as { rates?: Record<string, { SEK?: number }> };
    const entries = Object.entries(json.rates ?? {})
      .map(([d, r]) => [d, r.SEK] as [string, number | undefined])
      .filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));
    if (!entries.length) throw new Error("tomt svar");
    const inRange = entries.filter(([d]) => d >= day(from));
    const avgSrc = inRange.length ? inRange : entries;
    return {
      live: true,
      avg: avgSrc.reduce((a, [, v]) => a + v, 0) / avgSrc.length,
      rateFor: (iso) => {
        const d = iso.slice(0, 10);
        let last = entries[0][1];
        for (const [ed, v] of entries) {
          if (ed <= d) last = v;
          else break;
        }
        return last;
      },
    };
  } catch (e) {
    console.error("[aiUsage] kunde inte hämta växelkurser", e);
    return { rateFor: () => USD_SEK, avg: USD_SEK, live: false };
  }
}
