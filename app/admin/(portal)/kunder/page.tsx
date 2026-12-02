import AdminCustomersClient from "./AdminCustomersClient";
import { siteAddress } from "@/lib/siteAddress";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function AdminCustomersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let canEdit = false;
  if (user) {
    const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    canEdit = me?.role === "admin" || me?.role === "superadmin";
  }

  const { data: customers, error: customersError } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, phone, company_name, org_number, address_street, address_postal_code, address_city, billing_email, chosen_plan, billing_setup_complete, role, created_at, sites!owner_id(id, name, domain, slug, custom_domain, status, plan)"
    )
    .order("created_at", { ascending: false });

  if (customersError) console.error("Kundlistan kunde inte hämtas:", customersError.message);

  // Inbjudna användare (medlemmar på någon annans konto, eller med en väntande
  // inbjudan) visas inte här utan under respektive kund, så länge de inte har
  // en egen sajt. Tabellerna kommer från supabase/flera-anvandare.sql.
  const memberIds = new Set<string>();
  const invitedEmails = new Set<string>();
  try {
    const admin = createAdminClient();
    const { data: ms } = await admin.from("account_members").select("user_id");
    (ms ?? []).forEach((m: any) => memberIds.add(m.user_id));
    const { data: inv } = await admin.from("account_invites").select("email").is("accepted_at", null).gt("expires_at", new Date().toISOString());
    (inv ?? []).forEach((i: any) => invitedEmails.add(String(i.email).toLowerCase()));
  } catch {
    /* tabellerna saknas än */
  }
  const isInvitedUser = (c: any) =>
    (c.sites ?? []).length === 0 && (memberIds.has(c.id) || (c.email && invitedEmails.has(String(c.email).toLowerCase())));

  return (
    <AdminCustomersClient
      initialCustomers={
        (customers ?? []).filter((c) => !["support", "admin", "superadmin"].includes(c.role) && !isInvitedUser(c)).map((c: any) => ({ ...c, sites: (c.sites ?? []).map((x: any) => ({ ...x, domain: siteAddress(x) })) })) as any
      }
      canEdit={canEdit}
    />
  );
}
