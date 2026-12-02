"use client";

import { rich } from "@/lib/i18n/rich";
import { useT } from "@/components/I18nProvider";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import NewPin, { useNewPin } from "@/components/NewPin";
import SitePreview from "@/components/SitePreview";
import { CAMPAIGN_PAGE_TEMPLATES } from "@/lib/campaignPages";
import type { SiteContent } from "@/lib/contentModel";
import { pagesInTreeOrder, parentPathOf, childPagesOf, movePage } from "@/lib/pageTree";

type Site = { id: string; name?: string; content: SiteContent };

// Sidhanteringen. Körs både som egen sida (/sidor) och som panel inne i
// redigeraren (embedded): då skickas ändringar vidare via onContentChange så
// att redigeraren visar samma sidor, och "Öppna" byter sida i förhandsvisningen.
export default function PagesManager({
  siteId,
  embedded = false,
  onContentChange,
  onOpenPage,
}: {
  siteId?: string;
  embedded?: boolean;
  onContentChange?: (content: SiteContent) => void;
  onOpenPage?: (path: string) => void;
} = {}) {
  const t = useT();
  const [site, setSite] = useState<Site | null>(null);
  const applyContent = (c: SiteContent) => {
    setSite((prev) => (prev ? { ...prev, content: c } : prev));
    onContentChange?.(c);
  };
  const OpenLink = ({ path, className, children }: { path?: string; className: string; children: React.ReactNode }) =>
    embedded ? (
      <button type="button" onClick={() => onOpenPage?.(path || "/")} className={className}>{children}</button>
    ) : (
      <Link href={redigeraHref(path)} className={className}>{children}</Link>
    );
  const [loadError, setLoadError] = useState("");
  const [pendingRemovePath, setPendingRemovePath] = useState<string | null>(null);
  const [justRemoved, setJustRemoved] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  // "Lägg till ny sida"-flödet — till skillnad från tidigare (som bara
  // skapade "Ny sida 1", "Ny sida 2" osv. lokalt i webbläsaren utan att
  // spara något alls) ber vi nu kunden om ett riktigt namn direkt, och
  // sparar sidan på den faktiska sajten med samma.
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  // Tom sträng = en vanlig sida i huvudmenyn, annars sökvägen till huvudsidan.
  const [newParent, setNewParent] = useState("");
  const [addError, setAddError] = useState("");
  const [saving, setSaving] = useState(false);
  // "Skapa kampanjsida": välj en mall (lib/campaignPages.ts), den läggs sist i menyn.
  const campaignPagePin = useNewPin("campaign-page-2026-12", (site as { created_at?: string | null } | null)?.created_at);
  const [pickingCampaign, setPickingCampaign] = useState(false);
  const [campaignLabel, setCampaignLabel] = useState("");
  const [campaignBusy, setCampaignBusy] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<{ label: string; path: string } | null>(null);

  // Samma sajt-id som redigeraren skickade med hit (se
  // app/redigera/page.tsx/DashboardClient.tsx) — annars faller den här
  // panelen tillbaka på "senaste sajten", vilket på ett konto med flera
  // sajter kunde peka på en ANNAN sajt än den kunden faktiskt kom ifrån.
  const [siteIdParam, setSiteIdParam] = useState("");

  useEffect(() => {
    let requestedSiteId = siteId || "";
    try {
      if (!requestedSiteId) requestedSiteId = new URLSearchParams(window.location.search).get("site") || "";
    } catch {
      // Ignorera — faller tillbaka på "senaste sajten" som innan.
    }
    setSiteIdParam(requestedSiteId);

    fetch(`/api/sites/mine${requestedSiteId ? `?id=${encodeURIComponent(requestedSiteId)}` : ""}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.site) {
          setLoadError(t("Hittade ingen genererad sajt ännu."));
          return;
        }
        setSite(data.site);
      })
      .catch(() => setLoadError(t("Kunde inte hämta sajten.")));
  }, []);

  const redigeraHref = (extra?: string) => {
    const params = new URLSearchParams();
    if (siteIdParam) params.set("site", siteIdParam);
    if (extra) params.set("sida", extra);
    const qs = params.toString();
    return `/redigera${qs ? `?${qs}` : ""}`;
  };

  const allPages = site?.content.pages || [];
  const pages = pagesInTreeOrder(allPages);
  const possibleParents = allPages.filter((p) => p.path !== "/" && parentPathOf(p.path, allPages) === null);

  const startAdd = (parent = "") => {
    setAdding(true);
    setNewParent(parent);
    setNewLabel("");
    setAddError("");
  };

  const addCampaign = async (template: string) => {
    if (!site) return;
    setCampaignBusy(template);
    setAddError("");
    try {
      const label = campaignLabel.trim() || t("Kampanj");
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "addCampaign", template, label }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || t("Kunde inte skapa sidan."));
        return;
      }
      applyContent(data.content);
      setPickingCampaign(false);
      setJustAdded({ label, path: data.newPath });
      setJustRemoved(null);
    } catch {
      setAddError(t("Kunde inte skapa sidan just nu."));
    } finally {
      setCampaignBusy(null);
    }
  };

  const confirmAdd = async () => {
    const label = newLabel.trim();
    if (!label) {
      setAddError(t("Skriv ett namn för sidan."));
      return;
    }
    if (!site) return;
    setSaving(true);
    setAddError("");
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", label, parentPath: newParent || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || t("Kunde inte skapa sidan."));
        return;
      }
      applyContent(data.content);
      setAdding(false);
      setJustAdded({ label, path: data.newPath });
      setJustRemoved(null);
    } catch {
      setAddError(t("Kunde inte skapa sidan just nu."));
    } finally {
      setSaving(false);
    }
  };

  // Byta namn på en sida: bara namnet i menyn ändras, adressen ligger kvar så
  // att befintliga länkar inte går sönder.
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);
  const confirmRename = async () => {
    const label = renameValue.trim();
    if (!label) { setRenameError(t("Skriv ett namn för sidan.")); return; }
    if (!site || !renamingPath) return;
    setRenameSaving(true);
    setRenameError("");
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rename", path: renamingPath, label }),
      });
      const data = await res.json();
      if (!res.ok) { setRenameError(data.error || t("Kunde inte byta namn.")); return; }
      applyContent(data.content);
      setRenamingPath(null);
    } catch {
      setRenameError(t("Kunde inte byta namn just nu."));
    } finally {
      setRenameSaving(false);
    }
  };

  const [moving, setMoving] = useState(false);
  const move = async (path: string, direction: "up" | "down") => {
    if (!site || moving) return;
    setMoving(true);
    setAddError("");
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "move", path, direction }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || t("Kunde inte flytta sidan."));
        return;
      }
      applyContent(data.content);
      setJustAdded(null);
      setJustRemoved(null);
    } catch {
      setAddError(t("Kunde inte flytta sidan just nu."));
    } finally {
      setMoving(false);
    }
  };

  // Byt nivå: gör en befintlig sida till undersida (parentPath) eller
  // tillbaka till huvudsida (parentPath = ""). Adressen ändras och länkar
  // till sidan uppdateras på servern.
  const [reparenting, setReparenting] = useState<string | null>(null);
  const [reparentTarget, setReparentTarget] = useState("");
  const [reparentNotice, setReparentNotice] = useState("");
  const confirmReparent = async (path: string, parentPath: string) => {
    if (!site || moving) return;
    setMoving(true);
    setAddError("");
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reparent", path, parentPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || t("Kunde inte flytta sidan."));
        return;
      }
      const label = allPages.find((p) => p.path === path)?.label || path;
      applyContent(data.content);
      setReparenting(null);
      setReparentNotice(
        parentPath
          ? t("\"{label}\" är nu en undersida. Dess adress är {newPath}.", { label, newPath: data.newPath })
          : t("\"{label}\" är nu en egen sida i huvudmenyn. Dess adress är {newPath}.", { label, newPath: data.newPath })
      );
      setJustAdded(null);
      setJustRemoved(null);
    } catch {
      setAddError(t("Kunde inte flytta sidan just nu."));
    } finally {
      setMoving(false);
    }
  };

  // Drag och släpp. Överkant/underkant av en rad = före/efter den sidan,
  // mitten = bli undersida under den (bara för huvudsidor).
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ path: string; pos: "before" | "after" | "into" } | null>(null);
  // Kan den dragna sidan bli undersida under target? (Inte om den har egna
  // undersidor, om målet själv är en undersida eller om den redan ligger där.)
  const canNestInto = (targetPath: string) =>
    !!dragPath &&
    dragPath !== targetPath &&
    targetPath !== "/" &&
    parentPathOf(targetPath, allPages) === null &&
    parentPathOf(dragPath, allPages) !== targetPath &&
    childPagesOf(dragPath, allPages).length === 0;
  const zoneFor = (e: React.DragEvent<HTMLDivElement>, targetPath: string): "before" | "after" | "into" => {
    if (targetPath === "/") return "after";
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (!canNestInto(targetPath)) return y < 0.5 ? "before" : "after";
    // Redan i "undersida"-läge på den här raden: stanna kvar där (ingen
    // "efter"-zon) så rutan inte stänger sig medan man drar ner mot den.
    if (dropAt?.path === targetPath && dropAt.pos === "into") return y < 0.25 ? "before" : y > 0.9 ? "after" : "into";
    return y < 0.3 ? "before" : y > 0.7 ? "after" : "into";
  };
  const dropOn = async (targetPath: string, position: "before" | "after" | "into") => {
    const path = dragPath;
    setDragPath(null);
    setDropAt(null);
    if (!site || !path || path === targetPath || moving) return;
    setMoving(true);
    setAddError("");
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "place", path, targetPath, position }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || t("Kunde inte flytta sidan."));
        return;
      }
      const label = allPages.find((p) => p.path === path)?.label || path;
      applyContent(data.content);
      setJustAdded(null);
      setJustRemoved(null);
      setReparenting(null);
      setReparentNotice(data.newPath !== path ? t("\"{label}\" har flyttats. Dess nya adress är {newPath}.", { label, newPath: data.newPath }) : "");
    } catch {
      setAddError(t("Kunde inte flytta sidan just nu."));
    } finally {
      setMoving(false);
    }
  };

  const confirmRemove = async (path: string) => {
    if (!site) return;
    setRemoving(true);
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", path }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || t("Kunde inte ta bort sidan."));
        return;
      }
      const removedLabel = allPages.find((p) => p.path === path)?.label || path;
      applyContent(data.content);
      setPendingRemovePath(null);
      setJustRemoved(removedLabel);
      setJustAdded(null);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className={embedded ? "font-sans" : "min-h-screen bg-bg font-sans flex flex-col"}>
      {!embedded && <div className="flex items-center justify-between px-6 py-3.5 border-b border-line bg-surface flex-shrink-0">
        <div className="flex items-center gap-5">
          <Link href="/dashboard">
            <Logo light={false} />
          </Link>
          <div className="w-px h-5.5 bg-line" />
          <div>
            <div className="text-[14px] font-semibold">{site?.name || t("Din sajt")}</div>
          </div>
        </div>
        <Link
          href={redigeraHref()}
          className="flex items-center gap-1.5 text-[13px] font-semibold text-ink bg-bg border border-line px-4 py-2 rounded-full"
        >
          {t("← Till redigeraren")}
        </Link>
      </div>}

      <div className={embedded ? "" : "flex-1 px-6 md:px-12 py-8 flex justify-center"}>
        <div className={embedded ? "w-full" : "w-full max-w-[680px]"}>
          {!embedded && <h1 className="text-[27px] font-medium mb-1.5">{t("Sidor")}</h1>}
          <p className={`text-ink-dim ${embedded ? "text-[12px] mb-3.5 leading-relaxed" : "text-[13.5px] mb-5.5"}`}>
{embedded ? t("Dra en sida för att ändra ordningen i menyn. En ny sida skapas tom, berätta för Millie vad den ska innehålla.") : t("Hantera sidorna på er live-sajt. Dra en sida till rätt plats för att ändra ordningen i menyn. Håll den över en annan sida så öppnas en plats under den där du kan släppa för att göra den till undersida. På mobil eller surfplatta använder du pilarna ↑ och ↓ och knappen Flytta. En borttagen sida slutar genast visas för besökare. En ny sida skapas tom — berätta för Millie i redigeraren vad den ska innehålla.")}
          </p>

          {loadError && (
            <div className="bg-white border border-line rounded-xl p-6 text-center text-ink-dim text-[14px]">
              {loadError}
            </div>
          )}

          {!loadError && !site && (
            <div className="bg-white border border-line rounded-xl p-6 text-center text-ink-dim text-[14px]">
              {t("Hämtar din sajt …")}
            </div>
          )}

          {site && (
            <>
              <div
                className="flex flex-col gap-2.5 mb-4.5"
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt(null);
                }}
              >
                {pages.map((p) => {
                  const locked = p.path === "/";
                  const confirming = pendingRemovePath === p.path;
                  const empty = p.sections.length === 0;
                  const isChild = parentPathOf(p.path, allPages) !== null;
                  const childCount = childPagesOf(p.path, allPages).length;
                  const intoTarget = dropAt?.pos === "into" ? dropAt.path : null;
                  const kids = intoTarget ? childPagesOf(intoTarget, allPages) : [];
                  const showSlot =
                    !!intoTarget &&
                    (kids.length > 0 ? kids[kids.length - 1].path === p.path : p.path === intoTarget);
                  const intoLabel = intoTarget ? allPages.find((x) => x.path === intoTarget)?.label : "";
                  return (
                    <Fragment key={p.path}>
                    <div
                      draggable={!locked && !confirming && !moving}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", p.path);
                        setDragPath(p.path);
                      }}
                      onDragEnd={() => {
                        setDragPath(null);
                        setDropAt(null);
                      }}
                      onDragOver={(e) => {
                        if (!dragPath || dragPath === p.path) return;
                        e.preventDefault();
                        const pos = zoneFor(e, p.path);
                        if (dropAt?.path !== p.path || dropAt.pos !== pos) setDropAt({ path: p.path, pos });
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragPath) dropOn(p.path, zoneFor(e, p.path));
                      }}
                      className={`relative border rounded-xl px-4 py-3.5 bg-surface ${isChild ? (embedded ? "ml-5" : "ml-8") : ""} ${
                        dropAt?.path === p.path && dropAt.pos === "into" ? "border-accent" : "border-line"
                      } ${dragPath === p.path ? "opacity-40" : ""}`}
                    >
                      {dropAt?.path === p.path && dropAt.pos !== "into" && (
                        <div
                          className={`absolute left-2 right-2 h-[3px] rounded-full bg-accent pointer-events-none ${dropAt.pos === "before" ? "-top-[7px]" : "-bottom-[7px]"}`}
                        />
                      )}
                      <div className={`flex items-center gap-3 ${embedded ? "flex-wrap" : ""}`}>
                        {!locked && (
                          <span
                            className="text-ink-dim text-[15px] leading-none cursor-grab select-none -mr-1"
                            title={t("Dra för att flytta sidan")}
                            aria-hidden="true"
                          >
                            ⋮⋮
                          </span>
                        )}
                        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#6B6A66" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0">
                          <rect x="4" y="3" width="16" height="18" rx="2" />
                          <line x1="8" y1="8" x2="16" y2="8" />
                          <line x1="8" y1="12" x2="16" y2="12" />
                        </svg>
                        <div className={`flex-1 ${embedded ? "min-w-[140px]" : ""}`}>
                          {renamingPath === p.path ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                autoFocus
                                value={renameValue}
                                maxLength={60}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter") confirmRename(); if (e.key === "Escape") setRenamingPath(null); }}
                                aria-label={t("Nytt namn på sidan")}
                                className="flex-1 min-w-[120px] border border-line rounded-lg px-2.5 py-1.5 text-[13.5px]"
                              />
                              <button type="button" onClick={confirmRename} disabled={renameSaving} className="text-[12px] font-bold text-accent-ink bg-accent px-3 py-1.5 rounded-lg disabled:opacity-60">
                                {renameSaving ? t("Sparar …") : t("Spara")}
                              </button>
                              <button type="button" onClick={() => setRenamingPath(null)} className="text-[12px] font-semibold text-ink-dim px-2.5 py-1.5 border border-line rounded-lg">{t("Avbryt")}</button>
                              {renameError && <div className="basis-full text-[12px] text-warm font-semibold">{renameError}</div>}
                            </div>
                          ) : (
                            <div className="font-semibold text-[14.5px]">{p.label}</div>
                          )}
                          <div className="text-[12px] text-ink-dim mt-0.5">
                            {isChild ? t("Undersida · ") : childCount > 0 ? t(childCount === 1 ? "Huvudsida med {n} undersida · " : "Huvudsida med {n} undersidor · ", { n: childCount }) : ""}{p.path} · {empty ? t("Inget innehåll än") : t(p.sections.length === 1 ? "{n} sektion" : "{n} sektioner", { n: p.sections.length })}
                          </div>
                        </div>
                        {locked && (
                          <>
                            <button type="button" onClick={() => { setRenamingPath(p.path); setRenameValue(p.label); setRenameError(""); }} className="text-[12.5px] font-semibold text-ink-dim px-3 py-1.5 border border-line rounded-lg">{t("Byt namn")}</button>
                            <span className="text-[11px] text-ink-dim font-semibold">{t("Krävs av sajten")}</span>
                          </>
                        )}
                        {!locked && !confirming && (
                          <div className={`flex items-center gap-1 ${embedded ? "flex-wrap" : "flex-shrink-0"}`}>
                            <button
                              type="button"
                              onClick={() => { setRenamingPath(p.path); setRenameValue(p.label); setRenameError(""); }}
                              className="text-[12.5px] font-semibold text-ink-dim px-3 py-1.5 border border-line rounded-lg"
                            >
                              {t("Byt namn")}
                            </button>
                            <button
                              onClick={() => move(p.path, "up")}
                              disabled={moving || !movePage(allPages, p.path, "up")}
                              aria-label={t("Flytta {label} uppåt i menyn", { label: p.label })}
                              title={t("Flytta uppåt i menyn")}
                              className="w-8 h-8 rounded-lg border border-line flex items-center justify-center text-ink-dim disabled:opacity-30"
                            >
                              ↑
                            </button>
                            <button
                              onClick={() => move(p.path, "down")}
                              disabled={moving || !movePage(allPages, p.path, "down")}
                              aria-label={t("Flytta {label} nedåt i menyn", { label: p.label })}
                              title={t("Flytta nedåt i menyn")}
                              className="w-8 h-8 rounded-lg border border-line flex items-center justify-center text-ink-dim disabled:opacity-30"
                            >
                              ↓
                            </button>
                            {childCount === 0 && (isChild || possibleParents.some((pp) => pp.path !== p.path)) && (
                              <button
                                onClick={() => {
                                  setReparenting(reparenting === p.path ? null : p.path);
                                  setReparentTarget("");
                                  setReparentNotice("");
                                  setAddError("");
                                }}
                                className="text-[12.5px] font-semibold text-ink-dim px-3 py-1.5 border border-line rounded-lg"
                              >
                                {t("Flytta")}
                              </button>
                            )}
                            {!isChild && (
                              <button
                                onClick={() => startAdd(p.path)}
                                className="text-[12.5px] font-semibold text-ink-dim px-3 py-1.5 border border-line rounded-lg"
                              >
                                {t("+ Undersida")}
                              </button>
                            )}
                            <OpenLink
                              path={p.path}
                              className="text-[12.5px] font-semibold text-ink-dim px-3 py-1.5 border border-line rounded-lg"
                            >
                              {t("Öppna")}
                            </OpenLink>
                            <button
                              onClick={() => setPendingRemovePath(p.path)}
                              aria-label={`Ta bort ${p.label}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-dim flex-shrink-0"
                            >
                              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                              </svg>
                            </button>
                          </div>
                        )}
                        {confirming && (
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <button
                              onClick={() => setPendingRemovePath(null)}
                              className="text-[12.5px] font-semibold text-ink-dim px-3 py-1.5 border border-line rounded-lg"
                            >
                              {t("Avbryt")}
                            </button>
                            <button
                              onClick={() => confirmRemove(p.path)}
                              disabled={removing}
                              className="text-[12.5px] font-bold text-white bg-warm px-3 py-1.5 rounded-lg disabled:opacity-60"
                            >
                              {removing ? t("Tar bort …") : t("Ta bort permanent")}
                            </button>
                          </div>
                        )}
                      </div>
                      {reparenting === p.path && !confirming && (
                        <div className="mt-2.5 pt-2.5 border-t border-line">
                          <label className="block text-[11.5px] font-semibold text-ink-dim mb-1">{rich(t, "Var ska “{v1}” ligga?", {}, { v1: p.label })}</label>
                          <div className="flex items-center gap-2 flex-wrap">
                            <select
                              value={reparentTarget}
                              onChange={(e) => setReparentTarget(e.target.value)}
                              className="flex-1 min-w-[200px] border border-line rounded-lg px-3 py-2 text-[13.5px] bg-surface"
                            >
                              <option value="">{t("Välj plats …")}</option>
                              {isChild && <option value="__top">{t("Egen sida i huvudmenyn")}</option>}
                              {possibleParents
                                .filter((pp) => pp.path !== p.path && pp.path !== parentPathOf(p.path, allPages))
                                .map((pp) => (
                                  <option key={pp.path} value={pp.path}>{rich(t, "Undersida under “{v1}”", {}, { v1: pp.label })}</option>
                                ))}
                            </select>
                            <button
                              onClick={() => confirmReparent(p.path, reparentTarget === "__top" ? "" : reparentTarget)}
                              disabled={!reparentTarget || moving}
                              className="text-[12.5px] font-bold text-accent-ink bg-accent px-4 py-2 rounded-lg disabled:opacity-60"
                            >
                              {moving ? t("Flyttar …") : t("Flytta")}
                            </button>
                            <button
                              onClick={() => setReparenting(null)}
                              className="text-[12.5px] font-semibold text-ink-dim px-3 py-2 border border-line rounded-lg"
                            >
                              {t("Avbryt")}
                            </button>
                          </div>
                          <div className="text-[12px] text-ink-dim mt-2">
                            {t("Sidans webbadress ändras när den flyttas. Knappar på sajten som leder till sidan uppdateras automatiskt, men länkar ni skickat ut utanför sajten slutar fungera.")}
                          </div>
                        </div>
                      )}
                      {confirming && (
                        <div className="mt-2.5 pt-2.5 border-t border-line text-[12.5px] text-warm font-semibold">{rich(t, "Detta tar bort sidan permanent från den publicerade sajten{v1}. Går inte att ångra.", {}, { v1: childCount > 0 ? t(childCount === 1 ? ", tillsammans med dess {n} undersida" : ", tillsammans med dess {n} undersidor", { n: childCount }) : "" })}</div>
                      )}
                    </div>
                    {showSlot && (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (intoTarget && (dropAt?.path !== intoTarget || dropAt.pos !== "into")) setDropAt({ path: intoTarget, pos: "into" });
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (intoTarget) dropOn(intoTarget, "into");
                        }}
                        className="ml-8 rounded-xl border-2 border-dashed border-accent bg-accent-soft px-4 py-3.5 text-[13px] font-semibold text-ink flex items-center gap-2"
                      >
                        {rich(t, "<span>↳</span>Släpp här så blir sidan en undersida under “{intoLabel}”", { span: (c) => <span aria-hidden="true">{c}</span> }, { intoLabel })}</div>
                    )}
                    </Fragment>
                  );
                })}
              </div>

              {dragPath && (() => {
                const tops = pages.filter((x) => parentPathOf(x.path, allPages) === null);
                const lastTop = tops[tops.length - 1];
                if (!lastTop || lastTop.path === dragPath) return null;
                const active = dropAt?.path === lastTop.path && dropAt.pos === "after";
                return (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!active) setDropAt({ path: lastTop.path, pos: "after" });
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      dropOn(lastTop.path, "after");
                    }}
                    className={`-mt-1 mb-4.5 rounded-xl border-2 border-dashed px-4 py-4 text-center text-[13px] font-semibold ${active ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-dim"}`}
                  >
                    {t("Släpp här för att lägga sidan sist")}
                  </div>
                );
              })()}

              {addError && !adding && (
                <div className="bg-white border border-line rounded-lg px-4 py-3 mb-4.5 text-[13px] text-warm font-semibold">{addError}</div>
              )}

              {reparentNotice && (
                <div className="bg-accent-soft rounded-lg px-4 py-3 mb-4.5 text-[13px] text-ink font-semibold">{reparentNotice}</div>
              )}

              {justRemoved && (
                <div className="flex items-center gap-2.5 bg-accent-soft rounded-lg px-4 py-3 mb-4.5 text-[13px] text-ink font-semibold">{rich(t, "“{justRemoved}” har tagits bort och syns inte längre på sajten.", {}, { justRemoved })}</div>
              )}

              {justAdded && (
                <div className="flex items-center justify-between gap-3 bg-accent-soft rounded-lg px-4 py-3 mb-4.5 text-[13px] text-ink font-semibold">
                  <span>{rich(t, "“{v1}” är skapad och ligger redan i menyn.", {}, { v1: justAdded.label })}</span>
                  <OpenLink path={justAdded.path} className="whitespace-nowrap underline">
                    {embedded ? t("Visa sidan →") : t("Öppna i redigeraren →")}
                  </OpenLink>
                </div>
              )}

              {!adding && !pickingCampaign && (
                <button onClick={() => { campaignPagePin.dismiss(); setPickingCampaign(true); setCampaignLabel(""); setAddError(""); }} className="relative flex items-center gap-2 text-ink font-semibold text-[13.5px] py-1.5">
                  <span aria-hidden>📣</span>{t("Skapa kampanjsida")}
                  <NewPin id="campaign-page-2026-12" show={campaignPagePin.show} onDismiss={campaignPagePin.dismiss} />
                </button>
              )}
              {pickingCampaign && site && (
                <div className="border border-line rounded-xl px-4 py-3.5 bg-surface mb-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[13px] font-semibold">{t("Välj en mall för kampanjsidan")}</div>
                    <button onClick={() => setPickingCampaign(false)} className="text-[12.5px] text-ink-dim underline">{t("Avbryt")}</button>
                  </div>
                  <label className="block text-[11.5px] font-semibold text-ink-dim mb-1">{t("Namn i menyn")}</label>
                  <input
                    type="text"
                    value={campaignLabel}
                    onChange={(e) => setCampaignLabel(e.target.value)}
                    placeholder={t("t.ex. Julkampanj")}
                    className="w-full border border-line rounded-lg px-3 py-2 text-[13.5px] mb-3"
                  />
                  <div className="grid gap-3">
                    {CAMPAIGN_PAGE_TEMPLATES.map((tpl) => {
                      const pg = tpl.build({ path: "/kampanj-forhandsvisning", label: campaignLabel.trim() || t("Kampanj") });
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={!!campaignBusy}
                          onClick={() => addCampaign(tpl.id)}
                          className="text-left rounded-xl border border-line overflow-hidden bg-white hover:border-ink-dim disabled:opacity-60"
                        >
                          <div className="aspect-[16/10] overflow-hidden relative border-b border-line pointer-events-none">
                            <div className="absolute top-0 left-0 w-[400%] origin-top-left" style={{ transform: "scale(0.25)" }}>
                              <SitePreview content={{ ...site.content, pages: [...site.content.pages, pg] }} siteName={site.name || ""} activePath={pg.path} />
                            </div>
                          </div>
                          <div className="px-3 py-2.5">
                            <div className="font-semibold text-[13.5px]">{campaignBusy === tpl.id ? t("Skapar …") : t(tpl.name)}</div>
                            <div className="text-[12px] text-ink-dim mt-0.5">{t(tpl.desc)}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!adding ? (
                <button onClick={() => startAdd()} className="flex items-center gap-2 text-ink font-semibold text-[13.5px] py-1.5">
                  {rich(t, "{v1}Lägg till ny sida", {}, { v1: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg> })}</button>
              ) : (
                <div className="border border-line rounded-xl px-4 py-3.5 bg-surface">
                  <div className="text-[12.5px] font-semibold text-ink-dim mb-2">{t("Namn på den nya sidan")}</div>
                  <div className="mb-2.5">
                    <label className="block text-[11.5px] font-semibold text-ink-dim mb-1">{t("Placering")}</label>
                    <select
                      value={newParent}
                      onChange={(e) => setNewParent(e.target.value)}
                      className="w-full border border-line rounded-lg px-3 py-2 text-[13.5px] bg-surface"
                    >
                      <option value="">{t("Egen sida i huvudmenyn")}</option>
                      {possibleParents.map((pp) => (
                        <option key={pp.path} value={pp.path}>{rich(t, "Undersida under “{v1}”", {}, { v1: pp.label })}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      autoFocus
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && confirmAdd()}
                      placeholder={newParent ? t("t.ex. Produkt A") : t("t.ex. Vårt team")}
                      className="flex-1 min-w-[160px] border border-line rounded-lg px-3 py-2 text-[13.5px]"
                    />
                    <button
                      onClick={confirmAdd}
                      disabled={saving}
                      className="text-[12.5px] font-bold text-accent-ink bg-accent px-4 py-2 rounded-lg disabled:opacity-60"
                    >
                      {saving ? t("Skapar …") : t("Skapa")}
                    </button>
                    <button
                      onClick={() => setAdding(false)}
                      className="text-[12.5px] font-semibold text-ink-dim px-3 py-2 border border-line rounded-lg"
                    >
                      {t("Avbryt")}
                    </button>
                  </div>
                  {addError && <div className="text-[12px] text-warm font-semibold mt-2">{addError}</div>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
