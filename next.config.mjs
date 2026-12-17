/** @type {import('next').NextConfig} */
const supabaseHost = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").hostname; } catch { return ""; } })();

const nextConfig = {
  reactStrictMode: true,
  // Bildtjänsten används för kundernas bilder i vår egen Supabase-lagring (lib/imgSrc.ts).
  images: {
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }] : [],
    minimumCacheTTL: 60 * 60 * 24 * 7,
  },
  experimental: {
    // Webbläsaren som tar skärmdumpar av kundsajter till startsidan (lib/siteScreenshot.ts).
    serverComponentsExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
    outputFileTracingIncludes: {
      "/api/sites/showcase": ["./node_modules/@sparticuz/chromium/bin/**"],
      "/api/showcase/ensure": ["./node_modules/@sparticuz/chromium/bin/**"],
    },
    // Next.js cachar annars en redan besökt sidas serverrenderade innehåll
    // i webbläsaren i 30s (även för dynamiska sidor) och återanvänder den
    // cachen vid klick-navigering — exakt det som gjorde att en nybyggd
    // sajts bilder på /webbplats bara syntes efter en hård omladdning.
    // Stänger av den cachen helt så varje sidnavigering alltid hämtar
    // sajtens senaste innehåll.
    staleTimes: { dynamic: 0, static: 0 },
  },
};

// Säkerhetsrubriker på alla svar. Ingen strikt Content-Security-Policy än,
// eftersom kundsajter får ha egna spårningskoder och inbäddningar.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

// Strikt Content-Security-Policy för appens inloggade delar (inte kundsajterna,
// som får ha egna spårningskoder). Körs i RAPPORTLÄGE: ingenting blockeras, men
// överträdelser loggas via /api/csp-report så policyn kan finslipas innan den
// görs tvingande. Inline-skript tillåts tills nonces införs.
const appCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://js.stripe.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' ${supabaseHost ? `https://${supabaseHost} wss://${supabaseHost}` : ""} https://api.stripe.com`,
  "frame-src 'self' https://js.stripe.com https://hooks.stripe.com",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "report-uri /api/csp-report",
].join("; ");
const appPrefixes = ["admin", "dashboard", "redigera", "sidor", "bokningar", "installningar", "fakturering", "support", "nyheter", "forbattra", "bygger", "forslag", "webbplats"];

nextConfig.headers = async () => [
  { source: "/:path*", headers: securityHeaders },
  ...appPrefixes.map((p) => ({ source: `/${p}/:path*`, headers: [{ key: "Content-Security-Policy-Report-Only", value: appCsp }] })),
  // Inloggade delar och adminportalen ska aldrig hamna i sökmotorer.
  ...["admin", "dashboard", "redigera", "sidor", "bokningar", "installningar", "fakturering", "avboka", "support"].map((p) => ({
    source: `/${p}/:path*`,
    headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
  })),
];

export default nextConfig;
