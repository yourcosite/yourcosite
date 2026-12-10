// Beräknar kundens statistik (/statistik) ur råa sidvisningar. Ren funktion
// utan databasanrop, så den är lätt att resonera om och testa.
//
// Principer:
// - Dagar och månader räknas i svensk tid, inte UTC (annars hamnar besök efter
//   midnatt på fel dag).
// - Ett BESÖK räknas när någon kommer in utifrån: ingen referrer (direkt) eller
//   en referrer som inte är sajten själv. Klick mellan sajtens egna sidor är
//   sidvisningar men inga nya besök.
// - Visningar som startar i YourCoSite (redigeraren, "Visa sajt", våra egna
//   test) är kundens/vår egen trafik och räknas bort helt.

export type StatRow = { path: string; referrer: string | null; visited_at: string; device?: string | null; campaign?: string | null };
export type StatView = "7" | "30" | "90" | "months" | "custom";
export const STAT_VIEWS: StatView[] = ["7", "30", "90", "months"];
// Eget intervall: högst ett år åt gången, och inte längre bakåt än statistiken sparas.
export const MAX_CUSTOM_DAYS = 366;
export const MAX_LOOKBACK_DAYS = 731;
const DAILY_UP_TO = 120; // längre intervall visas per månad

const TZ = "Europe/Stockholm";
const dayFmt = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
export const dayKeyOf = (d: Date) => dayFmt.format(d); // "2026-12-10"
export const addDays = (key: string, n: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
export const addMonths = (mkey: string, n: number) => {
  const [y, m] = mkey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 864e5) + 1;

export const hostOf = (u: string | null | undefined) => {
  if (!u) return "";
  try {
    return new URL(u.includes("://") ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

const PLATFORM_HOSTS = new Set(["yourcosite.com", "yourcosite.vercel.app"]);
const SEARCH = /(^|\.)(google|bing|duckduckgo|ecosia|yahoo|yandex|startpage|qwant|brave|baidu|eniro|kvasir)\./i;
const SOCIAL = /(^|\.)(facebook|fb|instagram|linkedin|lnkd|twitter|x|t|pinterest|tiktok|youtube|youtu|reddit|snapchat|threads|whatsapp|messenger)\.(com|me|co|be|in|net)$/i;
export type Channel = "direct" | "search" | "social" | "other";
export function channelOf(host: string): Channel {
  if (!host) return "direct";
  if (SEARCH.test(host + ".")) return "search";
  if (SOCIAL.test(host)) return "social";
  return "other";
}

export type Bucket = { key: string; views: number; visits: number };
export type StatsResult = {
  view: StatView;
  range: { from: string; to: string }; // dagar som visas
  granularity: "day" | "month";
  buckets: Bucket[];
  totals: { views: number; visits: number; today: number };
  previous: { views: number; visits: number } | null;
  devices: { desktop: number; mobile: number; tablet: number; unknown: number };
  firstDeviceDate: string | null;
  channels: Record<Channel, number>;
  sources: { name: string; count: number }[];
  campaigns: { name: string; count: number }[];
  pages: { path: string; count: number }[];
  entryPages: { path: string; count: number }[];
  weekdays: number[]; // sidvisningar, måndag först
  languages: { lang: string; count: number }[] | null;
  months: Bucket[]; // upp till 24 månader, äldst först (för jämförelsetabellen)
  sinceKey: string; // äldsta dag som behöver hämtas
};

/** Äldsta dag (UTC-datum) som behöver hämtas för en vy. */
export function sinceFor(view: StatView, now = new Date(), range?: { from: string; to: string }): string {
  const today = dayKeyOf(now);
  if (view === "custom" && range) {
    const n = daysBetween(range.from, range.to);
    return addDays(range.from, -n - 1);
  }
  if (view === "months") return addMonths(today.slice(0, 7), -24) + "-01";
  const n = Number(view);
  return addDays(today, -(2 * n - 1) - 1);
}

export function computeStats(opts: {
  rows: StatRow[];
  view: StatView;
  siteHosts: string[]; // sajtens egna adresser
  languages?: string[]; // sajtens extra språk (prefix i sökvägen)
  mainLanguage?: string;
  range?: { from: string; to: string }; // för view "custom"
  now?: Date;
}): StatsResult {
  const { rows, view } = opts;
  const now = opts.now ?? new Date();
  const own = new Set(opts.siteHosts.map((h) => hostOf(h)).filter(Boolean));
  const today = dayKeyOf(now);
  const thisMonth = today.slice(0, 7);
  const custom = view === "custom" && opts.range ? opts.range : null;
  const customDays = custom ? daysBetween(custom.from, custom.to) : 0;
  const granularity = view === "months" || (custom && customDays > DAILY_UP_TO) ? "month" : "day";

  // Fönster för nuvarande och föregående period.
  let curFrom: string, curTo: string, prevFrom: string, prevTo: string;
  if (view === "months") {
    curFrom = addMonths(thisMonth, -11) + "-01";
    curTo = addDays(addMonths(thisMonth, 1) + "-01", -1);
    prevFrom = addMonths(thisMonth, -23) + "-01";
    prevTo = addDays(curFrom, -1);
  } else if (custom) {
    curFrom = custom.from;
    curTo = custom.to;
    prevFrom = addDays(custom.from, -customDays);
    prevTo = addDays(custom.from, -1);
  } else {
    const n = Number(view);
    curFrom = addDays(today, -(n - 1));
    curTo = today;
    prevFrom = addDays(today, -(2 * n - 1));
    prevTo = addDays(curFrom, -1);
  }

  const byBucket = new Map<string, Bucket>();
  if (view === "months") {
    for (let i = 11; i >= 0; i--) {
      const k = addMonths(thisMonth, -i);
      byBucket.set(k, { key: k, views: 0, visits: 0 });
    }
  } else if (custom && granularity === "month") {
    for (let k = curFrom.slice(0, 7); k <= curTo.slice(0, 7); k = addMonths(k, 1)) byBucket.set(k, { key: k, views: 0, visits: 0 });
  } else if (custom) {
    for (let k = curFrom; k <= curTo; k = addDays(k, 1)) byBucket.set(k, { key: k, views: 0, visits: 0 });
  } else {
    const n = Number(view);
    for (let i = n - 1; i >= 0; i--) {
      const k = addDays(today, -i);
      byBucket.set(k, { key: k, views: 0, visits: 0 });
    }
  }
  const monthly = new Map<string, Bucket>();
  for (let i = 23; i >= 0; i--) {
    const k = addMonths(thisMonth, -i);
    monthly.set(k, { key: k, views: 0, visits: 0 });
  }

  const totals = { views: 0, visits: 0, today: 0 };
  const previous = { views: 0, visits: 0 };
  const devices = { desktop: 0, mobile: 0, tablet: 0, unknown: 0 };
  let firstDeviceDate: string | null = null;
  const channels: Record<Channel, number> = { direct: 0, search: 0, social: 0, other: 0 };
  const sources = new Map<string, number>();
  const campaigns = new Map<string, number>();
  const pages = new Map<string, number>();
  const entryPages = new Map<string, number>();
  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  const langs = new Map<string, number>();
  const langSet = new Set(opts.languages ?? []);
  const mainLang = opts.mainLanguage ?? "sv";

  for (const r of rows) {
    const refHost = hostOf(r.referrer);
    if (refHost && PLATFORM_HOSTS.has(refHost)) continue; // egen trafik
    const day = dayKeyOf(new Date(r.visited_at));
    const isEntry = !refHost || !own.has(refHost);

    const m = monthly.get(day.slice(0, 7));
    if (m) {
      m.views += 1;
      if (isEntry) m.visits += 1;
    }

    if (day >= prevFrom && day <= prevTo) {
      previous.views += 1;
      if (isEntry) previous.visits += 1;
      continue;
    }
    if (day < curFrom || day > curTo) continue;

    const b = byBucket.get(granularity === "month" ? day.slice(0, 7) : day);
    if (b) {
      b.views += 1;
      if (isEntry) b.visits += 1;
    }
    totals.views += 1;
    if (day === today) totals.today += 1;
    pages.set(r.path, (pages.get(r.path) ?? 0) + 1);
    weekdays[(new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7] += 1;

    const first = r.path.split("/")[1];
    const lang = langSet.has(first) ? first : mainLang;
    langs.set(lang, (langs.get(lang) ?? 0) + 1);

    if (r.device === "desktop" || r.device === "mobile" || r.device === "tablet") {
      devices[r.device] += 1;
      if (!firstDeviceDate || day < firstDeviceDate) firstDeviceDate = day;
    } else devices.unknown += 1;

    if (isEntry) {
      totals.visits += 1;
      entryPages.set(r.path, (entryPages.get(r.path) ?? 0) + 1);
      // Utan referrer (t.ex. Instagram-appen) avgör kampanjlänkens utm_source kanalen.
      const ch: Channel = refHost ? channelOf(refHost) : r.campaign ? channelOf(`${r.campaign.split(" / ")[0].toLowerCase()}.com`) === "direct" ? "other" : channelOf(`${r.campaign.split(" / ")[0].toLowerCase()}.com`) : "direct";
      channels[ch] += 1;
      sources.set(refHost, (sources.get(refHost) ?? 0) + 1);
      if (r.campaign) campaigns.set(r.campaign, (campaigns.get(r.campaign) ?? 0) + 1);
    }
  }

  const top = <K extends string>(map: Map<string, number>, n: number, key: K) =>
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, count]) => ({ [key]: k, count })) as any[];

  return {
    view,
    range: { from: curFrom, to: view === "months" || curTo > today ? (curTo > today ? today : curTo) : curTo },
    granularity,
    buckets: Array.from(byBucket.values()),
    totals,
    previous: previous.views + previous.visits > 0 ? previous : null,
    devices,
    firstDeviceDate,
    channels,
    sources: top(sources, 8, "name"),
    campaigns: top(campaigns, 6, "name"),
    pages: top(pages, 10, "path"),
    entryPages: top(entryPages, 6, "path"),
    weekdays,
    languages: langSet.size > 0 ? top(langs, 7, "lang") : null,
    months: Array.from(monthly.values()),
    sinceKey: sinceFor(view, now, opts.range),
  };
}
