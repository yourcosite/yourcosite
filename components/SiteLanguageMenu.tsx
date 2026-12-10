"use client";

import { useEffect, useRef, useState } from "react";
import Flag from "@/components/editor/Flag";
import type { LanguageStyle } from "@/lib/contentModel";

// Språkväljaren på kundens publicerade sajt. Visas bara när sajten har minst
// ett extra språk (se renderPublicSite). Varje språk är en vanlig länk till
// samma sida på det språket (/en/priser), så sökmotorer och besökare kan följa
// dem utan JavaScript. Menyn öppnas med ett klick och stängs med ett klick
// utanför eller Escape.
// onSelect används i redigeraren: ett klick byter förhandsvisningens språk i
// stället för att navigera till en adress.
export type SiteLanguageLink = { code: string; label: string; href: string; current: boolean; onSelect?: () => void };

export default function SiteLanguageMenu({
  links,
  color,
  menuBg,
  menuBorder,
  menuText,
  variant = "globe",
}: {
  links: SiteLanguageLink[];
  color: string;
  menuBg: string;
  menuBorder: string;
  menuText: string;
  variant?: Exclude<LanguageStyle, "hidden">;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = links.find((l) => l.current) ?? links[0];
  if (!current || links.length < 2) return null;

  // "codes": alla språk som korta länkar direkt i menyn, ingen dropdown.
  if (variant === "codes") {
    return (
      <nav className="flex items-center gap-0.5 flex-shrink-0 text-[12.5px] font-semibold uppercase tracking-wide" aria-label={current.label}>
        {links.map((l, i) => {
          const common = { lang: l.code, style: { color, opacity: l.current ? 1 : 0.6 }, className: `px-1.5 py-1 ${l.current ? "underline underline-offset-4" : ""}` };
          return (
            <span key={l.code} className="flex items-center">
              {i > 0 && <span aria-hidden="true" style={{ color, opacity: 0.35 }}>·</span>}
              {l.onSelect ? (
                <button type="button" onClick={l.onSelect} aria-current={l.current ? "true" : undefined} {...common}>{l.code}</button>
              ) : (
                <a href={l.href} hrefLang={l.code} aria-current={l.current ? "true" : undefined} {...common}>{l.code}</a>
              )}
            </span>
          );
        })}
      </nav>
    );
  }

  return (
    <div ref={root} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={current.label}
        className="flex items-center gap-1 h-9 px-1.5 text-[12.5px] font-semibold uppercase tracking-wide"
        style={{ color }}
      >
        {variant === "flag" ? (
          <Flag lang={current.code} size={20} />
        ) : variant === "globe" ? (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18" />
            <path d="M12 3c2.6 2.4 4 5.5 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.5-4-9s1.4-6.6 4-9z" />
          </svg>
        ) : null}
        {variant === "name" ? <span className="normal-case tracking-normal">{current.label}</span> : variant === "globe" ? current.code : null}
        {variant !== "globe" && (
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        )}
      </button>
      {open && (
        <ul
          className="absolute right-0 top-full mt-1 z-40 min-w-[150px] rounded-lg py-1.5 shadow-[0_12px_24px_rgba(0,0,0,0.15)]"
          style={{ background: menuBg, border: `1px solid ${menuBorder}` }}
        >
          {links.map((l) => (
            <li key={l.code}>
              {l.onSelect ? (
                <button
                  type="button"
                  onClick={() => {
                    l.onSelect!();
                    setOpen(false);
                  }}
                  lang={l.code}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2 text-[13px] font-semibold whitespace-nowrap text-left"
                  style={{ color: menuText, opacity: l.current ? 1 : 0.75 }}
                  aria-current={l.current ? "true" : undefined}
                >
                  <span className="flex items-center gap-2">{variant === "flag" && <Flag lang={l.code} size={18} />}{l.label}</span>
                  {l.current && <span aria-hidden="true">✓</span>}
                </button>
              ) : (
                <a
                  href={l.href}
                  hrefLang={l.code}
                  lang={l.code}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-[13px] font-semibold whitespace-nowrap"
                  style={{ color: menuText, opacity: l.current ? 1 : 0.75 }}
                  aria-current={l.current ? "true" : undefined}
                >
                  <span className="flex items-center gap-2">{variant === "flag" && <Flag lang={l.code} size={18} />}{l.label}</span>
                  {l.current && <span aria-hidden="true">✓</span>}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Sätter <html lang> till sajtens språk. Rotlayouten känner bara till
// verktygets eget språk, så en engelsk kundsajt skulle annars märkas "sv".
export function HtmlLang({ lang }: { lang: string }) {
  useEffect(() => {
    const prev = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = prev;
    };
  }, [lang]);
  return null;
}
