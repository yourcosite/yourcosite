"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const accept = async () => {
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/account/members/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setErr(data.error ?? "Något gick fel.");
    }
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <div>
      <button onClick={accept} disabled={busy} className="w-full bg-ink text-white font-semibold text-[14px] px-4 py-3 rounded-lg disabled:opacity-60">
        {busy ? "Går med…" : "Tacka ja"}
      </button>
      {err && <p className="text-[13px] text-red-600 mt-3">{err}</p>}
    </div>
  );
}
