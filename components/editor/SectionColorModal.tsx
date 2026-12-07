"use client";

import { useState } from "react";
import { useT } from "@/components/I18nProvider";

// Bakgrundsfärg för en sektion utan att kunden behöver kunna hex: färdiga
// färger, reglage för nyans/mättnad/ljus med liveförhandsvisning, och systemets
// egen färgväljare. Sparas först när kunden trycker "Använd".

function hexToHsl(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [210, 40, 85];
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  const d = max - min;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}
function hslToHex(h: number, s: number, l: number): string {
  const S = s / 100, L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => Math.round(255 * (L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return "#" + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
}
function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}

export default function SectionColorModal({
  current,
  siteColors,
  busy,
  onSave,
  onClose,
}: {
  current: string | null;
  siteColors: string[];
  busy: boolean;
  onSave: (color: string | null) => void;
  onClose: () => void;
}) {
  const t = useT();
  const start = current && /^#[0-9a-f]{6}$/i.test(current) ? current : "#F4EFE6";
  const [[h, s, l], setHsl] = useState<[number, number, number]>(() => hexToHsl(start));
  const [touched, setTouched] = useState(false);
  const hex = hslToHex(h, s, l);
  const set = (v: [number, number, number]) => { setHsl(v); setTouched(true); };
  const pick = (c: string) => set(hexToHsl(c));
  const presets = Array.from(new Set(["#FFFFFF", "#F4EFE6", "#EDEDED", "#17171A", "#1D3B5A", "#2E7D5B", ...siteColors.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map((c) => c.toUpperCase())]));
  const track = "w-full h-3 rounded-full appearance-none cursor-pointer disabled:opacity-60";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true" aria-label={t("Bakgrundsfärg")}>
      <div className="bg-surface rounded-2xl p-4 w-full max-w-md shadow-xl max-h-[88vh] overflow-y-auto">
        <div className="text-[14px] font-semibold mb-1">{t("Bakgrundsfärg")}</div>
        <div className="text-[12px] text-ink-dim mb-3">{t("Gäller bara den här sektionen. Texten blir ljus eller mörk av sig själv så den går att läsa.")}</div>
        <div
          className="rounded-xl border border-line h-20 flex items-center justify-center text-[14px] font-semibold mb-3"
          style={{ background: hex, color: isLight(hex) ? "#17171A" : "#FFFFFF" }}
        >
          {t("Så här ser det ut")}
        </div>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {presets.map((c) => (
            <button key={c} type="button" disabled={busy} aria-label={c} onClick={() => pick(c)} className={`w-8 h-8 rounded-full border-2 disabled:opacity-60 ${touched && hex === c ? "border-accent ring-2 ring-accent" : "border-line"}`} style={{ background: c }} />
          ))}
          <label className="text-[12px] flex items-center gap-1.5 rounded-full border border-line px-2 py-1 cursor-pointer">
            {t("Egen färg")}
            <input type="color" disabled={busy} value={hex} onChange={(e) => pick(e.target.value)} className="w-6 h-6 p-0 border-0 bg-transparent" />
          </label>
        </div>
        <div className="grid gap-3">
          <label className="grid gap-1 text-[12px] text-ink-dim">
            {t("Färg")}
            <input type="range" min={0} max={359} value={h} disabled={busy} onChange={(e) => set([+e.target.value, s < 15 ? 60 : s, l])} className={track} style={{ background: "linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }} />
          </label>
          <label className="grid gap-1 text-[12px] text-ink-dim">
            {t("Styrka")}
            <input type="range" min={0} max={100} value={s} disabled={busy} onChange={(e) => set([h, +e.target.value, l])} className={track} style={{ background: `linear-gradient(90deg, ${hslToHex(h, 0, l)}, ${hslToHex(h, 100, l)})` }} />
          </label>
          <label className="grid gap-1 text-[12px] text-ink-dim">
            {t("Ljus och mörk")}
            <input type="range" min={5} max={97} value={l} disabled={busy} onChange={(e) => set([h, s, +e.target.value])} className={track} style={{ background: `linear-gradient(90deg, #000, ${hslToHex(h, s, 50)}, #fff)` }} />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
          <button type="button" disabled={busy || current === null} onClick={() => onSave(null)} className="text-[12.5px] underline text-ink-dim disabled:opacity-40 disabled:no-underline">
            {t("Ta bort färgen")}
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="text-[13px] px-3 py-1.5 rounded-full border border-line">{t("Avbryt")}</button>
            <button type="button" onClick={() => onSave(hex)} disabled={busy || !touched} className="text-[13px] font-semibold px-4 py-1.5 rounded-full bg-accent text-accent-ink disabled:opacity-60">{t("Använd")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
