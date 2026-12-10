import { rich } from "@/lib/i18n/rich";
import { getT, getLocale } from "@/lib/i18n/server";
import { BCP47 } from "@/lib/i18n/country";
import Link from "next/link";
import AccountHeader from "@/components/AccountHeader";
import Footer from "@/components/Footer";
import StatistikClient from "./StatistikClient";
import { addDays, computeStats, dayKeyOf, daysBetween, MAX_CUSTOM_DAYS, MAX_LOOKBACK_DAYS, sinceFor, STAT_VIEWS, type StatRow, type StatView } from "@/lib/siteStats";
import { createClient } from "@/lib/supabase/server";
import { getCurrentPublishedSite } from "@/lib/supabase/currentSite";

export const dynamic = "force-dynamic";

// PostgREST ger som standard max 1 000 rader per fråga. Utan sidnumrering blev
// siffrorna tyst för låga så fort en sajt passerade det. Vi hämtar i sidor.
const PAGE_SIZE = 1000;
const MAX_ROWS = 400000;

export default async function StatistikPage({ searchParams }: { searchParams?: { period?: string; from?: string; to?: string } }) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Eget intervall (?period=custom&from=2026-11-01&to=2026-11-30): ogiltiga eller
  // för långa intervall begränsas i stället för att ge ett fel.
  const today = dayKeyOf(new Date());
  const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
  let range: { from: string; to: string } | undefined;
  if (searchParams?.period === "custom" && isDay(searchParams.from) && isDay(searchParams.to)) {
    let to = searchParams.to! > today ? today : searchParams.to!;
    let from = searchParams.from!;
    if (from > to) [from, to] = [to, from];
    const oldest = addDays(today, -MAX_LOOKBACK_DAYS);
    if (from < oldest) from = oldest;
    if (daysBetween(from, to) > MAX_CUSTOM_DAYS) from = addDays(to, -(MAX_CUSTOM_DAYS - 1));
    range = { from, to };
  }
  const view: StatView = range ? "custom" : STAT_VIEWS.includes(searchParams?.period as StatView) ? (searchParams!.period as StatView) : "30";

  let userName = t("Ditt konto");
  let userEmail = "";
  if (user) {
    userEmail = user.email ?? "";
    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();
    userName = profile?.full_name || userEmail;
  }
  const site = user ? await getCurrentPublishedSite(supabase, user.id) : null;

  let stats: ReturnType<typeof computeStats> | null = null;
  let formSubmissions: { id: string; pagePath: string; name: string | null; email: string | null; message: string; createdAt: string }[] = [];

  if (site) {
    const sinceIso = sinceFor(view, new Date(), range) + "T00:00:00Z";
    const rows: StatRow[] = [];
    // Nya fälten (device, campaign) finns först när supabase/statistik-utokad.sql
    // körts. Saknas de faller vi tillbaka på de gamla så sidan alltid fungerar.
    let columns = "path, referrer, visited_at, device, campaign";
    for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
      let { data, error } = await supabase
        .from("site_pageviews")
        .select(columns)
        .eq("site_id", site.id)
        .gte("visited_at", sinceIso)
        .order("visited_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error && columns.includes("device")) {
        columns = "path, referrer, visited_at";
        ({ data, error } = await supabase
          .from("site_pageviews")
          .select(columns)
          .eq("site_id", site.id)
          .gte("visited_at", sinceIso)
          .order("visited_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1));
      }
      if (error || !data) break;
      rows.push(...(data as unknown as StatRow[]));
      if (data.length < PAGE_SIZE) break;
    }

    const translations = (site.translations ?? {}) as Record<string, unknown>;
    stats = computeStats({
      rows,
      view,
      range,
      siteHosts: [site.custom_domain || "", site.slug ? `${String(site.slug).toLowerCase()}.yourcosite.com` : ""],
      languages: Object.keys(translations).filter((l) => l !== (site.language || "sv")),
      mainLanguage: site.language || "sv",
    });

    const { data: submissionRows } = await supabase
      .from("site_form_submissions")
      .select("id, page_path, name, email, message, created_at")
      .eq("site_id", site.id)
      .order("created_at", { ascending: false })
      .limit(50);

    formSubmissions = (submissionRows ?? []).map((r) => ({
      id: r.id,
      pagePath: r.page_path,
      name: r.name,
      email: r.email,
      message: r.message,
      createdAt: r.created_at,
    }));
  }

  return (
    <div className="min-h-screen bg-bg font-sans flex flex-col">
      <AccountHeader active="/statistik" userName={userName} userEmail={userEmail} />

      <div className="flex-1 px-6 md:px-12 py-10 max-w-[900px] w-full mx-auto">
        <h1 className="text-[28px] font-medium mb-1.5">{t("Statistik")}</h1>
        {!site || !stats ? (
          <p className="text-[14.5px] text-ink-dim mt-3">{rich(t, "Du har ingen genererad sajt ännu. <link>Gå till onboardingen</link>", { link: (c) => <Link href="/onboarding/1" className="font-semibold underline">{c}</Link> })}
          </p>
        ) : (
          <>
            <p className="text-[14.5px] text-ink-dim mb-6">{rich(t, "Besökare och sidvisningar för {v1}. Ingen cookie, inget besökar-id — vi sparar bara vilken sida, varifrån och vilken sorts enhet.", {}, { v1: site.name })}</p>
            <StatistikClient stats={stats} formSubmissions={formSubmissions} />
          </>
        )}
      </div>
      <Footer />
    </div>
  );
}
