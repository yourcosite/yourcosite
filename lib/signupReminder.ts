import { getT } from "@/lib/i18n/server";
import { isLocale, type Locale } from "@/lib/i18n/config";

// Påminnelse till den som påbörjat en registrering men inte lagt in kort
// (app/api/cron/signup-cleanup). Servicemejl: ingen avanmälan.
const BASE = "https://www.yourcosite.com";

export function buildSignupReminderEmail(p: { full_name: string | null; language: string | null }) {
  const locale: Locale = isLocale(p.language) ? p.language : "sv";
  const t = getT(locale);
  const first = (p.full_name || "").trim().split(/\s+/)[0] || "";
  const hello = first ? t("Hej {name}!", { name: first }) : t("Hej!");
  return {
    lang: locale,
    subject: t("Vi saknar dig redan"),
    title: t("Vi saknar dig redan"),
    intro: `${hello}\n${t("Det har bara gått ett dygn och vi saknar dig redan. Det vore tråkigt om du missar det enklaste och bästa sättet att bygga en hemsida, och det enda som saknas är ditt kort.")}`,
    sectionHeading: undefined as string | undefined,
    steps: undefined,
    note: { heading: t("Så här gör du"), text: t("Logga in och lägg in ditt kort så kommer du direkt till kundzonen och kan börja bygga din sajt. Vi städar ibland bort påbörjade konton efter några dagar, så passa på att slutföra innan dess.") },
    button: { label: t("Slutför registreringen"), url: `${BASE}/dashboard` },
    footer: t("Du får det här mejlet för att du har påbörjat en registrering hos YourCoSite. Det går inte att svara på mejlet."),
    footerLinks: [{ label: t("Kontakta supporten"), url: `${BASE}/support` }],
  };
}
