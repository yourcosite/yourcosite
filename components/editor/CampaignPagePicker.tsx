"use client";

import { useState } from "react";
import { useT } from "@/components/I18nProvider";
import SitePreview from "@/components/SitePreview";
import { CAMPAIGN_PAGE_TEMPLATES } from "@/lib/campaignPages";
import type { SiteContent } from "@/lib/contentModel";

// Väljaren för "Skapa kampanjsida": ett namn och sex mallar med förhandsvisning
// på kundens egen sajt. Används i Sidor-panelen och i Kampanjer-panelen. Sidan
// skapas av PATCH /api/sites/[id] (action addCampaign) och läggs sist i menyn.
export default function CampaignPagePicker({
  siteId,
  siteName,
  content,
  onCreated,
  onCancel,
}: {
  siteId: string;
  siteName?: string;
  content: SiteContent;
  onCreated: (content: SiteContent, page: { label: string; path: string }) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const create = async (template: string) => {
    setBusy(template);
    setError("");
    try {
      const name = label.trim() || t("Kampanj");
      const res = await fetch(`/api/sites/${siteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "addCampaign", template, label: name }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || t("Kunde inte skapa sidan.")); return; }
      onCreated(data.content, { label: name, path: data.newPath });
    } catch {
      setError(t("Kunde inte skapa sidan just nu."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="border border-line rounded-xl px-4 py-3.5 bg-surface mb-3">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[13px] font-semibold">{t("Välj en mall för kampanjsidan")}</div>
        <button type="button" onClick={onCancel} className="text-[12.5px] text-ink-dim underline">{t("Avbryt")}</button>
      </div>
      <label className="block text-[11.5px] font-semibold text-ink-dim mb-1">{t("Namn i menyn")}</label>
      <input
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder={t("t.ex. Julkampanj")}
        className="w-full min-w-0 border border-line rounded-lg px-3 py-2 text-[13.5px] mb-3"
      />
      {error && <div className="text-[12.5px] text-warm font-semibold mb-2">{error}</div>}
      <div className="grid gap-3">
        {CAMPAIGN_PAGE_TEMPLATES.map((tpl) => {
          const pg = tpl.build({ path: "/kampanj-forhandsvisning", label: label.trim() || t("Kampanj") });
          return (
            <button
              key={tpl.id}
              type="button"
              disabled={!!busy}
              onClick={() => create(tpl.id)}
              className="text-left rounded-xl border border-line overflow-hidden bg-white hover:border-ink-dim disabled:opacity-60 min-w-0"
            >
              <div className="aspect-[16/10] overflow-hidden relative border-b border-line pointer-events-none">
                <div className="absolute top-0 left-0 w-[400%] origin-top-left" style={{ transform: "scale(0.25)" }}>
                  <SitePreview content={{ ...content, pages: [...content.pages, pg] }} siteName={siteName || ""} activePath={pg.path} />
                </div>
              </div>
              <div className="px-3 py-2.5">
                <div className="font-semibold text-[13.5px]">{busy === tpl.id ? t("Skapar …") : t(tpl.name)}</div>
                <div className="text-[12px] text-ink-dim mt-0.5">{t(tpl.desc)}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
