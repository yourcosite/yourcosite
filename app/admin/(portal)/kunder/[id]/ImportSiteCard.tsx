"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type SiteRow = { id: string; name: string; status: string; created_at: string };

export default function ImportSiteCard({ customerId }: { customerId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sites, setSites] = useState<SiteRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const call = async (payload: Record<string, unknown>) => {
    const res = await fetch(`/api/admin/customers/${customerId}/import-site`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromEmail: email, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  };

  const find = async () => {
    setBusy("list"); setErr(null); setMsg(null); setSites(null);
    const { ok, data } = await call({ action: "list" });
    setBusy(null);
    if (!ok) return setErr(data.error ?? "Något gick fel.");
    setSites(data.sites);
    if (data.sites.length === 0) setMsg("Kontot har inga sajter.");
  };

  const cleanup = async () => {
    setBusy("cleanup"); setErr(null); setMsg(null);
    const dry = await call({ action: "cleanup" });
    if (!dry.ok) { setBusy(null); return setErr(dry.data.error ?? "Något gick fel."); }
    const n = dry.data.toDelete as number;
    if (n === 0) { setBusy(null); return setMsg("Inget att rensa."); }
    const okGo = confirm(`${n} bilder som sajten inte använder tas bort ur kundens bildbibliotek (${dry.data.keep} behålls). Originalen på ${email} rörs inte. Ta bort?`);
    if (!okGo) { setBusy(null); return; }
    const res = await call({ action: "cleanup", confirm: true });
    setBusy(null);
    if (!res.ok) return setErr(res.data.error ?? "Något gick fel.");
    setMsg(`Rensat: ${res.data.deleted} bilder borttagna` + (res.data.failed ? `, misslyckades: ${res.data.failed}` : "") + ".");
  };

  const copyOnly = async () => {
    if (!confirm(`Kopiera de bilder som kundens sajt använder från ${email} till kundens bildbibliotek? Inget flyttas eller tas bort.`)) return;
    setBusy("images"); setErr(null); setMsg(null);
    const { ok, data } = await call({ action: "images" });
    setBusy(null);
    if (!ok) return setErr(data.error ?? "Något gick fel.");
    setMsg(
      `Bilder kopierade: ${data.copied}` +
        (data.skipped ? `, fanns redan: ${data.skipped}` : "") +
        (data.failed ? `, misslyckades: ${data.failed}` : "") + "."
    );
  };

  const move = async (s: SiteRow) => {
    if (!confirm(`Flytta sajten "${s.name}" från ${email} till den här kunden? Bilder kopieras, originalen ligger kvar.`)) return;
    setBusy(s.id); setErr(null); setMsg(null);
    const { ok, data } = await call({ action: "move", siteId: s.id });
    setBusy(null);
    if (!ok) return setErr(data.error ?? "Något gick fel.");
    setSites(null);
    setMsg(
      `Klart: "${data.siteName}" ligger nu hos kunden. Bilder kopierade: ${data.copied}` +
        (data.skipped ? `, fanns redan: ${data.skipped}` : "") +
        (data.failed ? `, misslyckades: ${data.failed}` : "") + "."
    );
    router.refresh();
  };

  return (
    <div className="bg-surface border border-line rounded-2xl p-5.5">
      <div className="font-semibold text-[15.5px] mb-1.5">Flytta in sajt från annat konto</div>
      <p className="text-[13px] text-ink-dim mb-3">
        Till exempel en sajt du byggt på ditt testkonto. Sajten och dess bokningar byter ägare och de bilder sajten använder kopieras till kundens bildbibliotek.
      </p>
      <div className="flex gap-2 flex-wrap">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="E-post för kontot sajten ligger på"
          className="flex-1 min-w-[200px] bg-bg border border-line rounded-lg px-3 py-2 text-[13.5px]"
        />
        <button
          onClick={find}
          disabled={!email.trim() || busy !== null}
          className="bg-surface border border-line text-ink font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
        >
          {busy === "list" ? "Söker…" : "Hitta sajter"}
        </button>
        <button
          onClick={copyOnly}
          disabled={!email.trim() || busy !== null}
          className="bg-surface border border-line text-ink font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
        >
          {busy === "images" ? "Kopierar…" : "Kopiera bara bilder"}
        </button>
        <button
          onClick={cleanup}
          disabled={!email.trim() || busy !== null}
          className="bg-surface border border-line text-warm font-semibold text-[13px] px-4 py-2.5 rounded-lg disabled:opacity-60"
        >
          {busy === "cleanup" ? "Rensar…" : "Rensa oanvända kopior"}
        </button>
      </div>
      {sites && sites.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {sites.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 bg-bg rounded-lg px-3 py-2.5 text-[13.5px]">
              <div className="min-w-0">
                <div className="font-medium truncate">{s.name}</div>
                <div className="text-[12px] text-ink-dim">{s.status}</div>
              </div>
              <button
                onClick={() => move(s)}
                disabled={busy !== null}
                className="bg-ink text-white font-semibold text-[13px] px-3.5 py-2 rounded-lg disabled:opacity-60 shrink-0"
              >
                {busy === s.id ? "Flyttar…" : "Flytta hit"}
              </button>
            </div>
          ))}
        </div>
      )}
      {msg && <p className="text-[13px] mt-3">{msg}</p>}
      {err && <p className="text-[13px] mt-3 text-red-600">{err}</p>}
    </div>
  );
}
