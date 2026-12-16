import { publicContentOf } from "@/lib/publicContent";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteNewsArticles } from "@/lib/newsArticles";
import { isValidSiteContent, type SiteContent } from "@/lib/contentModel";
import SitePreview from "@/components/SitePreview";
import { HtmlLang, type SiteLanguageLink } from "@/components/SiteLanguageMenu";
import { applyTranslations, type SiteTranslations } from "@/lib/siteTranslateCore";
import { LOCALES, LOCALE_NAMES, isLocale } from "@/lib/i18n/config";
import { faviconFor, shareImageFor } from "@/lib/siteMeta";
import { isReservedSlug } from "@/lib/reservedSlugs";

// Publika sajter: vem som helst kan titta, bara sajter med status "live" visas.
// Två adresser går hit: <namn>.yourcosite.com (tjänstens egen subdomän) och
// kundens egna domän (middleware skriver om värdnamnet till /publik/<värd>). Läser med
// admin-klienten eftersom besökaren inte är inloggad.

export const normalizeHost = (h: string) => h.trim().toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");

/** "kund" för kund.yourcosite.com. Null för alla andra värdar och för reserverade namn. */
export function platformSubdomain(host: string): string | null {
  const m = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.yourcosite\.com$/.exec(host.trim().toLowerCase().replace(/:\d+$/, ""));
  if (!m || isReservedSlug(m[1])) return null;
  return m[1];
}

export type PublicSite = { id: string; name: string; content: SiteContent; language: string; currency: string; slug: string | null; custom_domain: string | null; custom_domain_status?: string | null; status: string; privacy_policy_mode: any; privacy_policy_file_url: any; privacy_policy_text: any; translations?: SiteTranslations | null };

export type PublicLookup = { state: "live"; site: PublicSite } | { state: "paused" } | { state: "none" };

export async function findPublicSite(by: { slug?: string; host?: string }): Promise<PublicLookup> {
  const admin = createAdminClient();
  let q = admin.from("sites").select("*").not("content", "is", null).limit(1);
  if (by.slug) q = q.ilike("slug", by.slug.replace(/[%_]/g, ""));
  else if (by.host) {
    const sub = platformSubdomain(by.host);
    if (sub) q = q.ilike("slug", sub);
    else if (/\.yourcosite\.com$/i.test(by.host.replace(/:\d+$/, ""))) return { state: "none" };
    else q = q.ilike("custom_domain", normalizeHost(by.host).replace(/[%_]/g, ""));
  } else return { state: "none" };
  const { data: row } = await q.maybeSingle();
  // I utkastläget ser besökarna senast publicerade versionen, inte arbetskopian.
  const data = row ? { ...row, content: publicContentOf(row) } : row;
  if (!data || !isValidSiteContent(data.content)) return { state: "none" };
  // Har sajten en aktiv egen domän visas den bara där, inte på subdomänen.
  if (by.host && platformSubdomain(by.host) && data.custom_domain && data.custom_domain_status === "active") return { state: "none" };
  if (data.status === "pausad") return { state: "paused" };
  if (data.status !== "live") return { state: "none" };
  return { state: "live", site: data as PublicSite };
}

export function pathFromSlug(slug?: string[]): string {
  return "/" + (slug?.join("/") || "");
}

// ---- Extra språk -------------------------------------------------------
// Varje extra språk (sites.translations) ligger under sitt eget prefix:
// /en/priser. Huvudspråket ligger kvar på roten (/priser). Ett språkprefix
// gäller bara om sajten faktiskt har det språket, så en sida som råkar heta
// "/en" påverkas inte.

const joinBase = (base: string, p: string) => (base === "/" ? p : `${base}${p === "/" ? "" : p}`);

/** Sajtens extra språk i fast ordning (huvudspråket räknas aldrig hit). */
export function extraLanguagesOf(site: Pick<PublicSite, "language" | "translations">): string[] {
  const main = site.language || "sv";
  const t = site.translations || {};
  return LOCALES.filter((l) => l !== main && isLocale(l) && !!t[l]);
}

/** Delar upp en sökväg i språk (eller null = huvudspråket) och sidans egen sökväg. */
export function splitSiteLang(site: Pick<PublicSite, "language" | "translations">, slug?: string[]): { lang: string | null; path: string } {
  const first = slug?.[0];
  if (first && extraLanguagesOf(site).includes(first)) return { lang: first, path: pathFromSlug(slug!.slice(1)) };
  return { lang: null, path: pathFromSlug(slug) };
}

/** Sajtens innehåll på det valda språket (eller oförändrat på huvudspråket). */
export function contentForLang(site: PublicSite, lang: string | null): SiteContent {
  const memo = lang ? site.translations?.[lang]?.memo : undefined;
  return memo ? applyTranslations(site.content, memo) : site.content;
}

/** Språkvalen för en sida: huvudspråket först, sedan de extra. */
export function languageLinksFor(site: PublicSite, lang: string | null, path: string, base: string): SiteLanguageLink[] {
  const extras = extraLanguagesOf(site);
  if (extras.length === 0) return [];
  const main = site.language || "sv";
  const current = lang ?? main;
  return [main, ...extras].map((code) => ({
    code,
    label: isLocale(code) ? LOCALE_NAMES[code] : code,
    href: joinBase(code === main ? base : joinBase(base, `/${code}`), path),
    current: code === current,
  }));
}

// origin = "https://<värd>" på en riktig adress (ger canonical och hreflang),
// null på den gamla gemensamma adressen.
export function publicMetadata(site: PublicSite, requestedPath: string, origin: string | null, index: boolean, lang: string | null = null): Metadata {
  const content = contentForLang(site, lang);
  const page = content.pages.find((p) => p.path === requestedPath) ?? content.pages[0];
  const title = page?.seoTitle || (page && page.path !== "/" && page.label ? `${page.label} | ${site.name}` : site.name);
  const description = page?.seoDescription || undefined;
  const prefixed = (code: string | null) => joinBase(code && code !== (site.language || "sv") ? `/${code}` : "/", requestedPath);
  const abs = (code: string | null) => `${origin}${prefixed(code) === "/" ? "" : prefixed(code)}`;
  const extras = extraLanguagesOf(site);
  const languages: Record<string, string> | undefined =
    origin && extras.length > 0
      ? { ...Object.fromEntries([site.language || "sv", ...extras].map((c) => [c, abs(c)])), "x-default": abs(null) }
      : undefined;
  return {
    title: { absolute: title },
    description,
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
    alternates: origin ? { canonical: abs(lang), languages } : undefined,
    icons: { icon: faviconFor(site), shortcut: faviconFor(site), apple: faviconFor(site) },
    openGraph: { title, description, siteName: site.name, type: "website", images: [{ url: shareImageFor(site) }] },
    twitter: { card: "summary_large_image", title, description, images: [shareImageFor(site)] },
  };
}

export async function renderPublicSite(site: PublicSite, requestedPath: string, basePath: string, cancelToken?: string, lang: string | null = null) {
  const admin = createAdminClient();
  const newsArticles = await getSiteNewsArticles(admin, site.id);
  return (
    <>
    <HtmlLang lang={lang ?? site.language ?? "sv"} />
    <SitePreview
      content={contentForLang(site, lang)}
      siteName={site.name}
      siteId={site.id}
      lang={(lang ?? site.language) as any}
      currency={site.currency as any}
      activePath={requestedPath}
      cancelToken={cancelToken}
      basePath={lang ? joinBase(basePath, `/${lang}`) : basePath}
      languageLinks={cancelToken ? [] : languageLinksFor(site, lang, requestedPath, basePath)}
      privacyPolicyMode={site.privacy_policy_mode}
      privacyPolicyFileUrl={site.privacy_policy_file_url}
      privacyPolicyText={site.privacy_policy_text}
      newsArticles={newsArticles}
    />
    </>
  );
}

export function UnavailablePage({ paused }: { paused?: boolean }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24, fontFamily: "system-ui, sans-serif", color: "#555" }}>
      {paused ? "Den här sajten är tillfälligt otillgänglig." : "Sajten hittades inte."}
    </div>
  );
}
