"use client";

import { rich } from "@/lib/i18n/rich";
import { useT } from "@/components/I18nProvider";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { safeNext } from "@/lib/safeNext";
import Logo from "@/components/Logo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { createClient } from "@/lib/supabase/client";
import MfaChallenge from "@/components/MfaChallenge";
import TurnstileWidget, { TURNSTILE_SITE_KEY } from "@/components/TurnstileWidget";

export default function LoginPage() {
  const t = useT();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [mfa, setMfa] = useState(false);

  // Inloggad med lösenord men kodsteget återstår (till exempel efter omdirigering).
  useEffect(() => {
    createClient().auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (data?.currentLevel === "aal1" && data?.nextLevel === "aal2") setMfa(true);
    });
  }, []);
  const finish = () => { router.push(safeNext(window.location.search) ?? "/dashboard"); router.refresh(); };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (TURNSTILE_SITE_KEY && !captcha) {
      setError(t("Bekräfta att du inte är en robot."));
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/aterstall-losenord`,
      ...(captcha ? { captchaToken: captcha } : {}),
    });
    setLoading(false);
    setCaptchaReset((n) => n + 1);
    // Samma svar oavsett om adressen finns, så ingen kan se vilka som har konto.
    if (resetError && /rate|seconds|limit/i.test(resetError.message)) {
      setError(t("För många försök på kort tid. Vänta en stund och försök igen."));
      return;
    }
    setResetSent(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (TURNSTILE_SITE_KEY && !captcha) {
      setError(t("Bekräfta att du inte är en robot."));
      return;
    }
    setLoading(true);

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
      ...(captcha ? { options: { captchaToken: captcha } } : {}),
    });
    setLoading(false);
    setCaptchaReset((n) => n + 1);

    if (signInError) {
      setError(
        signInError.message === "Invalid login credentials"
          ? t("Fel e-post eller lösenord.")
          : signInError.message
      );
      return;
    }

    const { data: lvl } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (lvl?.currentLevel === "aal1" && lvl?.nextLevel === "aal2") { setMfa(true); return; }
    finish();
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

      <div className="flex-1 flex items-center justify-center bg-surface px-6 py-16">
        <div className="w-full max-w-[380px]">
          <div className="flex justify-end mb-4"><LanguageSwitcher /></div>
          <h2 className="text-[28px] font-medium mb-2">{t("Välkommen tillbaka")}</h2>
          <p className="text-[15px] text-ink-dim mb-8">
            {t("Logga in för att fortsätta jobba på era sajter.")}
          </p>

          {mfa ? (
            <MfaChallenge
              onDone={finish}
              onSignOut={async () => { await createClient().auth.signOut(); setMfa(false); router.refresh(); }}
              texts={{
                title: t("Bekräfta med din kod"),
                hint: t("Skriv in den sexsiffriga koden från din autentiseringsapp."),
                code: t("Kod"),
                verify: t("Logga in"),
                verifying: t("Kontrollerar …"),
                wrong: t("Fel kod. Försök igen."),
                useBackup: t("Använd en reservkod"),
                useApp: t("Använd appen i stället"),
                backupLabel: t("Reservkod"),
                backupHint: t("Skriv in en av dina reservkoder. Tvåstegsverifieringen stängs då av, och du kan sätta upp den på nytt under Inställningar."),
                signOut: t("Logga ut"),
              }}
            />
          ) : resetMode ? (
            resetSent ? (
              <div className="flex flex-col gap-4">
                <p className="text-[14.5px] leading-relaxed">
                  {t("Om det finns ett konto med den adressen har vi skickat en länk för att välja nytt lösenord. Kolla även skräpposten.")}
                </p>
                <button
                  type="button"
                  onClick={() => { setResetMode(false); setResetSent(false); }}
                  className="text-[13.5px] font-medium text-left"
                >
                  {t("Tillbaka till inloggning")}
                </button>
              </div>
            ) : (
              <form onSubmit={handleReset} className="flex flex-col gap-4">
                <p className="text-[14px] text-ink-dim -mt-3">
                  {t("Skriv din e-postadress så skickar vi en länk för att välja nytt lösenord.")}
                </p>
                <div>
                  <label htmlFor="reset-email" className="block text-[13.5px] font-semibold mb-1.5">
                    {t("E-post")}
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("du@företag.se")}
                    className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
                  />
                </div>
                <TurnstileWidget onToken={setCaptcha} resetSignal={captchaReset} />
                {error && <div className="text-[13.5px] text-warm font-medium -mt-1">{error}</div>}
                <button
                  type="submit"
                  disabled={loading}
                  className="block text-center bg-accent text-accent-ink font-semibold text-[15.5px] py-3.5 rounded-[10px] disabled:opacity-60"
                >
                  {loading ? t("Skickar …") : t("Skicka återställningslänk")}
                </button>
                <button
                  type="button"
                  onClick={() => { setResetMode(false); setError(null); }}
                  className="text-[13.5px] font-medium text-left"
                >
                  {t("Tillbaka till inloggning")}
                </button>
              </form>
            )
          ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
                placeholder="••••••••"
                className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px]"
              />
            </div>
            <div className="text-right -mt-1">
              <button type="button" onClick={() => { setResetMode(true); setError(null); }} className="text-[13.5px] font-medium">
                {t("Glömt lösenord?")}
              </button>
            </div>

            <TurnstileWidget onToken={setCaptcha} resetSignal={captchaReset} />
            {error && (
              <div className="text-[13.5px] text-warm font-medium -mt-1">{error}</div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="block text-center bg-accent text-accent-ink font-semibold text-[15.5px] py-3.5 rounded-[10px] mt-1 disabled:opacity-60"
            >
              {loading ? t("Loggar in …") : t("Logga in")}
            </button>
          </form>
          )}

          <div className="flex items-center gap-3 my-7">
            <div className="flex-1 h-px bg-line" />
            <span className="text-[12.5px] text-ink-dim">{t("ELLER")}</span>
            <div className="flex-1 h-px bg-line" />
          </div>

          <p className="text-center text-[14.5px] text-ink-dim">{rich(t, "Ny hos YourCoSite? <link>Skapa konto</link>", { link: (c) => <Link href="/skapa-konto" className="font-semibold text-ink">{c}</Link> })}
          </p>
          <p className="text-center text-[11.5px] text-ink-dim mt-4 leading-relaxed">{rich(t, "Genom att logga in godkänner du våra <link>användarvillkor</link> och vår <link2>integritetspolicy</link2>.", { link: (c) => <Link href="/anvandarvillkor" className="font-semibold underline">{c}</Link>, link2: (c) => <Link href="/integritetspolicy" className="font-semibold underline">{c}</Link> })}</p>
        </div>
      </div>
    </div>
  );
}
