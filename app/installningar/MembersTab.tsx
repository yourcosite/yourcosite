"use client";

import { useT } from "@/components/I18nProvider";
import { useCallback, useEffect, useState } from "react";

type Member = { id: string; userId: string; role: "admin" | "editor"; name: string; email: string };
type Invite = { id: string; email: string; role: "admin" | "editor"; expires_at: string };
type Data = { myRole: string; max: number; owner: { name: string; email: string }; members: Member[]; invites: Invite[] };
export type Membership = { memberId: string; ownerName: string; role: "admin" | "editor" };

// Användare på kontot: ägaren bjuder in personer via e-post som Redaktör
// (redigerar sajten) eller Admin (kan också bjuda in, publicera, hantera
// domän och ta bort sajten). Fakturering och kontoborttagning är ägarens.
export default function MembersTab({ memberships }: { memberships: Membership[] }) {
  const t = useT();
  const [data, setData] = useState<Data | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "admin">("editor");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/account/members");
    if (res.ok) setData(await res.json());
    else setErr(t("Kunde inte hämta användarna."));
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("invite"); setErr(null); setMsg(null);
    const res = await fetch("/api/account/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setErr(d.error ?? t("Något gick fel."));
    setEmail("");
    setMsg(d.mailed ? t("Inbjudan är skickad.") : `${t("Mejlet kunde inte skickas. Skicka den här länken själv:")} ${d.link}`);
    load();
  };

  const call = async (key: string, url: string, init: RequestInit, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(key); setErr(null); setMsg(null);
    const res = await fetch(url, init);
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setErr(d.error ?? t("Något gick fel."));
    return true;
  };

  const changeRole = async (m: Member, r: string) => {
    if (await call(m.id, `/api/account/members/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: r }) })) load();
  };
  const remove = async (m: Member) => {
    if (await call(m.id, `/api/account/members/${m.id}`, { method: "DELETE" }, t("Ta bort {name} från kontot?", { name: m.name || m.email }))) load();
  };
  const revoke = async (i: Invite) => {
    if (await call(i.id, `/api/account/members/${i.id}?invite=1`, { method: "DELETE" })) load();
  };
  const leave = async (ms: Membership) => {
    if (await call(ms.memberId, `/api/account/members/${ms.memberId}`, { method: "DELETE" }, t("Lämna {name}?", { name: ms.ownerName }))) window.location.reload();
  };

  const roleLabel = (r: string) => (r === "admin" ? t("Admin") : t("Redaktör"));
  const canInvite = data && data.members.length + data.invites.length < data.max;

  return (
    <div className="max-w-[620px]">
      <h2 className="text-[20px] font-medium font-serif mb-1.5">{t("Användare")}</h2>
      <p className="text-[13.5px] text-ink-dim mb-5">
        {t("Bjud in kollegor eller medarbetare så att fler kan arbeta i sajten. Redaktör kan redigera sajten, svara på bokningar och se statistik. Admin kan dessutom bjuda in andra, publicera, hantera domän och ta bort sajten. Fakturering och att ta bort kontot är bara ägarens.")}
      </p>

      {!data && !err && <p className="text-[13.5px] text-ink-dim">{t("Laddar…")}</p>}

      {data && (
        <div className="bg-surface border border-line rounded-2xl divide-y divide-line mb-5">
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px]">
            <div className="min-w-0">
              <div className="font-medium truncate">{data.owner.name}</div>
              <div className="text-[12px] text-ink-dim truncate">{data.owner.email}</div>
            </div>
            <span className="text-[12px] font-semibold text-ink-dim">{t("Ägare")}</span>
          </div>
          {data.members.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px]">
              <div className="min-w-0">
                <div className="font-medium truncate">{m.name || m.email}</div>
                <div className="text-[12px] text-ink-dim truncate">{m.email}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={m.role}
                  disabled={busy !== null}
                  onChange={(e) => changeRole(m, e.target.value)}
                  className="bg-bg border border-line rounded-lg px-2 py-1.5 text-[12.5px]"
                >
                  <option value="editor">{t("Redaktör")}</option>
                  <option value="admin">{t("Admin")}</option>
                </select>
                <button onClick={() => remove(m)} disabled={busy !== null} className="text-[12.5px] font-semibold text-warm disabled:opacity-60">{t("Ta bort")}</button>
              </div>
            </div>
          ))}
          {data.invites.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px]">
              <div className="min-w-0">
                <div className="font-medium truncate">{i.email}</div>
                <div className="text-[12px] text-ink-dim">{t("Väntar på svar")} · {roleLabel(i.role)}</div>
              </div>
              <button onClick={() => revoke(i)} disabled={busy !== null} className="text-[12.5px] font-semibold text-warm shrink-0 disabled:opacity-60">{t("Dra tillbaka")}</button>
            </div>
          ))}
        </div>
      )}

      {data && canInvite && (
        <form onSubmit={invite} className="flex gap-2 flex-wrap mb-2">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("E-postadress")}
            className="flex-1 min-w-[200px] bg-surface border border-line rounded-lg px-3 py-2.5 text-[13.5px]"
          />
          <select value={role} onChange={(e) => setRole(e.target.value as "editor" | "admin")} className="bg-surface border border-line rounded-lg px-3 py-2.5 text-[13.5px]">
            <option value="editor">{t("Redaktör")}</option>
            <option value="admin">{t("Admin")}</option>
          </select>
          <button type="submit" disabled={busy !== null || !email.trim()} className="bg-ink text-white font-semibold text-[13.5px] px-4 py-2.5 rounded-lg disabled:opacity-60">
            {busy === "invite" ? t("Skickar…") : t("Bjud in")}
          </button>
        </form>
      )}
      {data && !canInvite && (
        <p className="text-[13px] text-ink-dim mb-2">{t("Kontot har nått gränsen på {n} extra användare.", { n: String(data.max) })}</p>
      )}
      {msg && <p className="text-[13px] mt-2 break-all">{msg}</p>}
      {err && <p className="text-[13px] mt-2 text-red-600">{err}</p>}

      {memberships.length > 0 && (
        <div className="mt-8">
          <h3 className="text-[15px] font-semibold mb-2">{t("Konton du är med i")}</h3>
          <div className="bg-surface border border-line rounded-2xl divide-y divide-line">
            {memberships.map((ms) => (
              <div key={ms.memberId} className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px]">
                <div className="min-w-0">
                  <div className="font-medium truncate">{ms.ownerName}</div>
                  <div className="text-[12px] text-ink-dim">{roleLabel(ms.role)}</div>
                </div>
                <button onClick={() => leave(ms)} disabled={busy !== null} className="text-[12.5px] font-semibold text-warm shrink-0 disabled:opacity-60">{t("Lämna")}</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
