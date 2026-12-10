import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { withErrorLog } from "@/lib/errorLog";

// Tar emot en sidvisning från PageviewBeacon (components/SitePreview.tsx).
// Publik rutt (besökare på en kundsajt är aldrig inloggade hos oss) —
// service role krävs därför, med en egen koll att siteId faktiskt är en
// riktig sajt, annars kunde vem som helst skriva skräprader med ett
// påhittat id. Ingen ägarkoll i övrigt behövs: det här ÄR publik
// besökstrafik, till skillnad från t.ex. support-meddelanden.
const MAX_FIELD_LENGTH = 300;
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|node-fetch|axios|go-http|java\/|okhttp|scrapy|httpclient/i;

async function POST_handler(request: Request) {
  const t = getT();
  const body = await request.json().catch(() => ({}));
  const siteId = typeof body.siteId === "string" ? body.siteId : "";
  if (!siteId) return NextResponse.json({ error: t("Saknar siteId.") }, { status: 400 });

  const path = typeof body.path === "string" && body.path ? body.path.slice(0, MAX_FIELD_LENGTH) : "/";
  // Bara referrerns ursprung (schema+host), aldrig hela URL:en — den kan
  // innehålla sökord, kampanjparametrar eller annat som inte behövs för en
  // enkel källa-lista och bara vore onödig datainsamling att spara rakt av.
  let referrer: string | null = null;
  if (typeof body.referrer === "string" && body.referrer) {
    try {
      referrer = new URL(body.referrer).origin.slice(0, MAX_FIELD_LENGTH);
    } catch {
      referrer = null;
    }
  }

  if (await rateLimited(`track:ip:${clientIp(request)}`, 300, 3600)) return NextResponse.json({ ok: true });

  const admin = createAdminClient();
  const { data: site } = await admin.from("sites").select("id").eq("id", siteId).maybeSingle();
  if (!site) return NextResponse.json({ error: t("Okänd sajt.") }, { status: 404 });

  // Robotar (sökmotorer, förhandsgranskare, övervakning) är inga besökare. De
  // kör ibland JavaScript och skulle annars blåsa upp siffrorna.
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT_RE.test(ua)) return NextResponse.json({ ok: true });
  const device = /iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua) ? "tablet" : /Mobi|iPhone|iPod|Android/i.test(ua) ? "mobile" : "desktop";
  const campaign = typeof body.utm === "string" && body.utm.trim() ? body.utm.trim().slice(0, 100) : null;

  // Nya fälten finns först när supabase/statistik-utokad.sql har körts. Innan
  // dess sparas visningen som förut, så mätningen aldrig stannar.
  const { error } = await admin.from("site_pageviews").insert({ site_id: siteId, path, referrer, device, campaign });
  if (error) await admin.from("site_pageviews").insert({ site_id: siteId, path, referrer });
  return NextResponse.json({ ok: true });
}

export const POST = withErrorLog("POST /api/analytics/track", POST_handler);
