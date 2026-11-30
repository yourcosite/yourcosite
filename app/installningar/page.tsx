import AccountHeader from "@/components/AccountHeader";
import Footer from "@/components/Footer";
import { isLocale, type Locale } from "@/lib/i18n/config";
import SettingsTabs from "./SettingsTabs";
import { createClient } from "@/lib/supabase/server";
import { actingOwnerIds } from "@/lib/accountAccess";

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let fullName = "";
  let phone = "";
  let companyName = "";
  let orgNumber = "";
  let addressStreet = "";
  let addressPostalCode = "";
  let addressCity = "";
  let billingEmail = "";
  let language: Locale = "sv";
  let notifyChangesPublished = true;
  let notifyBilling = true;
  let notifyTips = false;
  let siteCount = 0;
  let memberships: { memberId: string; ownerName: string; role: "admin" | "editor" }[] = [];
  let country = "SE";
  let extras: Record<string, string> = {};
  const email = user?.email ?? "";

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select(
        "full_name, phone, company_name, org_number, address_street, address_postal_code, address_city, billing_email, language, notify_changes_published, notify_billing, notify_tips"
      )
      .eq("id", user.id)
      .single();
    fullName = profile?.full_name ?? "";
    phone = profile?.phone ?? "";
    companyName = profile?.company_name ?? "";
    orgNumber = profile?.org_number ?? "";
    addressStreet = profile?.address_street ?? "";
    addressPostalCode = profile?.address_postal_code ?? "";
    addressCity = profile?.address_city ?? "";
    billingEmail = profile?.billing_email ?? "";
    language = isLocale(profile?.language) ? profile.language : "sv";
    notifyChangesPublished = profile?.notify_changes_published ?? true;
    notifyBilling = profile?.notify_billing ?? true;
    notifyTips = profile?.notify_tips ?? false;

    // Nya kolumner (supabase/sprak.sql) hämtas separat så sidan fungerar
    // även innan SQL-filen körts.
    const { data: more } = await supabase
      .from("profiles")
      .select("country, vat_number, legal_form, company_register, company_capital, company_representative")
      .eq("id", user.id)
      .single();
    if (more) {
      country = more.country ?? "SE";
      extras = {
        vatNumber: more.vat_number ?? "",
        legalForm: more.legal_form ?? "",
        register: more.company_register ?? "",
        capital: more.company_capital ?? "",
        representative: more.company_representative ?? "",
      };
    }

    const { count } = await supabase
      .from("sites")
      .select("id", { count: "exact", head: true })
      .in("owner_id", await actingOwnerIds(supabase, user.id));
    siteCount = count ?? 0;

    // Konton där användaren är medlem (supabase/flera-anvandare.sql). Fungerar
    // även innan SQL-filen körts (då blir listan tom).
    try {
      const { data: ms } = await supabase.from("account_members").select("id, owner_id, role").eq("user_id", user.id);
      if (ms && ms.length) {
        const { data: owners } = await supabase.from("profiles").select("id, full_name, company_name, email").in("id", ms.map((m: any) => m.owner_id));
        const by = new Map((owners ?? []).map((o: any) => [o.id, o]));
        memberships = ms.map((m: any) => {
          const o: any = by.get(m.owner_id);
          return { memberId: m.id, ownerName: o?.company_name || o?.full_name || o?.email || "", role: m.role };
        });
      }
    } catch {
      /* tabellen saknas än */
    }
  }

  return (
    <div className="min-h-screen bg-bg font-sans flex flex-col">
      <AccountHeader active="/installningar" userName={fullName || email} userEmail={email} />

      <div className="flex-1 px-6 md:px-12 py-10 flex flex-col md:flex-row gap-6 md:gap-10">
        <SettingsTabs
          fullName={fullName}
          email={email}
          phone={phone}
          companyName={companyName}
          orgNumber={orgNumber}
          addressStreet={addressStreet}
          addressPostalCode={addressPostalCode}
          addressCity={addressCity}
          billingEmail={billingEmail}
          language={language}
          notifyChangesPublished={notifyChangesPublished}
          notifyBilling={notifyBilling}
          notifyTips={notifyTips}
          siteCount={siteCount}
          memberships={memberships}
          accountCreatedAt={user?.created_at ?? null}
          country={country}
          extras={extras}
        />
      </div>
      <Footer />
    </div>
  );
}
