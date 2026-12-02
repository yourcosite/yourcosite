import { getT } from "@/lib/i18n/server";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import AccountHeader from "@/components/AccountHeader";
import Footer from "@/components/Footer";
import { createClient } from "@/lib/supabase/server";
import { actingOwnerIds } from "@/lib/accountAccess";
import PolicyForm from "./PolicyForm";

export default async function SitePolicyPage({ params }: { params: { id: string } }) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/logga-in");

  const { data: site } = await supabase
    .from("sites")
    .select("id, name, owner_id, privacy_policy_mode, privacy_policy_file_url, privacy_policy_org_number, privacy_policy_address, privacy_policy_email")
    .eq("id", params.id)
    .in("owner_id", await actingOwnerIds(supabase, user.id))
    .maybeSingle();
  if (!site) notFound();

  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();
  const { data: owner } = await supabase
    .from("profiles")
    .select("org_number, address_street, address_postal_code, address_city, billing_email, email")
    .eq("id", site.owner_id)
    .maybeSingle();
  const o = (owner ?? {}) as Record<string, string | null>;
  const addr = [o.address_street, [o.address_postal_code, o.address_city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <div className="min-h-screen bg-bg font-sans flex flex-col">
      <AccountHeader active="/dashboard" userName={me?.full_name || user.email || ""} userEmail={user.email ?? ""} />
      <main className="flex-1 w-full max-w-[640px] mx-auto px-5 md:px-6 py-8 md:py-12">
        <Link href="/dashboard" className="text-[13px] font-semibold text-ink-dim">{t("← Tillbaka till Kundzonen")}</Link>
        <h1 className="text-[28px] md:text-[34px] font-medium mt-3 mb-2">{t("Integritetspolicy")}</h1>
        <p className="text-[14.5px] text-ink-dim mb-6">
          {t("Besökare på {name} ska kunna läsa hur du hanterar deras personuppgifter, särskilt när sajten har kontaktformulär eller bokning. Har du redan en policy kan du ladda upp den, annars skriver vi en enkel standardtext åt dig. En länk läggs i sidfoten.", { name: site.name })}
        </p>
        <PolicyForm
          siteId={site.id}
          siteName={site.name}
          initialMode={(site.privacy_policy_mode as "uploaded" | "generated" | null) ?? null}
          initialFileUrl={site.privacy_policy_file_url ?? null}
          initial={{
            orgNumber: site.privacy_policy_org_number || o.org_number || "",
            address: site.privacy_policy_address || addr,
            email: site.privacy_policy_email || o.billing_email || o.email || "",
          }}
        />
      </main>
      <Footer />
    </div>
  );
}
