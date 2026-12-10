"use client";

import { rich } from "@/lib/i18n/rich";
import { useT, useLocale } from "@/components/I18nProvider";
import { BCP47 } from "@/lib/i18n/country";
import Link from "next/link";
import { useState } from "react";
import { addDays, addMonths, dayKeyOf, STAT_VIEWS, type Bucket, type StatsResult, type StatView } from "@/lib/siteStats";

type FormSubmission = {
  id: string;
  pagePath: string;
  name: string | null;
  email: string | null;
  message: string;
  createdAt: string;
};

const VIEW_LABELS: Record<StatView, string> = { "7": "7 dagar", "30": "30 dagar", "90": "90 dagar", months: "Månader", custom: "Eget intervall" };

export default function StatistikClient({ stats, formSubmissions }: { stats: StatsResult; formSubmissions: FormSubmission[] }) {
  const t = useT();
  const locale = useLocale();
  const bcp = BCP47[locale] ?? "sv-SE";
  const [hover, setHover] = useState<number | null>(null);
  const [showRange, setShowRange] = useState(stats.view === "custom");
  const { buckets, totals, previous, devices, channels, granularity } = stats;

  const label = (key: string, style: "short" | "long" = "short") =>
    granularity === "month"
      ? new Date(key + "-01T12:00:00Z").toLocaleDateString(bcp, { month: style === "long" ? "long" : "short", year: "2-digit", timeZone: "UTC" })
      : new Date(key + "T12:00:00Z").toLocaleDateString(bcp, { day: "numeric", month: "short", timeZone: "UTC" });
  const monthLabel = (key: string) => new Date(key + "-01T12:00:00Z").toLocaleDateString(bcp, { month: "long", year: "numeric", timeZone: "UTC" });

  const max = Math.max(1, ...buckets.map((b) => b.views));
  // Snitt sidvisningar per dag (eller månad), så rutan följer vald period.
  const avgPerBucket = buckets.length ? Math.round((totals.views / buckets.length) * 10) / 10 : 0;
  const pagesPerVisit = totals.visits > 0 ? Math.round((totals.views / totals.visits) * 10) / 10 : 0;
  const todayKey = dayKeyOf(new Date());
  const monthStart = todayKey.slice(0, 7) + "-01";
  const lastMonthStart = addMonths(todayKey.slice(0, 7), -1) + "-01";
  const lastMonthEnd = addDays(monthStart, -1);
  const n = (v: number) => v.toLocaleString(bcp);

  // Förändring mot föregående period. "ny" när det inte fanns något att jämföra med.
  const delta = (cur: number, prev: number | undefined) => {
    if (!previous || prev === undefined) return null;
    if (prev === 0) return cur > 0 ? { text: t("ny"), tone: "up" as const } : null;
    const pct = Math.round(((cur - prev) / prev) * 100);
    if (pct === 0) return { text: "0 %", tone: "flat" as const };
    return { text: `${pct > 0 ? "+" : "−"}${Math.abs(pct)} %`, tone: pct > 0 ? ("up" as const) : ("down" as const) };
  };
  const Delta = ({ d }: { d: ReturnType<typeof delta> }) =>
    d ? (
      <span className={`ml-2 text-[11.5px] font-semibold ${d.tone === "up" ? "text-green-700" : d.tone === "down" ? "text-red-700" : "text-ink-dim"}`} title={t("Jämfört med föregående period")}>
        {d.text}
      </span>
    ) : null;

  const deviceTotal = devices.desktop + devices.mobile + devices.tablet;
  const channelTotal = channels.direct + channels.search + channels.social + channels.other;
  const weekdayMax = Math.max(1, ...stats.weekdays);
  const weekdayNames = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i, 12)).toLocaleDateString(bcp, { weekday: "short", timeZone: "UTC" }));
  const langName = (code: string) => {
    try {
      return new Intl.DisplayNames([bcp], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };

  const Bars = ({ rows, total }: { rows: { name: string; count: number }[]; total?: number }) => {
    const m = Math.max(1, ...rows.map((r) => r.count));
    return (
      <div className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <div key={r.name}>
            <div className="flex items-center justify-between text-[12.5px] mb-1">
              <span className="font-medium truncate">{r.name}</span>
              <span className="text-ink-dim flex-shrink-0 ml-2">
                {n(r.count)}
                {total ? ` · ${Math.round((r.count / total) * 100)} %` : ""}
              </span>
            </div>
            <div className="h-1.5 bg-bg rounded-full overflow-hidden">
              <div className="h-full bg-accent rounded-full" style={{ width: `${(r.count / m) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    );
  };
  const Card = ({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) => (
    <div className={`bg-surface border border-line rounded-2xl p-5 ${className}`}>
      <div className="text-[13.5px] font-semibold mb-3.5">{title}</div>
      {children}
    </div>
  );
  const empty = <p className="text-[12.5px] text-ink-dim">{t("Inga sidvisningar än.")}</p>;

  const sourceRows = stats.sources.map((s) => ({ name: s.name || t("Direkt eller okänd källa"), count: s.count }));
  const channelRows = [
    { name: t("Direkt"), count: channels.direct },
    { name: t("Sök"), count: channels.search },
    { name: t("Sociala medier"), count: channels.social },
    { name: t("Andra webbplatser"), count: channels.other },
  ].filter((r) => r.count > 0);
  const deviceRows = [
    { name: t("Mobil"), count: devices.mobile },
    { name: t("Dator"), count: devices.desktop },
    { name: t("Surfplatta"), count: devices.tablet },
  ].filter((r) => r.count > 0);

  // Månadstabellen: jämför varje månad med månaden före och samma månad året innan.
  const monthMap = new Map<string, Bucket>(stats.months.map((m) => [m.key, m]));
  const thisMonthKey = stats.months[stats.months.length - 1]?.key;
  const monthRows = thisMonthKey
    ? Array.from({ length: 12 }, (_, i) => {
        const key = addMonths(thisMonthKey, -i);
        const cur = monthMap.get(key)!;
        const prevM = monthMap.get(addMonths(key, -1));
        const prevY = monthMap.get(addMonths(key, -12));
        const pct = (a: number, b?: number) => (b && b > 0 ? Math.round(((a - b) / b) * 100) : null);
        return { key, cur, mom: pct(cur.views, prevM?.views), yoy: pct(cur.views, prevY?.views) };
      })
    : [];
  const pctCell = (v: number | null) =>
    v === null ? <span className="text-ink-dim">–</span> : <span className={v > 0 ? "text-green-700" : v < 0 ? "text-red-700" : "text-ink-dim"}>{v > 0 ? "+" : v < 0 ? "−" : ""}{Math.abs(v)} %</span>;

  return (
    <div className="flex flex-col gap-6">
      {/* Period */}
      <div className="flex flex-col gap-3">
        <div className="flex gap-1.5 flex-wrap" role="tablist" aria-label={t("Period")}>
          {STAT_VIEWS.map((v) => (
            <Link
              key={v}
              href={`/statistik?period=${v}`}
              scroll={false}
              role="tab"
              aria-selected={stats.view === v}
              className={`rounded-full px-4 py-1.5 text-[13px] font-semibold border ${stats.view === v ? "bg-ink text-white border-ink" : "bg-surface text-ink border-line hover:border-ink-dim"}`}
            >
              {t(VIEW_LABELS[v])}
            </Link>
          ))}
          <button
            type="button"
            role="tab"
            aria-selected={stats.view === "custom"}
            onClick={() => setShowRange((v) => !v)}
            className={`rounded-full px-4 py-1.5 text-[13px] font-semibold border ${stats.view === "custom" ? "bg-ink text-white border-ink" : "bg-surface text-ink border-line hover:border-ink-dim"}`}
          >
            {t(VIEW_LABELS.custom)}
          </button>
        </div>
        {showRange && (
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3 bg-surface border border-line rounded-2xl p-4">
            <form action="/statistik" method="get" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="period" value="custom" />
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-dim">
                {t("Från")}
                <input type="date" name="from" required defaultValue={stats.range.from} max={todayKey} className="border border-line rounded-lg px-3 py-1.5 text-[13px] text-ink bg-bg" />
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-dim">
                {t("Till")}
                <input type="date" name="to" required defaultValue={stats.range.to} max={todayKey} className="border border-line rounded-lg px-3 py-1.5 text-[13px] text-ink bg-bg" />
              </label>
              <button type="submit" className="rounded-full bg-ink text-white px-5 py-2 text-[13px] font-semibold">{t("Visa")}</button>
            </form>
            <div className="flex gap-1.5 flex-wrap">
              <Link href={`/statistik?period=custom&from=${monthStart}&to=${todayKey}`} className="rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold border border-line hover:border-ink-dim">{t("Denna månad")}</Link>
              <Link href={`/statistik?period=custom&from=${lastMonthStart}&to=${lastMonthEnd}`} className="rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold border border-line hover:border-ink-dim">{t("Förra månaden")}</Link>
            </div>
          </div>
        )}
      </div>

      {/* Stat-brickor, med jämförelse mot föregående period på en egen rad */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {[
          { label: t("Besök"), value: n(totals.visits), cur: totals.visits, prev: previous?.visits, fmt: n },
          { label: t("Sidvisningar"), value: n(totals.views), cur: totals.views, prev: previous?.views, fmt: n },
          {
            label: t("Sidor per besök"),
            value: pagesPerVisit.toLocaleString(bcp),
            cur: pagesPerVisit,
            prev: previous && previous.visits > 0 ? Math.round((previous.views / previous.visits) * 10) / 10 : undefined,
            fmt: (v: number) => v.toLocaleString(bcp),
          },
          {
            label: granularity === "month" ? t("Snitt per månad") : t("Snitt per dag"),
            value: avgPerBucket.toLocaleString(bcp, { maximumFractionDigits: 1 }),
            cur: avgPerBucket,
            prev: previous ? Math.round((previous.views / Math.max(1, buckets.length)) * 10) / 10 : undefined,
            fmt: (v: number) => v.toLocaleString(bcp, { maximumFractionDigits: 1 }),
          },
        ].map((c) => (
          <div key={c.label} className="bg-surface border border-line rounded-2xl p-5">
            <div className="text-[12px] text-ink-dim font-semibold mb-1.5">{c.label}</div>
            <div className="text-[26px] font-medium">{c.value}</div>
            <div className="text-[11.5px] text-ink-dim mt-1.5 min-h-[16px]">
              {c.prev === undefined ? (
                t("Inget att jämföra med")
              ) : (
                <>
                  {rich(t, "Föregående: {v1}", {}, { v1: c.fmt(c.prev) })}
                  <Delta d={delta(c.cur, c.prev)} />
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Stapeldiagram: sidvisningar (ljus) med besök (mörk) ovanpå */}
      <div className="bg-surface border border-line rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <div className="text-[13.5px] font-semibold">{granularity === "month" ? t("Sidvisningar och besök per månad") : t("Sidvisningar och besök per dag")}</div>
          <div className="flex items-center gap-3 text-[11.5px] text-ink-dim">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent opacity-45" />{t("Sidvisningar")}</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent" />{t("Besök")}</span>
          </div>
        </div>
        <div className="text-[10.5px] text-ink-dim mb-1">{n(max)}</div>
        <div className="relative flex items-end gap-[3px] h-[160px]">
          {buckets.map((b, i) => (
            <div
              key={b.key}
              className="flex-1 h-full flex items-end relative"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover((h) => (h === i ? null : h))}
            >
              {hover === i && (
                <div className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 bg-ink text-white text-[11px] font-semibold px-2 py-1 rounded-md whitespace-nowrap z-10 pointer-events-none">
                  {label(b.key, "long")} · {n(b.visits)} {t("Besök").toLowerCase()} · {n(b.views)} {t("Sidvisningar").toLowerCase()}
                </div>
              )}
              <div className="relative w-full" style={{ height: `${Math.max(1.5, (b.views / max) * 100)}%` }}>
                <div className="absolute inset-0 rounded-t-[4px] bg-accent transition-opacity" style={{ opacity: hover === null || hover === i ? 0.45 : 0.2 }} />
                <div className="absolute bottom-0 left-0 right-0 rounded-t-[4px] bg-accent transition-opacity" style={{ height: b.views ? `${(b.visits / b.views) * 100}%` : 0, opacity: hover === null || hover === i ? 1 : 0.45 }} />
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-between mt-2 text-[10.5px] text-ink-dim">
          <span>{buckets[0] && label(buckets[0].key)}</span>
          <span>{buckets.length > 0 && label(buckets[buckets.length - 1].key)}</span>
        </div>
      </div>

      {/* Månad för månad */}
      {granularity === "month" && (
        <Card title={t("Månad för månad")}>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] min-w-[460px]">
              <thead>
                <tr className="text-left text-ink-dim">
                  <th className="font-semibold pb-2">{t("Månad")}</th>
                  <th className="font-semibold pb-2 text-right">{t("Besök")}</th>
                  <th className="font-semibold pb-2 text-right">{t("Sidvisningar")}</th>
                  <th className="font-semibold pb-2 text-right">{t("mot månaden före")}</th>
                  <th className="font-semibold pb-2 text-right">{t("mot samma månad förra året")}</th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map((r) => (
                  <tr key={r.key} className="border-t border-line">
                    <td className="py-2 font-medium capitalize">{monthLabel(r.key)}</td>
                    <td className="py-2 text-right">{n(r.cur.visits)}</td>
                    <td className="py-2 text-right">{n(r.cur.views)}</td>
                    <td className="py-2 text-right">{pctCell(r.mom)}</td>
                    <td className="py-2 text-right">{pctCell(r.yoy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid sm:grid-cols-2 gap-3.5">
        <Card title={t("Kanaler")}>
          {channelRows.length === 0 ? empty : <Bars rows={channelRows} total={channelTotal} />}
        </Card>
        <Card title={t("Enheter")}>
          {deviceRows.length === 0 ? (
            empty
          ) : (
            <>
              <Bars rows={deviceRows} total={deviceTotal} />
              {stats.firstDeviceDate && (
                <p className="text-[11.5px] text-ink-dim mt-3">{rich(t, "Enhetsdata samlas in sedan {v1}.", {}, { v1: new Date(stats.firstDeviceDate + "T12:00:00Z").toLocaleDateString(bcp, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) })}</p>
              )}
            </>
          )}
        </Card>
        <Card title={t("Mest besökta sidor")}>
          {stats.pages.length === 0 ? empty : <Bars rows={stats.pages.map((p) => ({ name: p.path, count: p.count }))} />}
        </Card>
        <Card title={t("Ingångssidor")}>
          {stats.entryPages.length === 0 ? empty : <Bars rows={stats.entryPages.map((p) => ({ name: p.path, count: p.count }))} />}
        </Card>
        <Card title={t("Källor")}>
          {sourceRows.length === 0 ? empty : <Bars rows={sourceRows} />}
        </Card>
        <Card title={t("Veckodagar")}>
          <div className="flex items-end gap-2 h-[110px]">
            {stats.weekdays.map((v, i) => (
              <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={`${weekdayNames[i]}: ${n(v)}`}>
                <div className="w-full rounded-t-[4px] bg-accent" style={{ height: `${Math.max(2, (v / weekdayMax) * 100)}%` }} />
                <span className="text-[10.5px] text-ink-dim capitalize">{weekdayNames[i]}</span>
              </div>
            ))}
          </div>
        </Card>
        {stats.campaigns.length > 0 && (
          <Card title={t("Kampanjer")}>
            <Bars rows={stats.campaigns.map((c) => ({ name: c.name, count: c.count }))} />
          </Card>
        )}
        {stats.languages && stats.languages.length > 1 && (
          <Card title={t("Språk")}>
            <Bars rows={stats.languages.map((l) => ({ name: langName(l.lang), count: l.count }))} total={stats.languages.reduce((a, l) => a + l.count, 0)} />
          </Card>
        )}
      </div>

      <p className="text-[11.5px] text-ink-dim leading-relaxed">
        {t("Ett besök räknas när någon kommer till sajten utifrån: från sök, sociala medier, en annan webbplats eller direkt. Klick mellan sajtens egna sidor är sidvisningar men inga nya besök. Robotar och besök som startar i YourCoSite, som dina egna test, räknas bort. Dagarna räknas i svensk tid.")}
      </p>

      {/* Inskickade kontaktformulär (lib/contentModel.ts, "contactForm") —
          visas bara om kunden faktiskt lagt in en sådan sektion och fått
          minst ett svar. */}
      {formSubmissions.length > 0 && (
        <div className="bg-surface border border-line rounded-2xl p-5">
          <div className="text-[13.5px] font-semibold mb-3.5">{t("Formulärsvar")}</div>
          <div className="flex flex-col gap-3">
            {formSubmissions.map((s) => (
              <div key={s.id} className="border border-line rounded-xl p-4">
                <div className="flex items-center justify-between gap-3 mb-1.5">
                  <span className="text-[13px] font-semibold truncate">
                    {s.name || t("Namnlös")}
                    {s.email ? ` · ${s.email}` : ""}
                  </span>
                  <span className="text-[11.5px] text-ink-dim flex-shrink-0">
                    {new Date(s.createdAt).toLocaleString(BCP47[locale] ?? "sv-SE", { dateStyle: "short", timeStyle: "short" })}
                  </span>
                </div>
                <p className="text-[13px] text-ink-dim whitespace-pre-wrap">{s.message}</p>
                <div className="text-[11px] text-ink-dim mt-1.5">{rich(t, "Sidan {v1}", {}, { v1: s.pagePath })}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
