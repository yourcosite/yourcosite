"use client";

import { rich } from "@/lib/i18n/rich";
import { useT } from "@/components/I18nProvider";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import SitePreview from "@/components/SitePreview";
import { THEME_VARIANTS } from "@/lib/themeVariants";
import { applyHomeRecipe, recipeForVariant } from "@/lib/homeRecipes";
import { countImageSlots, type SiteContent } from "@/lib/contentModel";
import PerPageBuilder from "@/components/forslag/PerPageBuilder";

export default function SuggestionsPage() {
  const t = useT();
  const router = useRouter();
  const [content, setContent] = useState<SiteContent | null>(null);
  const [siteName, setSiteName] = useState("");
  const [error, setError] = useState("");
  const [choosing, setChoosing] = useState<string | null>(null);
  const [uploadedPhotoCount, setUploadedPhotoCount] = useState<number | null>(null);
  const [relinking, setRelinking] = useState(false);
  const [relinkError, setRelinkError] = useState("");
  // "sida" = välj grundstil och sedan layout för varje sida, "helhet" = de färdiga helhetsförslagen.
  const [mode, setMode] = useState<"sida" | "helhet">("sida");

  // Varje förslag får sin egen ordning på förstasidans sektioner efter heron
  // (se lib/homeRecipes.ts) — samma innehåll, olika uppbyggnad.
  const variantContents = useMemo(
    () =>
      content
        ? THEME_VARIANTS.map((_, i) => applyHomeRecipe(content, recipeForVariant(i, content.layoutSeed).id))
        : [],
    [content]
  );

  useEffect(() => {
    fetch("/api/sites/mine")
      .then((r) => r.json())
      .then((data) => {
        if (!data.site) {
          setError(t("Hittade ingen genererad sajt ännu."));
          return;
        }
        setSiteName(data.site.name);
        setContent(data.site.content);
        if (typeof data.uploadedPhotoCount === "number") {
          setUploadedPhotoCount(data.uploadedPhotoCount);
        }
      })
      .catch(() => setError(t("Kunde inte hämta sajten.")));
  }, []);

  const relinkImages = async () => {
    setRelinking(true);
    setRelinkError("");
    try {
      const res = await fetch("/api/sites/relink-images", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      // Hämta sajten på nytt så förhandsvisningarna uppdateras med bilderna.
      const fresh = await fetch("/api/sites/mine").then((r) => r.json());
      if (fresh.site) {
        setContent(fresh.site.content);
        setUploadedPhotoCount(fresh.uploadedPhotoCount ?? uploadedPhotoCount);
      }
    } catch (e: any) {
      setRelinkError(e.message);
    } finally {
      setRelinking(false);
    }
  };

  const choose = async (variantId: string, variantIndex: number) => {
    const variant = THEME_VARIANTS.find((v) => v.id === variantId);
    if (!variant) return;
    setChoosing(variantId);
    try {
      const res = await fetch("/api/sites/choose-look", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          font: variant.font,
          backgroundMode: variant.backgroundMode,
          buttonStyle: variant.buttonStyle,
          headerLayout: variant.headerLayout,
          heroLayout: variant.heroLayout,
          aboutLayout: variant.aboutLayout,
          gridLayout: variant.gridLayout,
          ctaLayout: variant.ctaLayout,
          skin: variant.skin ?? null,
          homeRecipe: recipeForVariant(variantIndex, content?.layoutSeed).id,
        }),
      });
      if (!res.ok) throw new Error(t("Något gick fel."));
      router.push("/webbplats");
    } catch (e: any) {
      alert(e.message);
      setChoosing(null);
    }
  };

  return (
    <div className="min-h-screen bg-bg font-sans flex flex-col">
      <div className="flex items-center justify-between px-6 md:px-12 py-5 border-b border-line bg-surface">
        <Logo light={false} />
        <Link href="/dashboard" className="text-[14px] text-ink-dim font-medium">
          {t("Avbryt")}
        </Link>
      </div>

      <div className="flex-1 flex flex-col items-center px-6 py-10 md:py-11">
        <div className="w-full max-w-[1040px]">
          <div className="flex flex-col items-center gap-2 mb-6">
            <div className="inline-flex rounded-full border border-line bg-surface p-1 text-[13.5px] font-semibold">
              {([["sida", t("Välj sida för sida"), true], ["helhet", t("Färdiga helhetsförslag"), false]] as const).map(([m, label, rec]) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={`px-4 py-1.5 rounded-full flex items-center gap-2 ${mode === m ? "bg-ink text-white" : "text-ink-dim"}`}>
                  {label}
                  {rec && <span className={`text-[10.5px] tracking-wide px-2 py-0.5 rounded-full ${mode === m ? "bg-accent text-accent-ink" : "bg-accent/40 text-ink"}`}>{t("REKOMMENDERAS")}</span>}
                </button>
              ))}
            </div>
            <p className="text-[12.5px] text-ink-dim text-center max-w-[520px]">
              {mode === "sida"
                ? t("Full valfrihet: du väljer utseende för varje sida själv.")
                : t("Snabbast: välj ett färdigt förslag för hela sajten.")}
            </p>
          </div>

          {content && mode === "sida" && <PerPageBuilder content={content} siteName={siteName} />}

          <div className={`text-center mb-8 ${mode === "sida" ? "hidden" : ""}`}>
            <h1 className="text-[32px] font-medium mb-2.5">{siteName ? t("Här är {name}s nya sajt", { name: siteName }) : t("Här är din nya sajt")}</h1>
            <p className="text-[15.5px] text-ink-dim max-w-[560px] mx-auto">{t("Samma innehåll, {n} olika utseenden. Välj den du gillar bäst — du kan ändra precis allt efteråt.", { n: THEME_VARIANTS.length })}</p>
          </div>

          {error && (
            <div className="bg-surface border border-line rounded-2xl p-10 text-center text-ink-dim text-[14.5px]">
              {error}{" "}
              <Link href="/bygger" className="font-semibold underline">
                {t("Försök bygga sajten igen")}
              </Link>
            </div>
          )}

          {!error && !content && (
            <div className="bg-surface border border-line rounded-2xl p-10 text-center text-ink-dim text-[14.5px]">
              {t("Hämtar din sajt …")}
            </div>
          )}

          {content && uploadedPhotoCount !== null && uploadedPhotoCount > 0 && countImageSlots(content).used === 0 && (
            <div className="bg-[#FFF4E5] border border-[#F0D9B5] rounded-2xl px-5 py-4 mb-6 text-[13.5px] text-[#6B4A1A] leading-relaxed">{rich(t, uploadedPhotoCount === 1 ? "Du har 1 uppladdat foto, men inget av dem kom med i den här sajten — designen visar platshållare istället. {fix} (ingen ny text skrivs, bara bilderna placeras in).{err}" : "Du har {n} uppladdade foton, men inget av dem kom med i den här sajten — designen visar platshållare istället. {fix} (ingen ny text skrivs, bara bilderna placeras in).{err}", {}, { n: uploadedPhotoCount, fix: <button
                type="button"
                onClick={relinkImages}
                disabled={relinking}
                className="font-semibold underline disabled:opacity-60"
              >
                {relinking ? t("Kopplar in bilder …") : t("Koppla in bilderna nu")}
              </button>, err: relinkError && <div className="text-red-700 mt-1">{relinkError}</div> })}
            </div>
          )}

          {content && mode === "helhet" && (
            <div className="grid sm:grid-cols-2 gap-5.5">
              {THEME_VARIANTS.map((v, variantIndex) => (
                <div
                  key={v.id}
                  className={`relative bg-surface rounded-2xl overflow-hidden flex flex-col ${
                    v.recommended
                      ? "border-[1.5px] border-accent shadow-[0_0_0_3px_var(--tw-shadow-color)]"
                      : "border-[1.5px] border-line"
                  }`}
                  style={v.recommended ? ({ "--tw-shadow-color": "#F0FADB" } as React.CSSProperties) : undefined}
                >
                  {v.recommended && (
                    <div className="absolute top-3 right-3 bg-ink text-white text-[11px] font-semibold px-2.5 py-1 rounded-full tracking-wide z-10">
                      {t("REKOMMENDERAS")}
                    </div>
                  )}
                  {/* Bredare kort (2 per rad istället för 3) + 16:9-förhållande
                      (samma som de flesta skärmar) gör att förhandsvisningen
                      ser ut som en riktig webbläsarruta oavsett kortbredd —
                      en fast pixelhöjd skulle bara råka stämma vid en enda
                      bredd och bli fel vid alla andra skärmstorlekar. */}
                  <div className="aspect-[16/9] overflow-hidden relative border-b border-line">
                    <div
                      className="absolute top-0 left-0 w-[400%] origin-top-left"
                      style={{ transform: "scale(0.25)" }}
                    >
                      <SitePreview
                        content={variantContents[variantIndex] ?? content}
                        siteName={siteName}
                        fontOverride={v.font}
                        backgroundModeOverride={v.backgroundMode}
                        buttonStyleOverride={v.buttonStyle}
                        headerLayoutOverride={v.headerLayout}
                        heroLayoutOverride={v.heroLayout}
                        aboutLayoutOverride={v.aboutLayout}
                        gridLayoutOverride={v.gridLayout}
                        ctaLayoutOverride={v.ctaLayout}
                        skinOverride={v.skin ?? null}
                      />
                    </div>
                  </div>
                  <div className="px-5 py-5 flex flex-col flex-1">
                    <div className="font-semibold text-[15.5px] mb-1">{v.label}</div>
                    <div className="text-[13px] text-ink-dim mb-4 leading-relaxed flex-1">{v.desc}</div>
                    <button
                      onClick={() => choose(v.id, variantIndex)}
                      disabled={choosing !== null}
                      className="block text-center bg-accent text-accent-ink font-semibold text-[14px] py-2.5 rounded-[9px] disabled:opacity-60"
                    >
                      {choosing === v.id ? t("Sparar …") : t("Välj den här")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="text-center mt-6.5">
            <Link href="/bygger" className="text-[13.5px] text-ink-dim font-semibold">
              {t("← Be YourCoSite skriva om alltihop")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
