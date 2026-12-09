"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/I18nProvider";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n/config";
import { MAX_EXTRA_LANGUAGES, languageStatus, type SiteTranslations } from "@/lib/siteTranslateCore";
import type { SiteContent } from "@/lib/contentModel";
import Flag from "./Flag";

// "Språk för kundsajter" i Inställningar: huvudspråket plus upp till tre extra
// språk. Översättningen görs av Millie och gäller hela sajten. Den översatta
// versionen går att titta på men inte redigera; ändrar man något på
// huvudspråket blir språket "Behöver uppdateras" och uppdateras med ett klick.
export default function LanguageSection({
  siteId,
  baseLang,
  content,
  translations,
  onChanged,
  onView,
}: {
  siteId?: string;
  baseLang: string;
  content: SiteContent;
  translations: SiteTranslations;
  onChanged: (t: SiteTranslations) => void;
  onView: (lang: string | null) => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Hur många extra språk kunden har rätt till (ett ingår) och vad nästa kostar.
  const [allowance, setAllowance] = useState<{ allowed: number; max: number; exempt: boolean; nextSek: number } | null>(null);
  const [pendingBuy, setPendingBuy] = useState<string | null>(null);
  const loadAllowance = () =>
    fetch("/api/sites/languages").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && typeof d.allowed === "number") setAllowance(d); }).catch(() => {});
  useEffect(() => { loadAllowance(); }, []);
  const extra = Object.keys(translations);
  const needsPurchase = !!allowance && extra.length >= allowance.allowed;
  const available = LOCALES.filter((l) => l !== baseLang && !extra.includes(l));

  const run = async (action: "add" | "update" | "remove", language: string) => {
    setBusy(language);
    setError("");
    setDone("");
    try {
      const res = await fetch("/api/sites/languages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, language, siteId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("Något gick fel. Försök igen."));
      onChanged(data.translations || {});
      const name = LOCALE_NAMES[language as Locale] ?? language;
      setDone(
        action === "add" ? t("{language} är tillagt. Sajten är översatt.", { language: name })
        : action === "update" ? t("{language} är uppdaterat ✓", { language: name })
        : t("{language} är borttaget ✓", { language: name })
      );
      if (action === "remove") onView(null);
      else onView(language);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const buyAndAdd = async (language: string) => {
    setBusy(language);
    setError("");
    setDone("");
    try {
      const res = await fetch("/api/sites/order-addon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "language", siteId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("Något gick fel. Försök igen."));
      setPendingBuy(null);
      await loadAllowance();
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
      return;
    }
    setBusy(null);
    await run("add", language);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="text-[11px] font-bold tracking-[0.06em] uppercase text-ink-dim">{t("Språk på sajten")}</div>
      <p className="text-[12px] text-ink-dim leading-relaxed">
        {t("Millie översätter hela sajten åt dig. Besökarna väljer språk med flaggorna. Du redigerar på huvudspråket, sedan uppdaterar du de andra med ett klick.")}
      </p>
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2.5">
        <Flag lang={baseLang} />
        <div className="flex-1 text-[13.5px] font-semibold">{LOCALE_NAMES[baseLang as Locale] ?? baseLang}</div>
        <span className="text-[11px] font-semibold text-ink-dim">{t("Huvudspråk")}</span>
      </div>
      {extra.map((l) => {
        const status = languageStatus(content, translations[l]);
        const working = busy === l;
        return (
          <div key={l} className="rounded-xl border border-line bg-white px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <Flag lang={l} />
              <div className="flex-1 text-[13.5px] font-semibold">{LOCALE_NAMES[l as Locale] ?? l}</div>
              <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${working ? "bg-bg text-ink-dim" : status === "done" ? "bg-[#E4F5E8] text-[#1E6B34]" : "bg-[#FFF1D6] text-[#8A5A00]"}`}>
                {working ? t("Översätter …") : status === "done" ? t("Klar") : t("Behöver uppdateras")}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 mt-2.5">
              <button type="button" disabled={!!busy} onClick={() => onView(l)} className="text-[12px] font-semibold border border-line rounded-lg px-3 py-1.5 disabled:opacity-60">{t("Visa")}</button>
              {status === "stale" && (
                <button type="button" disabled={!!busy} onClick={() => run("update", l)} className="text-[12px] font-semibold bg-ink text-white rounded-lg px-3 py-1.5 disabled:opacity-60">{t("Uppdatera")}</button>
              )}
              <button type="button" disabled={!!busy} onClick={() => run("remove", l)} className="text-[12px] font-semibold text-ink-dim rounded-lg px-3 py-1.5 disabled:opacity-60">{t("Ta bort")}</button>
            </div>
          </div>
        );
      })}
      {extra.length < MAX_EXTRA_LANGUAGES ? (
        <div className="flex flex-col gap-2">
          <div className="text-[12.5px] font-semibold">{t("Lägg till språk")}</div>
          <div className="flex flex-wrap gap-2">
            {available.map((l) => (
              <button key={l} type="button" disabled={!!busy} onClick={() => (needsPurchase && allowance && allowance.nextSek > 0 ? setPendingBuy(l) : run("add", l))} className="flex items-center gap-1.5 text-[12.5px] font-semibold border border-line bg-white rounded-full pl-1.5 pr-3 py-1.5 disabled:opacity-60">
                <Flag lang={l} size={18} />
                {busy === l ? t("Översätter …") : LOCALE_NAMES[l]}
                {needsPurchase && allowance && allowance.nextSek > 0 && busy !== l && (
                  <span className="text-ink-dim font-normal">{t("+{price} kr/mån", { price: allowance.nextSek })}</span>
                )}
              </button>
            ))}
          </div>
          {allowance && !allowance.exempt && (
            <p className="text-[11.5px] text-ink-dim">{t("Ett extra språk ingår i paketet. Fler kostar extra per månad, priserna är exkl. moms.")}</p>
          )}
          {pendingBuy && allowance && (
            <div className="rounded-xl border border-line bg-bg px-3 py-3 flex flex-col gap-2" role="group">
              <div className="text-[13px] font-semibold">
                {t("Lägg till {language} för {price} kr/mån?", { language: LOCALE_NAMES[pendingBuy as Locale] ?? pendingBuy, price: allowance.nextSek })}
              </div>
              <p className="text-[11.5px] text-ink-dim leading-relaxed">
                {t("Priset (exkl. moms) läggs på din ordinarie betalning. Första gången dras bara resten av den här månaden.")}
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={!!busy} onClick={() => buyAndAdd(pendingBuy)} className="text-[12px] font-semibold bg-ink text-white rounded-lg px-3 py-1.5 disabled:opacity-60">
                  {busy === pendingBuy ? t("Köper …") : t("Köp och lägg till")}
                </button>
                <button type="button" disabled={!!busy} onClick={() => setPendingBuy(null)} className="text-[12px] font-semibold text-ink-dim rounded-lg px-3 py-1.5 disabled:opacity-60">{t("Avbryt")}</button>
              </div>
            </div>
          )}
          {busy && <p className="text-[11.5px] text-ink-dim">{t("Det här tar upp till en minut. Stäng inte sidan.")}</p>}
        </div>
      ) : (
        <p className="text-[11.5px] text-ink-dim">{t("Du har {n} extra språk, det är max.", { n: MAX_EXTRA_LANGUAGES })}</p>
      )}
      {error && <p className="text-[12.5px] text-red-600">{error}</p>}
      {done && !error && !busy && <p className="text-[12.5px] text-[#166534] font-semibold" role="status">{done}</p>}
    </div>
  );
}
