import { siteAddress } from "@/lib/siteAddress";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import CustomerDetailClient from "./CustomerDetailClient";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function CustomerDetailPage({ params }: { params: { id: string } }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let role: "support" | "admin" | "superadmin" | null = null;
  if (user) {
    const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    role = (me?.role as typeof role) ?? null;
  }

  const { data: customer } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, phone, company_name, org_number, address_street, address_postal_code, address_city, billing_email, chosen_plan, billing_setup_complete, billing_status, billing_exempt, stripe_subscription_id, created_at, sites!owner_id(id, name, domain, slug, custom_domain, status, plan, created_at)"
    )
    .eq("id", params.id)
    .eq("role", "customer")
    .single();

  if (!customer) notFound();

  // Nya kolumner och supporthistoriken kommer från supabase/sprak.sql;
  // sidan fungerar även innan den körts.
  const { data: extra } = await supabase
    .from("profiles")
    .select("country, language, vat_number, legal_form, company_register, company_capital, company_representative")
    .eq("id", params.id)
    .maybeSingle();
  // Extra sajter (supabase/andringar-spark.sql) hämtas för sig, så sidan
  // fungerar även innan kolumnen finns.
  const { data: extraSitesRow } = await supabase.from("profiles").select("extra_sites, billing_exempt, extra_languages").eq("id", params.id).maybeSingle();
  let supportHistory: any[] = [];
  const hist = await supabase
    .from("support_messages")
    .select("id, source, message, message_sv, language, status, created_at, replies:support_replies(id, body_sv, body_sent, language, emailed, created_at)")
    .eq("user_id", params.id)
    .order("created_at", { ascending: false });
  if (hist.data) supportHistory = hist.data;
  else {
    const old = await supabase
      .from("support_messages")
      .select("id, source, message, status, created_at")
      .eq("user_id", params.id)
      .order("created_at", { ascending: false });
    supportHistory = old.data ?? [];
  }

  const { data: notes } = await supabase
    .from("customer_notes")
    .select("id, content, author_name, created_at")
    .eq("customer_id", params.id)
    .order("created_at", { ascending: false });

  let activity: { id: string; action: string; actor_name: string; created_at: string }[] = [];
  if (role === "admin" || role === "superadmin") {
    const { data } = await supabase
      .from("admin_activity_log")
      .select("id, action, actor_name, created_at")
      .eq("target_id", params.id)
      .order("created_at", { ascending: false })
      .limit(15);
    activity = data ?? [];
  }

  // Användare på kontot (supabase/flera-anvandare.sql)
  const accountUsers: { id: string; name: string; email: string; role: string; pending: boolean }[] = [];
  try {
    const admin = createAdminClient();
    const { data: ms } = await admin.from("account_members").select("user_id, role").eq("owner_id", params.id).order("created_at");
    if (ms && ms.length) {
      const { data: profs } = await admin.from("profiles").select("id, full_name, email").in("id", ms.map((m: any) => m.user_id));
      const by = new Map((profs ?? []).map((p: any) => [p.id, p]));
      for (const m of ms as any[]) {
        const p: any = by.get(m.user_id);
        accountUsers.push({ id: m.user_id, name: p?.full_name || "", email: p?.email || "", role: m.role, pending: false });
      }
    }
    const { data: inv } = await admin
      .from("account_invites").select("id, email, role")
      .eq("owner_id", params.id).is("accepted_at", null).gt("expires_at", new Date().toISOString());
    for (const i of (inv ?? []) as any[]) accountUsers.push({ id: i.id, name: "", email: i.email, role: i.role, pending: true });
  } catch {
    /* tabellerna saknas än */
  }

  const canEdit = role === "admin" || role === "superadmin";
  const isSuperadmin = role === "superadmin";

  return (
    <CustomerDetailClient
      customer={{ ...(customer as any), sites: ((customer as any).sites ?? []).map((x: any) => ({ ...x, domain: siteAddress(x) })), ...(extra ?? {}), ...(extraSitesRow ?? {}) }}
      supportHistory={supportHistory}
      initialNotes={notes ?? []}
      activity={activity}
      accountUsers={accountUsers}
      canEdit={canEdit}
      isSuperadmin={isSuperadmin}
    />
  );
}
