"use client";

import { rich } from "@/lib/i18n/rich";
import { useT, useLocale } from "@/components/I18nProvider";
import CompanyFields, { type CompanyValues } from "@/components/CompanyFields";
import { defaultCountryFor, type CountryCode } from "@/lib/i18n/country";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { safeNext } from "@/lib/safeNext";
import Logo from "@/components/Logo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { createClient } from "@/lib/supabase/client";
import TurnstileWidget, { TURNSTILE_SITE_KEY } from "@/components/TurnstileWidget";

export default function SignupPage() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [country, setCountry] = useState<CountryCode>(defaultCountryFor(locale));
  const [company, setCompany] = useState<CompanyValues>({});
  const [addressStreet, setAddressStreet] = useState("");
  const [addressPostalCode, setAddressPostalCode] = useState("");
  const [addressCity, setAddressCity] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [trap, setTrap] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Dolt fält som bara robotar fyller i: låtsas att det gick bra.
    if (trap) {
      router.push("/skapa-konto/paket");
      return;
    }
    if (TURNSTILE_SITE_KEY && !captcha) {
      setError(t("Bekräfta att du inte är en robot."));
      return;
    }
    if (!accepted) {
      setError(t("Du behöver bekräfta att du ansvarar för innehållet på din sajt för att skapa ett konto."));
      return;
    }
    if (password.length < 8) {
      setError(t("Lösenordet måste vara minst 8 tecken."));
      return;
    }
    if (password !== password2) {
      setError(t("Lösenorden matchar inte."));
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        ...(captcha ? { captchaToken: captcha } : {}),
        // Utan den här pekar bekräftelsemejlets länk på Supabase-projektets
        // "Site URL"-inställning istället — som ofta fortfarande står kvar
        // på standardvärdet http://localhost:3000 om ingen ändrat den i
        // Supabase-dashboarden. Sätter den explicit här så den alltid
        // pekar på rätt domän oavsett den inställningen.
        emailRedirectTo: `${window.location.origin}/logga-in${safeNext(window.location.search) ? `?next=${encodeURIComponent(safeNext(window.location.search) as string)}` : ""}`,
        data: {
          full_name: name,
          phone,
          company_name: companyName,
          org_number: company.orgNumber ?? "",
          country,
          language: locale,
          vat_number: company.vatNumber ?? "",
          legal_form: company.legalForm ?? "",
          company_register: company.register ?? "",
          company_capital: company.capital ?? "",
          company_representative: company.representative ?? "",
          address_street: addressStreet,
          address_postal_code: addressPostalCode,
          address_city: addressCity,
          billing_email: billingEmail,
          // Sparas på profilen av databastriggern handle_new_user
          // (supabase/schema.sql) — bevis på när kunden bekräftade ansvaret.
          content_terms_accepted_at: new Date().toISOString(),
        },
      },
    });
    setLoading(false);
    setCaptchaReset((n) => n + 1);

    if (signUpError) {
      setError(
        signUpError.message === "User already registered"
          ? t("Det finns redan ett konto med den e-postadressen.")
          : signUpError.message
      );
      return;
    }

    // Meddelar oss om den nya kunden. Får aldrig stoppa registreringen.
    if (signUpData?.user?.id) {
      fetch("/api/auth/notify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: signUpData.user.id }),
        keepalive: true,
      }).catch(() => {});
    }

    router.push(safeNext(window.location.search) ?? "/skapa-konto/paket");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen font-sans">
      <div className="hidden md:flex w-[46%] bg-ink text-[#F4F3F0] p-14 flex-col justify-between">
        <Link href="/">
          <Logo />
        </Link>
        <div className="max-w-[440px]">
          <div className="text-[15px] text-[#9E9C97] mb-4 tracking-wide">
            {t("HEMSIDAN BYGGS I ETT SAMTAL")}
          </div>
          <h1 className="text-[46px] leading-[1.12] font-medium text-white">{rich(t, "Din hemsida.{br}<span>Byggd genom ett samtal.</span>", { span: (c) => <span className="italic text-accent">{c}</span> }, { br: <br /> })}
          </h1>
          <p className="text-[17px] leading-relaxed text-[#C9C7C2] mt-5">
            {t("Beskriv verksamheten, visa oss vad ni gillar, och låt YourCoSite göra resten. Sen fortsätter ni bara att be om ändringar.")}
          </p>
        </div>
        <div />
      </div>

      <div className="flex-1 flex items-center justify-center bg-surface px-6 py-16 overflow-y-auto">
        <div className="w-full max-w-[440px]">
          <div className="flex justify-end mb-4"><LanguageSwitcher /></div>
          <h2 className="text-[28px] font-medium mb-2">{t("Skapa ditt konto")}</h2>
          <p className="text-[15px] text-ink-dim mb-7">
            {t("Tar under en minut. Nästa steg är att välja paket — sen är ni inne i kundportalen.")}
          </p>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label htmlFor="name" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Namn")}
              </label>
              <input
                id="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("Förnamn Efternamn")}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="email" className="block text-[13.5px] font-semibold mb-1.5">
                {t("E-post")}
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("du@företag.se")}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="pw" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Lösenord")}
              </label>
              <input
                id="pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("Minst 8 tecken")}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="pw2" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Bekräfta lösenord")}
              </label>
              <input
                id="pw2"
                type="password"
                required
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                placeholder="••••••••"
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>

            <div className="border-t border-line pt-4 mt-1">
              <div className="text-[13px] font-semibold text-ink-dim mb-3.5">
                {t("Företag och fakturering (valfritt, går bra att fylla i senare)")}
              </div>
            </div>

            <div>
              <label htmlFor="phone" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Telefon")}
              </label>
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t("07X – XXX XX XX")}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="companyName" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Företagsnamn")}
              </label>
              <input
                id="companyName"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <CompanyFields
              country={country}
              onCountry={(c) => { setCountry(c); setCompany({}); }}
              values={company}
              onChange={(k, v) => setCompany((x) => ({ ...x, [k]: v }))}
              labelClass="block text-[13.5px] font-semibold mb-1.5"
              inputClass="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
            />
            <div>
              <label htmlFor="addressStreet" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Adress")}
              </label>
              <input
                id="addressStreet"
                type="text"
                value={addressStreet}
                onChange={(e) => setAddressStreet(e.target.value)}
                placeholder={t("Gatuadress")}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <div className="flex gap-3">
              <div className="w-[120px] flex-shrink-0">
                <label htmlFor="postal" className="block text-[13.5px] font-semibold mb-1.5">
                  {t("Postnummer")}
                </label>
                <input
                  id="postal"
                  type="text"
                  value={addressPostalCode}
                  onChange={(e) => setAddressPostalCode(e.target.value)}
                  placeholder={t("XXX XX")}
                  className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
                />
              </div>
              <div className="flex-1">
                <label htmlFor="city" className="block text-[13.5px] font-semibold mb-1.5">
                  {t("Ort")}
                </label>
                <input
                  id="city"
                  type="text"
                  value={addressCity}
                  onChange={(e) => setAddressCity(e.target.value)}
                  className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="billingEmail" className="block text-[13.5px] font-semibold mb-1.5">
                {t("Fakturerings-e-post")}
              </label>
              <input
                id="billingEmail"
                type="email"
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
                placeholder={t("Lämna tomt för att använda kontots e-post")}
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>

            <label className="flex items-start gap-3 border border-line rounded-[10px] p-3.5 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-1 w-4 h-4 shrink-0"
              />
              <span className="text-[12.5px] leading-relaxed text-ink-dim">{rich(t, "Jag förstår att texter, kundcitat, nyckeltal och annat innehåll som AI skapar åt mig är förslag och exempel som jag själv ansvarar för att granska, byta ut eller ta bort innan publicering. Jag godkänner <link>användarvillkoren</link>.", { link: (c) => <Link href="/anvandarvillkor" target="_blank" className="font-semibold underline text-ink">{c}</Link> })}</span>
            </label>

            <input type="text" name="website" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] w-0 h-0 opacity-0" />
            <TurnstileWidget onToken={setCaptcha} resetSignal={captchaReset} />

            {error && (
              <div className="text-[13.5px] text-warm font-medium -mt-1">{error}</div>
            )}

            <button
              type="submit"
              disabled={loading || !accepted}
              className="block text-center bg-accent text-accent-ink font-semibold text-[15.5px] py-3.5 rounded-[10px] mt-1 disabled:opacity-60"
            >
              {loading ? t("Skapar konto …") : t("Skapa konto →")}
            </button>
          </form>

          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-line" />
            <span className="text-[12.5px] text-ink-dim">{t("ELLER")}</span>
            <div className="flex-1 h-px bg-line" />
          </div>

          <p className="text-center text-[14.5px] text-ink-dim">{rich(t, "Har du redan ett konto? <link>Logga in</link>", { link: (c) => <Link href="/logga-in" className="font-semibold text-ink">{c}</Link> })}
          </p>
          <p className="text-center text-[11.5px] text-ink-dim mt-4 leading-relaxed">{rich(t, "Du kan läsa våra <link>användarvillkor</link> och vår <link2>integritetspolicy</link2>.", { link: (c) => <Link href="/anvandarvillkor" className="font-semibold underline">{c}</Link>, link2: (c) => <Link href="/integritetspolicy" className="font-semibold underline">{c}</Link> })}</p>
        </div>
      </div>
    </div>
  );
}
