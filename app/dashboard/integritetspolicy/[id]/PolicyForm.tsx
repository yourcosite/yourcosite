"use client";

import { useT } from "@/components/I18nProvider";
import { useState } from "react";
import { useRouter } from "next/navigation";
import PrivacyPolicyUpload from "@/components/PrivacyPolicyUpload";

// Kundzonens sätt att skapa eller byta integritetspolicy för en sajt.
// Sparar via /api/sites/[id]/privacy-policy. Går inte att ta bort härifrån.
export default function PolicyForm({
  siteId,
  siteName,
  initialMode,
  initialFileUrl,
  initialText,
  initial,
}: {
  siteId: string;
  siteName: string;
  initialMode: "uploaded" | "generated" | null;
  initialFileUrl: string | null;
  initialText: string | null;
  initial: { orgNumber: string; address: string; email: string };
}) {
  const t = useT();
  const router = useRouter();
  const endpoint = `/api/sites/${siteId}/privacy-policy`;
  const [mode, setMode] = useState<"generated" | "uploaded">(initialMode ?? "generated");
  const [orgNumber, setOrgNumber] = useState(initial.orgNumber);
  const [address, setAddress] = useState(initial.address);
  const [email, setEmail] = useState(initial.email);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // Texten som faktiskt ligger sparad på sajten (visas så att kunden ser exakt vad som publiceras).
  const [savedText, setSavedText] = useState<string | null>(initialMode === "generated" ? initialText : null);

  const saveGenerated = async () => {
    setError("");
    if (!orgNumber.trim() || !address.trim() || !email.trim()) {
      setError(t("Fyll i organisationsnummer, adress och e-post."));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "generated", orgNumber, address, email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("Något gick fel."));
      setSavedText(typeof data.text === "string" ? data.text : null);
      setDone(true);
      router.refresh();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full border border-line rounded-[10px] px-3.5 py-2.5 text-[14.5px] bg-surface";
  const choice = (m: "generated" | "uploaded") =>
    `text-left rounded-2xl border-[1.5px] px-4 py-3.5 ${mode === m ? "border-ink bg-surface" : "border-line bg-surface opacity-80"}`;

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
        <button type="button" onClick={() => setMode("generated")} className={choice("generated")}>
          <div className="font-semibold text-[14.5px]">{t("Skriv en åt mig")}</div>
          <div className="text-[12.5px] text-ink-dim mt-0.5">{t("Utifrån dina uppgifter")}</div>
        </button>
        <button type="button" onClick={() => setMode("uploaded")} className={choice("uploaded")}>
          <div className="font-semibold text-[14.5px]">{t("Jag har redan en")}</div>
          <div className="text-[12.5px] text-ink-dim mt-0.5">{t("Ladda upp din egen fil")}</div>
        </button>
      </div>

      {mode === "uploaded" ? (
        <PrivacyPolicyUpload
          endpoint={endpoint}
          allowRemove={false}
          initialFileUrl={initialMode === "uploaded" ? initialFileUrl : null}
          onUploadingChange={setUploading}
          onChange={(u) => { if (u) { setDone(true); router.refresh(); } }}
        />
      ) : (
        <div className="space-y-3.5">
          <label className="block text-[13px] font-semibold">
            {t("Organisationsnummer")}
            <input className={`${input} mt-1 font-normal`} value={orgNumber} onChange={(e) => setOrgNumber(e.target.value)} placeholder={t("XXXXXX-XXXX")} />
          </label>
          <label className="block text-[13px] font-semibold">
            {t("Adress")}
            <input className={`${input} mt-1 font-normal`} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("Gatuadress, postnummer, ort")} />
          </label>
          <label className="block text-[13px] font-semibold">
            {t("Kontakt-e-post för dataskyddsfrågor")}
            <input type="email" className={`${input} mt-1 font-normal`} value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("dataskydd@dittforetag.se")} />
          </label>
          <p className="text-[12.5px] text-ink-dim">
            {t("Texten vi skriver är en enkel standardmall, inte juridisk rådgivning — bra att låta någon kunnig granska den innan du litar helt på den.")}
          </p>
          <button
            type="button"
            onClick={saveGenerated}
            disabled={saving || uploading}
            className="bg-ink text-white font-semibold text-[14px] px-5 py-2.5 rounded-full disabled:opacity-60"
          >
            {saving ? t("Sparar …") : initialMode === "generated" ? t("Uppdatera policyn") : t("Skapa integritetspolicy")}
          </button>
        </div>
      )}

      {savedText && mode === "generated" && (
        <div className="mt-6">
          <div className="text-[12.5px] font-semibold text-ink-dim mb-1.5">{t("Så här ser den sparade texten ut på sajten")}</div>
          <pre className="whitespace-pre-wrap text-[12.5px] leading-relaxed bg-surface border border-line rounded-xl p-3.5 max-h-[360px] overflow-auto font-sans">{savedText}</pre>
        </div>
      )}
      {error && <p className="text-[13px] text-red-600 mt-3">{error}</p>}
      {done && (
        <p className="text-[13.5px] font-semibold text-[#1E6B34] mt-4">
          {t("Klart! Länken till integritetspolicyn finns nu i sidfoten på {name}.", { name: siteName })}
        </p>
      )}
    </div>
  );
}
