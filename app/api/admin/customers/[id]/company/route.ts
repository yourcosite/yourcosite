import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/supabase/requireRole";
import { logActivity } from "@/lib/supabase/activityLog";
import { withErrorLog } from "@/lib/errorLog";

// Admin: ändra bara företagsuppgifterna org.nr, momsnummer och kontaktperson.
// Andra fält på kunden lämnas orörda (till skillnad från huvud-PATCH:en).
async function POST_handler(request: Request, { params }: { params: { id: string } }) {
  const check = await requireRole(["admin", "superadmin"]);
  if (check.error) return check.error;
  const body = await request.json().catch(() => ({}));
  const update: Record<string, string> = {};
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
  const org = clean(body.orgNumber, 40);
  const vat = clean(body.vatNumber, 40);
  const rep = clean(body.companyRepresentative, 120);
  if (org !== undefined) update.org_number = org;
  if (vat !== undefined) update.vat_number = vat.toUpperCase().replace(/\s+/g, "");
  if (rep !== undefined) update.company_representative = rep;
  if (!Object.keys(update).length) return NextResponse.json({ error: "Inget att spara." }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("profiles").update(update).eq("id", params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const { data: p } = await admin.from("profiles").select("full_name, email, company_name").eq("id", params.id).maybeSingle();
  await logActivity(admin, {
    actorId: check.user.id,
    actorName: check.actorName,
    action: "ändrade företagsuppgifter (org.nr, momsnummer, kontaktperson) för",
    targetType: "customer",
    targetId: params.id,
    targetLabel: p?.company_name || p?.full_name || p?.email || params.id,
  });
  return NextResponse.json({ ok: true, ...update });
}

export const POST = withErrorLog("POST /api/admin/customers/[id]/company", POST_handler);
