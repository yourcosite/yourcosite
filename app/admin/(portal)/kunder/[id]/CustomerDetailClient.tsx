"use client";

import { billingBadge } from "@/lib/billingBadge";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ImportSiteCard from "./ImportSiteCard";
import { PLAN_LABELS, formatMoney, planPrice } from "@/lib/pricing";
import { billingCurrencyFor, COUNTRY_NAMES, isCountry } from "@/lib/i18n/country";

type Site = {
  id: string;
  name: string;
  domain: string | null;
  status: string;
  plan: string;
  created_at: string;
};

type Customer = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  company_name: string | null;
  org_number: string | null;
  address_street: string | null;
  address_postal_code: string | null;
  address_city: string | null;
  billing_email: string | null;
  chosen_plan: string | null;
  billing_setup_complete: boolean;
  billing_status?: string | null;
  billing_exempt?: boolean | null;
  stripe_subscription_id?: string | null;
  created_at: string;
  sites: Site[];
  country?: string | null;
  language?: string | null;
  vat_number?: string | null;
  legal_form?: string | null;
  company_register?: string | null;
  company_capital?: string | null;
  company_representative?: string | null;
};

type SupportItem = {
  id: string;
  source: string;
  message: string;
  message_sv?: string | null;
  language?: string | null;
  status: string;
  created_at: string;
  replies?: { id: string; body_sv: string; body_sent: string; language: string; emailed: boolean; created_at: string }[] | null;
};

type Note = { id: string; content: string; author_name: string | null; created_at: string };
type Activity = { id: string; action: string; actor_name: string | null; created_at: string };

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("sv-SE", { year: "numeric", month: "short", day: "numeric" });
}
function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("sv-SE", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function CustomerDetailClient({
  customer,
  initialNotes,
  supportHistory,
  activity,
  accountUsers,
  canEdit,
  isSuperadmin,
}: {
  customer: Customer;
  initialNotes: Note[];
  supportHistory: SupportItem[];
  activity: Activity[];
  accountUsers: { id: string; name: string; email: string; role: string; pending: boolean }[];
  canEdit: boolean;
  isSuperadmin: boolean;
}) {
  const router = useRouter();
  // Kunden kan ha flera sajter: visa alla och låt admin välja vilken som visas.
  const sites = [...(customer.sites ?? [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const [selectedSiteId, setSelectedSiteId] = useState<string | undefined>(sites[0]?.id);
  const site = sites.find((s) => s.id === selectedSiteId) ?? sites[0];

  const [notes, setNotes] = useState(initialNotes);
  const cur = billingCurrencyFor(customer.country);
  const [noteText, setNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusOverride, setStatusOverride] = useState<Record<string, string>>({});
  const siteStatus = site ? statusOverride[site.id] ?? site.status : undefined;
  const [planValue, setPlanValue] = useState(site?.plan ?? "bas");
  useEffect(() => { if (site?.plan) setPlanValue(site.plan); }, [site?.id]);
  const [changeUsage, setChangeUsage] = useState<{ enabled: boolean; used: number; limit: number } | null>(null);
  const [extraSites, setExtraSites] = useState<number>(Number((customer as any).extra_sites) || 0);
  const [savingSites, setSavingSites] = useState(false);
  const [billingExempt, setBillingExempt] = useState<boolean>(!!(customer as any).billing_exempt);
  const [extraLanguages, setExtraLanguages] = useState<number>(Number((customer as any).extra_languages) || 0);
  const [savingBilling, setSavingBilling] = useState(false);
  const saveBilling = async (patch: { billingExempt?: boolean; extraLanguages?: number }) => {
    setSavingBilling(true);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/billing-settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { alert(d.error || "Det gick inte att spara."); return; }
      if (patch.billingExempt !== undefined) setBillingExempt(patch.billingExempt);
      if (patch.extraLanguages !== undefined) setExtraLanguages(patch.extraLanguages);
    } finally {
      setSavingBilling(false);
    }
  };
  const [syncing, setSyncing] = useState(false);
  const syncBilling = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/sync-billing`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      alert(d.message || d.error || "Det gick inte att synka.");
      if (res.ok) router.refresh();
    } finally {
      setSyncing(false);
    }
  };
  const [coEdit, setCoEdit] = useState(false);
  const [coSaving, setCoSaving] = useState(false);
  const [co, setCo] = useState({
    orgNumber: customer.org_number ?? "",
    vatNumber: customer.vat_number ?? "",
    companyRepresentative: customer.company_representative ?? "",
  });
  const saveCompany = async () => {
    setCoSaving(true);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/company`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(co),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { alert(d.error || "Det gick inte att spara."); return; }
      setCo({ orgNumber: d.org_number ?? co.orgNumber, vatNumber: d.vat_number ?? co.vatNumber, companyRepresentative: d.company_representative ?? co.companyRepresentative });
      setCoEdit(false);
      router.refresh();
    } finally {
      setCoSaving(false);
    }
  };
  const [sendingReceipt, setSendingReceipt] = useState(false);
  const resendReceipt = async () => {
    const to = customer.billing_email || customer.email;
    if (!window.confirm(`Skicka betalningskvittot till ${to}?`)) return;
    setSendingReceipt(true);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/resend-receipt`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      alert(d.message || d.error || "Det gick inte att skicka.");
    } finally {
      setSendingReceipt(false);
    }
  };
  const saveExtraSites = async (n: number) => {
    setSavingSites(true);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/extra-sites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extraSites: n }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) setExtraSites(n);
      else alert(d.error || "Det gick inte att spara.");
    } finally {
      setSavingSites(false);
    }
  };
  const [addingChanges, setAddingChanges] = useState(false);
  // Varje sajt har egna ändringar: välj sajt när kunden har flera.
  const usageSiteId = site?.id;
  useEffect(() => {
    fetch(`/api/admin/customers/${customer.id}/addons${usageSiteId ? `?siteId=${usageSiteId}` : ""}`)
      .then((r) => r.json())
      .then((d) => setChangeUsage(d))
      .catch(() => {});
  }, [customer.id, usageSiteId]);
  const addExtraChanges = async () => {
    setAddingChanges(true);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/addons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: 50, siteId: usageSiteId }),
      });
      const d = await res.json();
      if (res.ok) setChangeUsage(d.usage);
      else alert(d.error || "Det gick inte att lägga till.");
    } finally {
      setAddingChanges(false);
    }
  };
  const [savingPlan, setSavingPlan] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    setSavingNote(true);
    const res = await fetch(`/api/admin/customers/${customer.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: noteText }),
    });
    setSavingNote(false);
    if (res.ok) {
      const data = await res.json();
      setNotes((n) => [data.note, ...n]);
      setNoteText("");
    }
  };

  const handleResetPassword = async () => {
    setBusy("reset");
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/reset-password`, { method: "POST" });
    setBusy(null);
    if (res.ok) setMessage("Återställningsmail skickat.");
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Kunde inte skicka mail.");
    }
  };

  const handleReset2fa = async () => {
    if (!window.confirm("Nollställa tvåstegsverifieringen för den här användaren? Användaren loggar sedan in med bara lösenord och sätter upp den på nytt.")) return;
    setBusy("reset2fa");
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/reset-2fa`, { method: "POST" });
    setBusy(null);
    if (res.ok) setMessage("Tvåstegsverifieringen är nollställd.");
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Kunde inte nollställa.");
    }
  };

  const handleSetPassword = async () => {
    const password = window.prompt("Skriv ett nytt lösenord åt kunden (minst 10 tecken). Berätta det för kunden på ett säkert sätt och be dem byta det.");
    if (!password) return;
    setBusy("setpw");
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/set-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setBusy(null);
    if (res.ok) setMessage("Nytt lösenord är satt.");
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Kunde inte sätta lösenordet.");
    }
  };

  const handleTogglePause = async () => {
    setBusy("pause");
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/toggle-pause`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId: site?.id }),
    });
    const data = await res.json();
    setBusy(null);
    if (res.ok) {
      if (site) setStatusOverride((o) => ({ ...o, [site.id]: data.status }));
      setMessage(data.status === "pausad" ? "Kontot är pausat." : "Kontot är återaktiverat.");
    } else {
      setError(data.error ?? "Kunde inte ändra status.");
    }
  };

  const handleImpersonate = async () => {
    if (!confirm("Det här loggar in dig som kunden i den här fliken. Längst ner på sidan finns en knapp för att gå tillbaka till adminvyn. Fortsätta?")) {
      return;
    }
    setBusy("impersonate");
    setError(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/impersonate`, { method: "POST" });
    const data = await res.json();
    setBusy(null);
    if (res.ok && data.actionLink) {
      window.location.href = data.actionLink;
    } else {
      setError(data.error ?? "Kunde inte logga in som kunden.");
    }
  };

  const handleDelete = async () => {
    setBusy("delete");
    const res = await fetch(`/api/admin/customers/${customer.id}`, { method: "DELETE" });
    setBusy(null);
    if (res.ok) {
      router.push("/admin/kunder");
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Kunde inte ta bort kunden.");
      setConfirmDelete(false);
    }
  };

  const handleSavePlan = async () => {
    setSavingPlan(true);
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: planValue, siteId: site?.id }),
    });
    const data = await res.json();
    setSavingPlan(false);
    if (res.ok) {
      setMessage("Planen är uppdaterad.");
    } else {
      setError(data.error ?? "Kunde inte ändra plan.");
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    const res = await fetch(`/api/admin/customers/${customer.id}/export`);
    if (!res.ok) {
      setExporting(false);
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Kunde inte exportera data.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kunddata-${customer.id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setExporting(false);
  };

  const statusLabel = siteStatus === "live" ? "LIVE" : siteStatus === "pausad" ? "PAUSAD" : site ? "UTKAST" : "INGEN SAJT";
  const statusBadge =
    statusLabel === "LIVE"
      ? "bg-[#DCFCE7] text-[#166534]"
      : statusLabel === "PAUSAD"
      ? "bg-[#FEE2E2] text-[#991B1B]"
      : statusLabel === "UTKAST"
      ? "bg-[#FDE68A] text-[#7C4A03]"
      : "bg-line text-ink-dim";

  return (
    <div className="px-4 md:px-11 py-7.5 max-w-[1100px]">
      <Link href="/admin/kunder" className="text-[13px] font-semibold text-ink-dim mb-4 inline-block">
        ← Tillbaka till kunder
      </Link>

      <div className="flex items-start justify-between flex-wrap gap-4 mb-6.5">
        <div>
          <h1 className="text-[26px] font-medium font-serif">
            {customer.company_name || customer.full_name || customer.email}
          </h1>
          <p className="text-[14.5px] text-ink-dim mt-1.5">
            {customer.full_name || "—"} · {customer.email}
            {site && (
              <>
                {" · "}
                {PLAN_LABELS[site.plan] ?? site.plan} — {formatMoney(planPrice(site.plan, cur), cur)}/mån
              </>
            )}
            {(() => { const bb = billingBadge(customer); return (
              <span title={bb.title}>
                {" · "}
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <span className="inline-block w-2 h-2 rounded-full" style={{ background: bb.dot }} />
                  {bb.text}
                </span>
              </span>
            ); })()}
            {!site && customer.chosen_plan && (
              <>
                {" · "}Valde {PLAN_LABELS[customer.chosen_plan] ?? customer.chosen_plan} vid registrering
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!customer.billing_exempt && (
            <button
              type="button"
              onClick={syncBilling}
              disabled={syncing}
              className="text-[12px] font-semibold px-2.5 py-1 rounded-full border border-line bg-surface disabled:opacity-60"
            >
              {syncing ? "Kollar …" : customer.stripe_subscription_id && customer.billing_status === "active" ? "Kolla mot Stripe" : "Synka betalning"}
            </button>
          )}
          {!customer.billing_exempt && (
            <button
              type="button"
              onClick={resendReceipt}
              disabled={sendingReceipt}
              className="text-[12px] font-semibold px-2.5 py-1 rounded-full border border-line bg-surface disabled:opacity-60"
            >
              {sendingReceipt ? "Skickar …" : "Skicka kvitto"}
            </button>
          )}
          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${statusBadge}`}>{statusLabel}</span>
        </div>
      </div>

      {canEdit && (
        <div className="flex flex-wrap gap-2.5 mb-6.5">
          <button
            onClick={handleResetPassword}
            disabled={busy === "reset"}
            className="bg-surface border border-line text-ink font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
          >
            {busy === "reset" ? "Skickar …" : "Återställ lösenord"}
          </button>
          <button
            onClick={handleSetPassword}
            disabled={busy === "setpw"}
            className="bg-surface border border-line text-ink font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
          >
            {busy === "setpw" ? "Sparar …" : "Sätt lösenord direkt"}
          </button>
          <button
            onClick={handleReset2fa}
            disabled={busy === "reset2fa"}
            className="bg-surface border border-line text-ink font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
          >
            {busy === "reset2fa" ? "Nollställer …" : "Nollställ tvåfaktor"}
          </button>
          {site && (siteStatus === "live" || siteStatus === "pausad") && (
            <button
              onClick={handleTogglePause}
              disabled={busy === "pause"}
              className="bg-surface border border-line text-warm font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
            >
              {busy === "pause"
                ? "Uppdaterar …"
                : siteStatus === "pausad"
                ? "Återaktivera konto"
                : "Pausa konto"}
            </button>
          )}
          {isSuperadmin && (
            <button
              onClick={handleImpersonate}
              disabled={busy === "impersonate"}
              className="bg-ink text-white font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
            >
              {busy === "impersonate" ? "Loggar in …" : "Logga in som kund"}
            </button>
          )}
          <button
            onClick={handleExport}
            disabled={exporting}
            className="bg-surface border border-line text-ink font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
          >
            {exporting ? "Exporterar …" : "Exportera data (GDPR)"}
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            className="text-warm font-semibold text-[13px] px-4 py-2.5"
          >
            Ta bort kund
          </button>
        </div>
      )}

      {message && <div className="text-[13.5px] text-[#166534] font-medium mb-4">{message}</div>}
      {error && <div className="text-[13.5px] text-warm font-medium mb-4">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-5">
        <div className="flex flex-col gap-5">
          <div className="bg-surface border border-line rounded-2xl p-5.5">
            <div className="flex items-center justify-between mb-3.5">
              <div className="font-semibold text-[15.5px]">Kontaktuppgifter</div>
              {canEdit && !coEdit && (
                <button type="button" onClick={() => setCoEdit(true)} className="text-[12.5px] font-semibold text-ink-dim hover:text-ink">
                  Ändra org.nr, moms och kontaktperson
                </button>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13.5px]">
              <Field label="Telefon" value={customer.phone} />
              <Field label="Land" value={customer.country && isCountry(customer.country) ? COUNTRY_NAMES[customer.country] : null} />
              <Field label="Språk" value={customer.language} />
              {coEdit ? (
                <>
                  <CoInput label="Org.nr" value={co.orgNumber} onChange={(v) => setCo((x) => ({ ...x, orgNumber: v }))} placeholder="556123-4567" />
                  <CoInput label="Momsnummer" value={co.vatNumber} onChange={(v) => setCo((x) => ({ ...x, vatNumber: v }))} placeholder="SE556123456701" />
                  <CoInput label="Kontaktperson" value={co.companyRepresentative} onChange={(v) => setCo((x) => ({ ...x, companyRepresentative: v }))} />
                  <div className="col-span-2 flex gap-2.5">
                    <button type="button" onClick={saveCompany} disabled={coSaving} className="bg-accent text-accent-ink font-semibold text-[13px] px-4 py-2 rounded-lg disabled:opacity-60">
                      {coSaving ? "Sparar …" : "Spara"}
                    </button>
                    <button type="button" onClick={() => { setCoEdit(false); setCo({ orgNumber: customer.org_number ?? "", vatNumber: customer.vat_number ?? "", companyRepresentative: customer.company_representative ?? "" }); }} className="text-[13px] font-semibold text-ink-dim px-3 py-2">
                      Avbryt
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Field label="Org.nr" value={co.orgNumber || null} />
                  <Field label="Momsnummer" value={co.vatNumber || null} />
                  <Field label="Kontaktperson" value={co.companyRepresentative || null} />
                </>
              )}
              <Field label="Adress" value={customer.address_street} />
              <Field
                label="Postnr / ort"
                value={[customer.address_postal_code, customer.address_city].filter(Boolean).join(" ")}
              />
              <Field label="Fakturerings-e-post" value={customer.billing_email} />
              <Field label="Kund sedan" value={formatDate(customer.created_at)} />
            </dl>
          </div>

          {sites.length > 0 && (
            <div className="bg-surface border border-line rounded-2xl p-5.5">
              <div className="font-semibold text-[15.5px] mb-3.5">Sajter ({sites.length})</div>
              <div className="flex flex-col gap-2">
                {sites.map((s) => {
                  const selected = s.id === site?.id;
                  const st = statusOverride[s.id] ?? s.status;
                  const badge =
                    st === "live"
                      ? "bg-[#DCFCE7] text-[#166534]"
                      : st === "pausad"
                      ? "bg-[#FEE2E2] text-[#991B1B]"
                      : "bg-[#FDE68A] text-[#7C4A03]";
                  const label = st === "live" ? "LIVE" : st === "pausad" ? "PAUSAD" : "UTKAST";
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSiteId(s.id)}
                      className={`text-left flex items-center justify-between gap-3 border rounded-xl px-3.5 py-2.5 text-[13.5px] ${
                        selected ? "border-ink bg-bg" : "border-line"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="font-semibold block truncate">{s.name || "Namnlös sajt"}</span>
                        <span className="text-[12px] text-ink-dim block truncate">
                          {s.domain || "Ingen domän"} · skapad {formatDate(s.created_at)}
                        </span>
                      </span>
                      <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${badge}`}>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-surface border border-line rounded-2xl p-5.5">
            <div className="font-semibold text-[15.5px] mb-3.5">{sites.length > 1 ? "Vald sajt" : "Aktuell sajt"}</div>
            {site ? (
              <>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13.5px] mb-4">
                  <Field label="Namn" value={site.name} />
                  <Field label="Domän" value={site.domain} />
                  <Field label="Skapad" value={formatDate(site.created_at)} />
                </dl>
                {canEdit ? (
                  <div className="border-t border-line pt-3.5">
                    <label className="block text-[11.5px] text-ink-dim uppercase tracking-wide mb-1.5">
                      Plan
                    </label>
                    <div className="flex items-center gap-2.5">
                      <select
                        value={planValue}
                        onChange={(e) => setPlanValue(e.target.value)}
                        className="border border-line rounded-[9px] px-3 py-2 text-[13.5px] bg-surface"
                      >
                        <option value="bas">Paket — {formatMoney(planPrice("bas", cur), cur)}/mån</option>
                        <option value="standard">Standard (äldre) — {formatMoney(planPrice("standard", cur), cur)}/mån</option>
                        <option value="premium">Premium (äldre) — {formatMoney(planPrice("premium", cur), cur)}/mån</option>
                      </select>
                      <button
                        onClick={handleSavePlan}
                        disabled={savingPlan || planValue === site.plan}
                        className="bg-accent text-accent-ink font-semibold text-[13px] px-4 py-2 rounded-lg disabled:opacity-60"
                      >
                        {savingPlan ? "Sparar …" : "Spara plan"}
                      </button>
                    </div>
                    <div className="mt-4 pt-3.5 border-t border-line">
                      <div className="text-[11.5px] text-ink-dim uppercase tracking-wide mb-1.5">Fakturering</div>
                      <label className="flex items-center gap-2.5 text-[13.5px] mb-2.5">
                        <input
                          type="checkbox"
                          checked={billingExempt}
                          disabled={savingBilling}
                          onChange={(e) => saveBilling({ billingExempt: e.target.checked })}
                        />
                        Kostnadsfritt konto (faktureras inte)
                      </label>
                      <label className="flex items-center gap-2.5 text-[13.5px]">
                        Extra språk
                        <select
                          value={extraLanguages}
                          disabled={savingBilling}
                          onChange={(e) => saveBilling({ extraLanguages: Number(e.target.value) })}
                          className="border border-line rounded-lg px-2.5 py-1.5 text-[13px] bg-surface"
                        >
                          <option value={0}>Inga</option>
                          <option value={1}>1 språk (ingår i paketet)</option>
                          <option value={2}>2 språk (39 kr/mån)</option>
                          <option value={3}>3 språk (59 kr/mån)</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-4 pt-3.5 border-t border-line">
                      <div className="text-[11.5px] text-ink-dim uppercase tracking-wide mb-1.5">Extra sajter (utöver den som ingår)</div>
                      <div className="flex items-center gap-2.5 text-[13.5px]">
                        <button onClick={() => saveExtraSites(Math.max(0, extraSites - 1))} disabled={savingSites || extraSites <= 0} className="border border-line font-semibold px-3 py-1 rounded-lg disabled:opacity-40">−</button>
                        <span>{extraSites} extra (totalt {1 + extraSites} sajter)</span>
                        <button onClick={() => saveExtraSites(Math.min(9, extraSites + 1))} disabled={savingSites || extraSites >= 9} className="border border-line font-semibold px-3 py-1 rounded-lg disabled:opacity-40">+</button>
                      </div>
                    </div>
                    <div className="mt-4 pt-3.5 border-t border-line">
                      <div className="text-[11.5px] text-ink-dim uppercase tracking-wide mb-1.5">Ändringar denna månad (per sajt)</div>
                      {sites.length > 1 && site && (
                        <div className="text-[12.5px] text-ink-dim mb-2">Gäller sajten {site.name}</div>
                      )}
                      <div className="flex items-center gap-2.5 text-[13.5px]">
                        <span>
                          {changeUsage?.enabled ? `${changeUsage.used} av ${changeUsage.limit} använda` : "Spärren är inte aktiv (kör andringar-spark.sql)"}
                        </span>
                        {changeUsage?.enabled && (
                          <button
                            onClick={addExtraChanges}
                            disabled={addingChanges}
                            className="border border-line font-semibold text-[13px] px-3.5 py-1.5 rounded-lg disabled:opacity-60"
                          >
                            {addingChanges ? "Lägger till …" : "Lägg till 50 extra"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <Field label="Plan" value={PLAN_LABELS[site.plan] ?? site.plan} />
                )}
              </>
            ) : (
              <p className="text-[13.5px] text-ink-dim">Har inte påbörjat onboardingen än.</p>
            )}
          </div>

          <div className="bg-surface border border-line rounded-2xl p-5.5">
            <div className="font-semibold text-[15.5px] mb-3.5">Supporthistorik</div>
            {supportHistory.length === 0 ? (
              <p className="text-[13.5px] text-ink-dim">Inga meddelanden från kunden än.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {supportHistory.map((m) => (
                  <div key={m.id} className="border border-line rounded-xl px-3.5 py-3 text-[13px]">
                    <div className="text-[11.5px] text-ink-dim mb-1">
                      Kunden · {formatDateTime(m.created_at)}
                      {m.language && m.language !== "sv" ? ` · ${m.language}` : ""} · {m.status}
                    </div>
                    <p className="whitespace-pre-wrap">{m.message_sv || m.message}</p>
                    {m.message_sv && (
                      <details className="mt-1 text-[12px] text-ink-dim">
                        <summary className="cursor-pointer">Original</summary>
                        <p className="mt-1 whitespace-pre-wrap">{m.message}</p>
                      </details>
                    )}
                    {(m.replies ?? [])
                      .slice()
                      .sort((a, b) => a.created_at.localeCompare(b.created_at))
                      .map((r) => (
                        <div key={r.id} className="mt-2 bg-bg rounded-lg px-3 py-2.5">
                          <div className="text-[11.5px] text-ink-dim mb-0.5">Vårt svar · {formatDateTime(r.created_at)}{r.emailed ? "" : " · inte mejlat"}</div>
                          <p className="whitespace-pre-wrap">{r.body_sv}</p>
                        </div>
                      ))}
                  </div>
                ))}
              </div>
            )}
            <Link href="/admin/meddelanden" className="text-[12.5px] font-semibold text-ink underline mt-3 inline-block">Öppna inkorgen</Link>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-5.5">
            <div className="font-semibold text-[15.5px] mb-3">Användare på kontot</div>
            {accountUsers.length === 0 ? (
              <p className="text-[13px] text-ink-dim">Inga extra användare. Kunden kan bjuda in kollegor under Inställningar, Användare.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {accountUsers.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-3 text-[13.5px]">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{u.name || u.email}</div>
                      {u.name && <div className="text-[12px] text-ink-dim truncate">{u.email}</div>}
                    </div>
                    <span className="text-[12px] text-ink-dim shrink-0">
                      {u.role === "admin" ? "Admin" : "Redaktör"}
                      {u.pending ? " · väntar på svar" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {canEdit && <ImportSiteCard customerId={customer.id} />}

          {canEdit && (
            <div className="bg-surface border border-line rounded-2xl p-5.5">
              <div className="font-semibold text-[15.5px] mb-3.5">Senaste aktivitet</div>
              {activity.length === 0 ? (
                <p className="text-[13.5px] text-ink-dim">Ingen loggad aktivitet än.</p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {activity.map((a) => (
                    <div key={a.id} className="text-[13px]">
                      <span className="font-semibold">{a.actor_name}</span>{" "}
                      <span className="text-ink-dim">{a.action} · {formatDateTime(a.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-surface border border-line rounded-2xl p-5.5 h-fit">
          <div className="font-semibold text-[15.5px] mb-3.5">Interna anteckningar</div>
          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Skriv en anteckning om kunden …"
            rows={3}
            className="w-full box-border border border-line rounded-[10px] p-3 text-[13px] resize-none mb-2.5"
          />
          <button
            onClick={handleAddNote}
            disabled={savingNote || !noteText.trim()}
            className="bg-accent text-accent-ink font-semibold text-[13px] px-4 py-2 rounded-lg disabled:opacity-60 mb-5"
          >
            {savingNote ? "Sparar …" : "Spara anteckning"}
          </button>

          <div className="flex flex-col gap-3.5">
            {notes.map((n) => (
              <div key={n.id} className="border-t border-line pt-3">
                <p className="text-[13px] leading-relaxed">{n.content}</p>
                <div className="text-[11.5px] text-ink-dim mt-1.5">
                  {n.author_name} · {formatDateTime(n.created_at)}
                </div>
              </div>
            ))}
            {notes.length === 0 && (
              <p className="text-[13px] text-ink-dim">Inga anteckningar än.</p>
            )}
          </div>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-30 px-4">
          <div className="bg-surface rounded-2xl p-6 w-full max-w-[420px]">
            <h2 className="text-[18px] font-semibold mb-3">Ta bort kund</h2>
            <p className="text-[14px] text-ink-dim leading-relaxed">
              Vill du ta bort <strong className="text-ink">{customer.full_name || customer.email}</strong>?
              Detta tar bort kontot permanent och går inte att ångra.
            </p>
            <div className="flex justify-end gap-2.5 mt-5">
              <button onClick={() => setConfirmDelete(false)} className="text-[13.5px] font-semibold text-ink-dim px-4 py-2.5">
                Avbryt
              </button>
              <button
                onClick={handleDelete}
                disabled={busy === "delete"}
                className="bg-warm text-white font-semibold text-[13.5px] px-5 py-2.5 rounded-lg disabled:opacity-60"
              >
                {busy === "delete" ? "Tar bort …" : "Ta bort permanent"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CoInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <dt className="text-[11.5px] text-ink-dim uppercase tracking-wide mb-0.5">{label}</dt>
      <dd>
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full border border-line rounded-lg px-2.5 py-1.5 text-[13.5px] bg-surface" />
      </dd>
    </div>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-[11.5px] text-ink-dim uppercase tracking-wide mb-0.5">{label}</dt>
      <dd className="font-medium">{value || "—"}</dd>
    </div>
  );
}
