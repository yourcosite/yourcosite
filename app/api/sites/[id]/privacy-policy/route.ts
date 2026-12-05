import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generatePrivacyPolicyText } from "@/lib/privacyPolicyTemplate";
import { actingOwnerIds } from "@/lib/accountAccess";
import { withErrorLog } from "@/lib/errorLog";

// Integritetspolicy för en befintlig sajt, satt från Kundzonen (samma två
// lägen som i onboardingen, se /api/onboarding/privacy-policy): "uploaded" =
// kundens egen fil, "generated" = vår standardtext. En policy kan bytas men
// inte tas bort härifrån; påminnelsen i Kundzonen ligger kvar tills den finns.
async function POST_handler(request: Request, { params }: { params: { id: string } }) {
  const t = getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Inte inloggad.") }, { status: 401 });

  const { data: site } = await supabase
    .from("sites")
    .select("id, name, owner_id, language")
    .eq("id", params.id)
    .in("owner_id", await actingOwnerIds(supabase, user.id))
    .maybeSingle();
  if (!site) return NextResponse.json({ error: t("Hittade ingen sajt.") }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const mode = body.mode;
  let update: Record<string, unknown>;

  if (mode === "uploaded") {
    const fileUrl = typeof body.fileUrl === "string" ? body.fileUrl : "";
    // Filen ska ligga under den inloggades egen mapp i Storage.
    if (!fileUrl || !fileUrl.includes(`/uploads/${user.id}/`)) {
      return NextResponse.json({ error: t("Ogiltig fil.") }, { status: 400 });
    }
    update = { privacy_policy_mode: "uploaded", privacy_policy_file_url: fileUrl, privacy_policy_text: null };
  } else if (mode === "generated") {
    const orgNumber = typeof body.orgNumber === "string" ? body.orgNumber.trim() : "";
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (!orgNumber || !address || !email) {
      return NextResponse.json({ error: t("Fyll i organisationsnummer, adress och e-post.") }, { status: 400 });
    }
    // Företagsuppgifterna hör till kontots ägare, även när en medlem sparar.
    const { data: prof } = await createAdminClient()
      .from("profiles")
      .select("country, phone, vat_number, legal_form, company_register, company_capital, company_representative")
      .eq("id", site.owner_id)
      .maybeSingle();
    // Kontots företagsuppgifter (telefon, moms, bolagsform …) används bara om
    // organisationsnumret som skrivits in är kontoägarens eget. Annars gäller
    // policyn ett annat företag (t.ex. en kund till en byrå) och får inte
    // innehålla byråns uppgifter.
    const { data: ownProf } = await createAdminClient().from("profiles").select("org_number").eq("id", site.owner_id).maybeSingle();
    const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
    const sameCompany = !!digits(ownProf?.org_number) && digits(ownProf?.org_number) === digits(orgNumber);
    const p = (sameCompany ? (prof ?? {}) : {}) as Record<string, string | null>;
    const text = generatePrivacyPolicyText({
      companyName: site.name,
      orgNumber,
      address,
      email,
      lang: (site as any).language || "sv",
      country: sameCompany ? p.country : null,
      phone: p.phone,
      vatNumber: p.vat_number,
      legalForm: p.legal_form,
      register: p.company_register,
      capital: p.company_capital,
      representative: p.company_representative,
    });
    update = {
      privacy_policy_mode: "generated",
      privacy_policy_file_url: null,
      privacy_policy_text: text,
      privacy_policy_org_number: orgNumber,
      privacy_policy_address: address,
      privacy_policy_email: email,
    };
  } else {
    return NextResponse.json({ error: t("Ogiltigt läge.") }, { status: 400 });
  }

  // Åtkomsten är kontrollerad ovan. Skriv med admin-klienten så att en
  // radnivåregel aldrig kan göra att uppdateringen tyst blir utan effekt, och
  // läs tillbaka raden så att vi vet att texten verkligen sparades.
  const { data: saved, error } = await createAdminClient()
    .from("sites")
    .update(update)
    .eq("id", site.id)
    .select("privacy_policy_mode, privacy_policy_text")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!saved || saved.privacy_policy_mode !== update.privacy_policy_mode) {
    return NextResponse.json({ error: t("Det gick inte att spara policyn. Försök igen.") }, { status: 500 });
  }
  return NextResponse.json({ ok: true, text: saved.privacy_policy_text ?? null });
}

export const POST = withErrorLog("POST /api/sites/[id]/privacy-policy", POST_handler);
