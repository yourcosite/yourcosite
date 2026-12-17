import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { impersonatingCustomer } from "@/lib/impersonationEdge";
import { hasActiveCardBilling, isCardOnlyProfile } from "@/lib/cardOnly";
import { aalOfToken, hasVerifiedFactor } from "@/lib/supabase/aal";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_HEADER, isLocale, isLocalizedPath, localizedPath, matchLocale, splitLocalePrefix } from "@/lib/i18n/config";

// Sidor som kräver att man är inloggad som kund.
const PROTECTED_PREFIXES = [
  "/dashboard",
  "/redigera",
  "/sidor",
  "/nyheter",
  "/forbattra",
  "/bokningar",
  "/installningar",
  "/fakturering",
  "/onboarding",
  "/bygger",
  "/forslag",
  "/webbplats",
  "/forhandsgranska",
  "/support",
];

// Sidor som kräver att man är inloggad som admin.
const ADMIN_PREFIXES = ["/admin"];
// Exakt mapp eller undersida: "/sidor" ska inte träffa en kunds adress "/sidor-och-mer".
const hasPrefix = (path: string, p: string) => path === p || path.startsWith(p + "/");

// Nya konton (kort-only) kommer inte in i onboardingen, kundzonen eller
// redigeraren förrän kortet är inlagt. Fakturering, inställningar och demon
// är alltid öppna så att man kan betala eller prova först.
const PAYMENT_GATED_PREFIXES = ["/dashboard", "/redigera", "/bygger", "/onboarding", "/sidor", "/nyheter", "/forbattra", "/bokningar", "/forslag", "/forhandsgranska", "/skapa-konto/valkommen"];

const ADMIN_LOGIN_PATH = "/admin/logga-in";
const ADMIN_2FA_PATH = "/admin/tvafaktor";

// Värdnamn som tillhör själva tjänsten. Allt annat är en kunds egen domän och
// visar kundens publicerade sajt (app/publik). Kundens sajt behöver bara de
// publika API:erna (kontaktformulär, bokning, besöksräkning).
const APP_HOST = /^(?:www\.)?yourcosite\.com$|^localhost$|^127\.0\.0\.1$|\.vercel\.app$/;
const CUSTOMER_HOST_ALLOWED_API = ["/api/public/", "/api/analytics/track"];

function customerHostResponse(request: NextRequest): NextResponse | null {
  const host = (request.headers.get("host") || "").toLowerCase().replace(/:\d+$/, "");
  if (!host || APP_HOST.test(host)) return null;
  const path = request.nextUrl.pathname;
  if (CUSTOMER_HOST_ALLOWED_API.some((p) => path.startsWith(p))) return NextResponse.next();
  // Avbokningslänken i bokningsmejlet (/avboka/<kod>) pekar på kundens egen
  // domän. Sidan finns i själva appen, så den släpps igenom i stället för att
  // skrivas om till kundens sajt (där den skulle landa på startsidan).
  if (path.startsWith("/avboka/")) return NextResponse.next();
  if (path.startsWith("/api/") || path.startsWith("/publik/")) return new NextResponse("Not found", { status: 404 });
  const url = request.nextUrl.clone();
  url.pathname = `/publik/${encodeURIComponent(host)}${path === "/" ? "" : path}`;
  return NextResponse.rewrite(url);
}

export async function middleware(request: NextRequest) {
  const customer = customerHostResponse(request);
  if (customer) return customer;

  // Språk. Har adressen ett språkprefix (/en/priser) gäller det och skrivs om
  // internt till /priser. Annars vinner kakan (besökarens eget val), sedan
  // webbläsarens språk. Språket skickas vidare som rubrik så att även allra
  // första sidvisningen (innan någon kaka finns) renderas på rätt språk.
  const originalPath = request.nextUrl.pathname;
  const split = splitLocalePrefix(originalPath);
  const savedLocale = request.cookies.get(LOCALE_COOKIE)?.value;

  if (split.locale === DEFAULT_LOCALE || (split.locale && !isLocalizedPath(split.rest))) {
    // /sv/... och prefix på sidor som inte ska ha något: till adressen utan prefix.
    const url = request.nextUrl.clone();
    url.pathname = split.rest;
    const redirect = NextResponse.redirect(url);
    if (split.locale === DEFAULT_LOCALE) {
      redirect.cookies.set(LOCALE_COOKIE, DEFAULT_LOCALE, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    }
    return redirect;
  }

  const locale = split.locale ?? (isLocale(savedLocale) ? savedLocale : matchLocale(request.headers.get("accept-language")));

  // Besökare som valt ett annat språk än svenska hör hemma på prefixadressen.
  if (!split.locale && locale !== DEFAULT_LOCALE && isLocalizedPath(originalPath) && (request.method === "GET" || request.method === "HEAD")) {
    const url = request.nextUrl.clone();
    url.pathname = localizedPath(originalPath, locale);
    return NextResponse.redirect(url);
  }

  const effectivePath = split.locale ? split.rest : originalPath;
  const forwardHeaders = new Headers(request.headers);
  forwardHeaders.set(LOCALE_HEADER, locale);
  if (isLocalizedPath(effectivePath)) forwardHeaders.set("x-ycs-route", effectivePath);
  const rewriteUrl = split.locale ? request.nextUrl.clone() : null;
  if (rewriteUrl) rewriteUrl.pathname = effectivePath;
  const makeResponse = () =>
    rewriteUrl
      ? NextResponse.rewrite(rewriteUrl, { request: { headers: forwardHeaders } })
      : NextResponse.next({ request: { headers: forwardHeaders } });

  let response = makeResponse();
  if (savedLocale !== locale) {
    response.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = makeResponse();
          if (savedLocale !== locale) {
            response.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
          }
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const path = effectivePath;

  // Tvåstegsverifiering: har kontot en aktiv tvåfaktor måste sessionen vara
  // bekräftad med kod (aal2) innan något skyddat öppnas.
  let aal: "aal1" | "aal2" | null = null;
  if (user) {
    const { data: { session } } = await supabase.auth.getSession();
    aal = aalOfToken(session?.access_token);
  }
  // Personal som "loggat in som kund" (signerad kaka) behöver inte kundens kod.
  const impersonated = !!user && hasVerifiedFactor(user) && aal !== "aal2" && (await impersonatingCustomer(request.cookies.get("ycs_imp")?.value, user.id));
  const mfaPending = !!user && hasVerifiedFactor(user) && aal !== "aal2" && !impersonated;
  const MFA_OPEN_API = ["/api/public/", "/api/analytics/", "/api/auth/", "/api/log-error", "/api/csp-report", "/api/cron/", "/api/kalender/"];
  if (mfaPending && path.startsWith("/api/") && !MFA_OPEN_API.some((p) => path.startsWith(p))) {
    return NextResponse.json({ error: "Verifiera med din tvåstegskod först." }, { status: 401 });
  }

  const isAdminPath =
    ADMIN_PREFIXES.some((p) => hasPrefix(path, p)) && path !== ADMIN_LOGIN_PATH;
  const isProtectedPath = PROTECTED_PREFIXES.some((p) => hasPrefix(path, p));

  if (isAdminPath) {
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = ADMIN_LOGIN_PATH;
      return NextResponse.redirect(url);
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    const role = profile?.role;
    const isStaff = role === "support" || role === "admin" || role === "superadmin";

    if (!isStaff) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      return NextResponse.redirect(url);
    }
    // Personal måste ha tvåstegsverifiering påslagen och bekräftad.
    if (aal !== "aal2" && path !== ADMIN_2FA_PATH) {
      const url = request.nextUrl.clone();
      url.pathname = ADMIN_2FA_PATH;
      return NextResponse.redirect(url);
    }
    if (path.startsWith("/admin/team") && role !== "superadmin") {
      const url = request.nextUrl.clone();
      url.pathname = "/admin";
      return NextResponse.redirect(url);
    }
    if (
      (path.startsWith("/admin/ekonomi") || path.startsWith("/admin/aktivitet") || path.startsWith("/admin/fel") || path.startsWith("/admin/dmarc") || path.startsWith("/admin/ai-kostnad")) &&
      role === "support"
    ) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin";
      return NextResponse.redirect(url);
    }
  } else if (isProtectedPath && (!user || mfaPending)) {
    const url = request.nextUrl.clone();
    url.pathname = "/logga-in";
    return NextResponse.redirect(url);
  }

  // Efter betalningen hinner webhooken inte alltid före omdirigeringen, därför
  // släpps ?betalning=klar igenom (publiceringen kontrolleras ändå på servern).
  if (
    user && !mfaPending && !path.startsWith("/api/") && request.method === "GET" &&
    PAYMENT_GATED_PREFIXES.some((p) => hasPrefix(path, p)) &&
    request.nextUrl.searchParams.get("betalning") !== "klar" &&
    !request.cookies.get("ycs_imp")?.value
  ) {
    const { data: bp } = await supabase
      .from("profiles")
      .select("role, created_at, billing_exempt, billing_status, stripe_subscription_id, billing_setup_complete")
      .eq("id", user.id)
      .maybeSingle();
    if (bp && bp.role === "customer" && isCardOnlyProfile(bp) && !bp.billing_exempt && !hasActiveCardBilling(bp)) {
      const url = request.nextUrl.clone();
      url.pathname = "/skapa-konto/paket";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|images/|email/).*)",
  ],
};
