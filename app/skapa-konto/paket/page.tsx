"use client";

import { msg } from "@/lib/i18n/config";
import { useT, useLocale } from "@/components/I18nProvider";
import { currencyForLocale, formatMoney, planPrice } from "@/lib/pricing";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import OnboardingShell from "@/components/OnboardingShell";
import { createClient } from "@/lib/supabase/client";

// Steg 2 av registreringen (steg 1 är app/skapa-konto, kontaktuppgifter).
// Kunden väljer paket och ser var kortuppgifter kommer in — men riktig
// kortbetalning är inte byggd än (kräver ett Stripe-konto vi inte kan
// skapa åt kunden), så det syns tydligt som "kommer snart" och går att
// hoppa över helt. Vad som valdes (eller inte) sparas på profiles
// (chosen_plan/billing_setup_complete, se supabase/schema.sql) så staff
// kan se i adminportalen vem som behöver kontaktas för att slutföra det.
const PLANS = [
  {
    id: "bas",
    name: msg("Paket"),
    body: msg("Allt ni behöver för en egen sajt. Tillägg för fler ändringar och språk."),
    features: [msg("1 sajt, egen domän, hosting och SSL"), msg("30 ändringar/månad (50 första månaden)"), msg("Bokningsmodul"), msg("Nyhetsmodul med AI-förslag"), msg("Faktureras en gång i månaden"), msg("Egna textändringar räknas inte")],
    popular: false,
  },
] as const;

type PlanId = (typeof PLANS)[number]["id"];

export default function SignupPlanPage() {
  const t = useT();
  const locale = useLocale();
  const currency = currencyForLocale(locale);
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [stripeOn, setStripeOn] = useState(false);
  // Nya konton betalar alltid med kort: ingen faktura och inget "hoppa över".
  const [required, setRequired] = useState(false);

  useEffect(() => {
    // Kortbetalning visas bara för konton som fått den öppnad (under test).
    fetch("/api/billing/status").then((r) => r.json()).then((d) => { setStripeOn(!!d.enabled); setRequired(!!d.required); }).catch(() => {});
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) {
        router.replace("/skapa-konto");
        return;
      }
      supabase
        .from("profiles")
        .select("chosen_plan")
        .eq("id", user.id)
        .single()
        .then(({ data }) => {
          if (data?.chosen_plan) setPlan(data.chosen_plan as PlanId);
        });
    });
  }, [router]);

  const finish = async (chosenPlan: PlanId | null, pay = false) => {
    setSaving(true);
    setError("");
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error(t("Du är inte inloggad längre."));

      // billing_setup_complete lämnas false här medvetet — se kommentaren
      // högst upp i filen, riktig kortkoppling finns inte att slutföra än.
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ chosen_plan: chosenPlan })
        .eq("id", user.id);
      if (updateError) throw new Error(updateError.message);

      if (pay) {
        const res = await fetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ welcome: true }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.url) throw new Error(data.error || t("Något gick fel. Försök igen."));
        window.location.href = data.url;
        return;
      }
      router.push("/skapa-konto/valkommen");
      router.refresh();
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  };

  return (
    <OnboardingShell step={2} totalSteps={2} stepLabel="Paket och betalning">
      <div className="w-full max-w-[720px]">
        <h1 className="text-[26px] font-medium mb-2">{t("Välj paket")}</h1>
        <p className="text-[14.5px] text-ink-dim mb-7">
          {required
            ? t("Paketet betalas med kort varje månad. Du kan följa dina betalningar och byta kort under Fakturering.")
            : t("Du kan byta paket när som helst senare i Fakturering. Det går bra att hoppa över det här steget helt för nu också.")}
        </p>

        <div className="grid gap-3.5 mb-7 max-w-[360px]">
          {PLANS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlan(p.id)}
              className={`text-left bg-surface border rounded-2xl p-5 relative ${
                plan === p.id ? "border-ink ring-1 ring-ink" : "border-line"
              }`}
            >
              {p.popular && (
                <span className="absolute -top-2.5 left-5 bg-accent text-accent-ink text-[10.5px] font-bold px-2 py-0.5 rounded-full">
                  {t("POPULÄRAST")}
                </span>
              )}
              <div className="font-semibold text-[15.5px] mb-1">{t(p.name)}</div>
              <div className="text-[20px] font-medium mb-1.5">
                {formatMoney(planPrice(p.id, currency), currency, locale)}
                <span className="text-[12.5px] text-ink-dim font-normal"> {t("/mån")}</span>
              </div>
              <p className="text-[12.5px] text-ink-dim mb-3 leading-relaxed">{t(p.body)}</p>
              <ul className="flex flex-col gap-1.5">
                {p.features.map((f) => (
                  <li key={f} className="text-[12.5px] text-ink-dim">
                    · {required && f === "Faktureras en gång i månaden" ? t("Betalas varje månad med kort") : t(f)}
                  </li>
                ))}
              </ul>
            </button>
          ))}
        </div>

        {stripeOn || required ? (
          <div className="bg-surface border border-line rounded-2xl p-6 mb-7">
            <div className="font-semibold text-[15px] mb-2">{t("Betala med kort")}</div>
            <p className="text-[12.5px] text-ink-dim leading-relaxed">
              {t("Du skickas till vår betalpartner Stripe för att lägga in ditt kort. Kortuppgifterna sparas hos Stripe, aldrig hos oss. Du kan byta kort och se dina kvitton när som helst under Fakturering.")}
            </p>
            {required && !stripeOn && (
              <p className="text-[12.5px] text-warm font-medium mt-3">{t("Kortbetalningen är tillfälligt otillgänglig. Försök igen om en stund eller kontakta oss.")}</p>
            )}
          </div>
        ) : (
        <div className="bg-surface border border-line rounded-2xl p-6 mb-7 opacity-70">
          <div className="flex items-center justify-between mb-4">
            <div className="font-semibold text-[15px]">{t("Betalkort")}</div>
            <span className="text-[11px] font-bold text-ink-dim bg-bg border border-line px-2.5 py-1 rounded-full">
              {t("KOMMER SNART")}
            </span>
          </div>
          <p className="text-[12.5px] text-ink-dim mb-4 leading-relaxed">
            {t("Vi har inte kopplat på kortbetalning än — inga kortuppgifter går att fylla i eller sparas här ännu. Du kan välja paket ovan ändå, vi hör av oss när det är dags att lägga in betalningen.")}
          </p>
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12.5px] font-semibold mb-1.5 text-ink-dim">{t("Kortnummer")}</label>
              <input disabled placeholder="•••• •••• •••• ••••" className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px] bg-bg text-ink-dim cursor-not-allowed" />
            </div>
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="block text-[12.5px] font-semibold mb-1.5 text-ink-dim">{t("Utgångsdatum")}</label>
                <input disabled placeholder={t("MM/ÅÅ")} className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px] bg-bg text-ink-dim cursor-not-allowed" />
              </div>
              <div className="flex-1">
                <label className="block text-[12.5px] font-semibold mb-1.5 text-ink-dim">{t("CVC")}</label>
                <input disabled placeholder="•••" className="w-full box-border px-3.5 py-3 border border-line rounded-[10px] text-[15px] bg-bg text-ink-dim cursor-not-allowed" />
              </div>
            </div>
          </div>
        </div>
        )}

        {error && <div className="text-[13.5px] text-warm font-medium mb-4">{error}</div>}

        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            disabled={saving || !plan || (required && !stripeOn)}
            onClick={() => finish(plan, stripeOn || required)}
            className="bg-accent text-accent-ink font-semibold text-[15px] px-6 py-3.5 rounded-[10px] disabled:opacity-60"
          >
            {saving ? t("Sparar …") : stripeOn || required ? t("Fortsätt till betalning →") : t("Spara och fortsätt →")}
          </button>
          {!required && (
            <button
              type="button"
              disabled={saving}
              onClick={() => finish(plan)}
              className="text-[14px] font-semibold text-ink-dim px-3 py-3.5 disabled:opacity-60"
            >
              {t("Hoppa över för nu")}
            </button>
          )}
        </div>
      </div>
    </OnboardingShell>
  );
}
