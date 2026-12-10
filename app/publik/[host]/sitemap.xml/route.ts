import { extraLanguagesOf, findPublicSite } from "@/lib/publicSite";

export const dynamic = "force-dynamic";

// Alla sidor på huvudspråket och på varje extra språk, med hreflang-länkar
// mellan språkversionerna så sökmotorer kopplar ihop dem.
export async function GET(_req: Request, { params }: { params: { host: string } }) {
  const host = decodeURIComponent(params.host);
  const found = await findPublicSite({ host });
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const entries: string[] = [];
  if (found.state === "live") {
    const main = found.site.language || "sv";
    const extras = extraLanguagesOf(found.site);
    const url = (lang: string, p: string) => `https://${host}${lang === main ? "" : `/${lang}`}${p === "/" ? "" : p}`;
    const codes = [main, ...extras];
    for (const pg of found.site.content.pages) {
      for (const code of codes) {
        const alts =
          extras.length > 0
            ? codes.map((c) => `\n    <xhtml:link rel="alternate" hreflang="${c}" href="${esc(url(c, pg.path))}"/>`).join("") +
              `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(url(main, pg.path))}"/>`
            : "";
        entries.push(`  <url>\n    <loc>${esc(url(code, pg.path))}</loc>${alts}\n  </url>`);
      }
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
