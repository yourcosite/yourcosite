"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/I18nProvider";
import SitePreview from "@/components/SitePreview";
import { THEME_VARIANTS, type ThemeVariant } from "@/lib/themeVariants";
import { applyHomeRecipe, recipeForVariant } from "@/lib/homeRecipes";
import { pageKind, pageOptions, contentWithOption, styleById, PAGE_KIND_NAMES, withoutThemeLayouts } from "@/lib/pageVariants";
import { CAMPAIGN_PAGE_TEMPLATES } from "@/lib/campaignPages";
import type { SiteContent } from "@/lib/contentModel";

// "Välj sida för sida": grundstil först, sedan ett val per sida, sist en
// valfri kampanjsida. Allt visas med kundens egen text och bilder.

type Step = { kind: "style" } | { kind: "page"; path: string } | { kind: "campaign" };

// Renderar förhandsvisningen först när kortet syns, så sidor med många
// alternativ inte bygger alla på en gång.
function Lazy({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setOn(true); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setOn(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={className}>{on ? children : null}</div>;
}

function Card({ selected, badge, title, desc, onClick, children, tall }: {
  selected: boolean; badge?: string; title: string; desc?: string; onClick: () => void; children?: React.ReactNode; tall?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`relative text-left bg-surface rounded-2xl overflow-hidden flex flex-col min-w-0 border-[1.5px] transition ${selected ? "border-accent shadow-[0_0_0_3px_#F0FADB]" : "border-line hover:border-ink-dim"}`}
    >
      {badge && <div className="absolute top-3 right-3 bg-ink text-white text-[11px] font-semibold px-2.5 py-1 rounded-full tracking-wide z-10">{badge}</div>}
      <Lazy className={`${tall ? "aspect-[4/5]" : "aspect-[16/10]"} overflow-hidden relative border-b border-line w-full`}>
        <div className="absolute top-0 left-0 w-[400%] origin-top-left pointer-events-none" style={{ transform: "scale(0.25)" }}>{children}</div>
      </Lazy>
      <div className="px-5 py-4">
        <div className="font-semibold text-[15px]">{title}{selected ? " ✓" : ""}</div>
        {desc && <div className="text-[13px] text-ink-dim mt-1 leading-relaxed">{desc}</div>}
      </div>
    </button>
  );
}

export default function PerPageBuilder({ content, siteName }: { content: SiteContent; siteName: string }) {
  const t = useT();
  const router = useRouter();
  const clean = useMemo(() => withoutThemeLayouts(content), [content]);

  const [styleId, setStyleId] = useState<string | null>(null);
  const style: ThemeVariant | null = styleId ? styleById(styleId) : null;
  // Sidor med bara ett alternativ (t.ex. en ren nyhetssida) hoppas över.
  const steps: Step[] = useMemo(
    () => [
      { kind: "style" } as Step,
      ...clean.pages
        .filter((p) => p.path !== "/kampanj" && (!style || pageOptions(content, p.path, style).length > 1))
        .map((p) => ({ kind: "page", path: p.path }) as Step),
      { kind: "campaign" } as Step,
    ],
    [clean, content, style]
  );
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [campaign, setCampaign] = useState<string | null>(null);
  const [popular, setPopular] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/onboarding/popular").then((r) => r.json()).then((d) => setPopular(d.popular ?? {})).catch(() => {});
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [i]);

  const step = steps[i];
  const overrides = (v: ThemeVariant) => ({
    fontOverride: v.font,
    backgroundModeOverride: v.backgroundMode,
    buttonStyleOverride: v.buttonStyle,
    headerLayoutOverride: v.headerLayout,
    skinOverride: v.skin ?? null,
  });

  const last = i === steps.length - 1;
  const canNext = step.kind === "style" ? !!styleId : true;

  const save = async () => {
    if (!styleId) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/sites/choose-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: styleId, pages: picks, campaign }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      router.push("/webbplats");
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  };

  const chooseStyle = (id: string) => {
    setStyleId(id);
    // Varje sida får grundstilens egen kombination som förval.
    setPicks({});
  };

  const stepTitle =
    step.kind === "style" ? t("Välj grundstil")
    : step.kind === "campaign" ? t("Kampanjsida")
    : (() => { const p = clean.pages.find((x) => x.path === step.path)!; return t(PAGE_KIND_NAMES[pageKind(p)]) + (pageKind(p) === "other" || pageKind(p) === "services" ? `: ${p.label}` : ""); })();
  const stepHelp =
    step.kind === "style" ? t("Färger, typsnitt, knappar och meny. Det gäller hela sajten. Layouten på varje sida väljer du i nästa steg.")
    : step.kind === "campaign" ? t("Vill du ha en egen sida för ett erbjudande, till exempel en julkampanj? Välj en mall, eller hoppa över. Texterna byter du sen.")
    : t("Samma text och bilder, olika uppbyggnad. Klicka på den du gillar. Du kan ändra allt efteråt.");

  return (
    <div className="w-full max-w-[1100px] mx-auto">
      <div className="text-center mb-7">
        <div className="text-[12.5px] font-semibold tracking-wide text-ink-dim mb-2">{t("STEG {n} AV {m}", { n: i + 1, m: steps.length })}</div>
        <h1 className="text-[30px] font-medium mb-2.5">{stepTitle}</h1>
        <p className="text-[15px] text-ink-dim max-w-[600px] mx-auto">{stepHelp}</p>
        <div className="flex justify-center gap-1.5 mt-4" aria-hidden>
          {steps.map((_, n) => <span key={n} className={`h-1.5 w-8 rounded-full ${n <= i ? "bg-accent" : "bg-line"}`} />)}
        </div>
      </div>

      {step.kind === "style" && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {THEME_VARIANTS.map((v, idx) => (
            <Card
              key={v.id}
              selected={styleId === v.id}
              badge={v.recommended ? t("REKOMMENDERAS") : undefined}
              title={v.label}
              desc={v.desc}
              onClick={() => chooseStyle(v.id)}
            >
              <SitePreview
                content={applyHomeRecipe(clean, recipeForVariant(idx, content.layoutSeed).id)}
                siteName={siteName}
                {...overrides(v)}
                heroLayoutOverride={v.heroLayout}
                aboutLayoutOverride={v.aboutLayout}
                gridLayoutOverride={v.gridLayout}
                ctaLayoutOverride={v.ctaLayout}
              />
            </Card>
          ))}
        </div>
      )}

      {step.kind === "page" && style && (() => {
        const page = clean.pages.find((p) => p.path === step.path)!;
        const kind = pageKind(page);
        const options = pageOptions(content, page.path, style);
        const selected = picks[page.path] ?? options[0]?.id;
        return (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {options.map((o, idx) => (
              <Card
                key={o.id}
                tall
                selected={selected === o.id}
                badge={popular[kind] === o.id ? t("POPULÄRT") : idx === 0 ? t("FÖRVAL") : undefined}
                title={t(o.label)}
                onClick={() => setPicks((p) => ({ ...p, [page.path]: o.id }))}
              >
                <SitePreview content={contentWithOption(content, page.path, o)} siteName={siteName} activePath={page.path} {...overrides(style)} />
              </Card>
            ))}
          </div>
        );
      })()}

      {step.kind === "campaign" && style && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => setCampaign(null)}
            aria-pressed={campaign === null}
            className={`text-left bg-surface rounded-2xl border-[1.5px] p-6 flex flex-col justify-center min-h-[180px] ${campaign === null ? "border-accent shadow-[0_0_0_3px_#F0FADB]" : "border-line hover:border-ink-dim"}`}
          >
            <div className="font-semibold text-[15px]">{t("Ingen kampanjsida")}{campaign === null ? " ✓" : ""}</div>
            <div className="text-[13px] text-ink-dim mt-1 leading-relaxed">{t("Du kan lägga till en senare under Sidor i redigeraren.")}</div>
          </button>
          {CAMPAIGN_PAGE_TEMPLATES.map((tpl) => {
            const pageC = tpl.build();
            const withPage = { ...clean, pages: [...clean.pages.filter((p) => p.path !== pageC.path), pageC] };
            return (
              <Card key={tpl.id} tall selected={campaign === tpl.id} title={t(tpl.name)} desc={t(tpl.desc)} onClick={() => setCampaign(tpl.id)}>
                <SitePreview content={withPage} siteName={siteName} activePath={pageC.path} {...overrides(style)} />
              </Card>
            );
          })}
        </div>
      )}

      {error && <div className="text-red-700 text-[14px] text-center mt-5">{error}</div>}

      <div className="sticky bottom-0 -mx-6 px-6 py-4 mt-8 bg-bg/95 backdrop-blur border-t border-line flex items-center justify-between gap-3">
        <button type="button" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0 || saving} className="text-[14px] font-semibold text-ink-dim disabled:opacity-40">
          {t("← Tillbaka")}
        </button>
        {last ? (
          <button type="button" onClick={save} disabled={saving || !canNext} className="bg-accent text-accent-ink font-semibold text-[14.5px] px-6 py-2.5 rounded-[9px] disabled:opacity-60">
            {saving ? t("Sparar …") : t("Klart, bygg min sajt")}
          </button>
        ) : (
          <button type="button" onClick={() => setI((n) => n + 1)} disabled={!canNext} className="bg-accent text-accent-ink font-semibold text-[14.5px] px-6 py-2.5 rounded-[9px] disabled:opacity-50">
            {t("Nästa →")}
          </button>
        )}
      </div>
    </div>
  );
}
