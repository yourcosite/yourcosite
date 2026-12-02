import { getT } from "@/lib/i18n/server";
import AccountHeader from "@/components/AccountHeader";
import Link from "next/link";
import Footer from "@/components/Footer";
import DashboardClient, { type SiteRow } from "./DashboardClient";
import { createClient } from "@/lib/supabase/server";
import { isValidSiteContent } from "@/lib/contentModel";
import { getAllowedSites, MAX_SITES_PER_ACCOUNT } from "@/lib/supabase/onboardingSite";
import { actingOwnerIds } from "@/lib/accountAccess";

export default async function DashboardPage({ searchParams }: { searchParams?: { betalning?: string } }) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let userName = t("Ditt konto");
  let userEmail = "";
  let sites: SiteRow[] = [];
  let allowedSites = MAX_SITES_PER_ACCOUNT;

  if (user) {
    userEmail = user.email ?? "";
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .single();
    userName = profile?.full_name || userEmail;
    allowedSites = await getAllowedSites(supabase, user.id);

    const { data: siteRows } = await supabase
      .from("sites")
      .select("id, name, domain, status, content, slug, custom_domain, privacy_policy_mode")
      // Personalen (admin/support) får läsa ALLA sajter via RLS — utan det
      // här filtret listades därför andras sajter i deras egen kundzon, och
      // ett klick på dem hittade inte sajten (redigeraren hämtar bara egna).
      .in("owner_id", await actingOwnerIds(supabase, user.id))
      .order("created_at", { ascending: false });
    // Kommande bekräftade bokningar per sajt (visas på sajtkorten). Misslyckas
    // frågan (t.ex. innan bokningstabellerna finns) visas helt enkelt inget antal.
    const upcoming: Record<string, number> = {};
    const { data: bookingRows } = await supabase
      .from("bookings")
      .select("site_id")
      .eq("status", "confirmed")
      .gte("starts_at", new Date().toISOString())
      .limit(2000);
    for (const b of bookingRows ?? []) upcoming[b.site_id] = (upcoming[b.site_id] || 0) + 1;
    sites = (siteRows ?? []).map((s) => ({
      upcomingBookings: upcoming[s.id] || 0,
      hasPolicy: !!(s as any).privacy_policy_mode,
      id: s.id,
      name: s.name,
      // Egen domän först, annars den gratis adressen (bara när sajten är live).
      domain: (s as any).custom_domain || (s.status === "live" && (s as any).slug ? `${String((s as any).slug).toLowerCase()}.yourcosite.com` : s.domain),
      status: s.status,
      // Bara sajter som hunnit till redigeringssteget har ett genererat
      // content ifyllt — de som fortfarande går igenom onboardingen visar
      // fortfarande sin platshållarfärg i kortet (se DashboardClient).
      content: isValidSiteContent(s.content) ? s.content : null,
    }));
  }

  // Sajter som hunnit till redigeringssteget (har innehåll) men saknar
  // integritetspolicy. Påminnelsen går inte att stänga: den ligger kvar tills
  // en policy är skapad eller uppladdad.
  const missingPolicy = sites.filter((s) => s.content && !s.hasPolicy);

  return (
    <div className="min-h-screen bg-bg font-sans flex flex-col">
      <AccountHeader active="/dashboard" userName={userName} userEmail={userEmail} />
      {searchParams?.betalning === "klar" && (
        <div className="mx-6 md:mx-12 mt-6 rounded-xl border border-[#BFE3C8] bg-[#E4F5E8] text-[#1E6B34] px-4 py-3 text-[14px] font-semibold">
          {t("Tack! Din betalning är klar och prenumerationen är igång.")}
        </div>
      )}
      {missingPolicy.length > 0 && (
        <div role="alert" className="mx-6 md:mx-12 mt-6 rounded-xl border border-[#F0C36D] bg-[#FFF4DB] text-[#6B4300] px-4 py-3.5">
          <div className="font-semibold text-[14.5px]">
            {missingPolicy.length === 1
              ? t("Din sajt saknar integritetspolicy")
              : t("{n} av dina sajter saknar integritetspolicy", { n: missingPolicy.length })}
          </div>
          <p className="text-[13.5px] mt-1">
            {t("Besökare ska kunna läsa hur du hanterar deras personuppgifter, särskilt när sajten har kontaktformulär eller bokning. Det tar ett par minuter att lägga till en.")}
          </p>
          <div className="flex flex-wrap gap-2 mt-2.5">
            {missingPolicy.map((s) => (
              <Link
                key={s.id}
                href={`/dashboard/integritetspolicy/${s.id}`}
                className="bg-[#6B4300] text-white font-semibold text-[13px] px-4 py-2 rounded-full"
              >
                {missingPolicy.length === 1 ? t("Lägg till integritetspolicy") : t("Lägg till för {name}", { name: s.name })}
              </Link>
            ))}
          </div>
        </div>
      )}
      <DashboardClient sites={sites} allowedSites={allowedSites} />
      <Footer />
    </div>
  );
}
