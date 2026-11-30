import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import AcceptInvite from "./AcceptInvite";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inbjudan", robots: { index: false } };

export default async function InvitePage({ params }: { params: { token: string } }) {
  const token = params.token;
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const admin = createAdminClient();
  const { data: inv } = valid ? await admin.from("account_invites").select("email, role, owner_id, accepted_at, expires_at").eq("token", token).maybeSingle() : { data: null };
  const expired = !inv || !!inv.accepted_at || new Date(inv.expires_at).getTime() < Date.now();

  let who = "";
  if (inv && !expired) {
    const { data: owner } = await admin.from("profiles").select("full_name, email, company_name").eq("id", inv.owner_id).single();
    who = owner?.company_name || owner?.full_name || owner?.email || "ett konto";
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const next = encodeURIComponent(`/bjud-in/${token}`);

  return (
    <main className="min-h-screen bg-bg font-sans flex items-center justify-center px-6 py-12">
      <div className="bg-surface border border-line rounded-2xl p-8 w-full max-w-[460px]">
        {expired || !inv ? (
          <>
            <h1 className="text-[24px] font-serif font-medium mb-2">Inbjudan fungerar inte</h1>
            <p className="text-[14.5px] text-ink-dim">Den har gått ut eller redan använts. Be personen som bjöd in dig att skicka en ny.</p>
          </>
        ) : (
          <>
            <h1 className="text-[24px] font-serif font-medium mb-2">Du är inbjuden</h1>
            <p className="text-[14.5px] text-ink-dim mb-5">
              Du har blivit inbjuden att vara {inv.role === "admin" ? "administratör" : "redaktör"} på <strong className="text-ink">{who}</strong> i YourCoSite.
              Inbjudan gäller <strong className="text-ink">{inv.email}</strong>.
            </p>
            {user ? (
              <AcceptInvite token={token} />
            ) : (
              <div className="flex flex-col gap-2.5">
                <Link href={`/logga-in?next=${next}`} className="bg-ink text-white text-center font-semibold text-[14px] px-4 py-3 rounded-lg">Logga in</Link>
                <Link href={`/skapa-konto?next=${next}`} className="bg-surface border border-line text-center font-semibold text-[14px] px-4 py-3 rounded-lg">Skapa konto</Link>
                <p className="text-[12.5px] text-ink-dim mt-1">Använd {inv.email} när du loggar in eller skapar kontot.</p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
