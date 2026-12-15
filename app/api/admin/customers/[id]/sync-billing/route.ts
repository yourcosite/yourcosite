import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/supabase/requireRole";
import { logActivity } from "@/lib/supabase/activityLog";
import { withErrorLog } from "@/lib/errorLog";
import { getStripe } from "@/lib/stripe";
import { syncFromStripe } from "@/lib/stripeBilling";

// Admin: fråga Stripe om kunden har en aktiv prenumeration och markera kontot
// som betalande om så är fallet. Räddar kunder vars webhook inte slog igenom.
export const dynamic = "force-dynamic";

async function POST_handler(_req: Request, { params }: { params: { id: string } }) {
  const check = await requireRole(["admin", "superadmin"]);
  if (check.error) return check.error;
  const stripe = getStripe();
  if (!stripe) return NextResponse.json({ error: "Stripe är inte kopplat (STRIPE_SECRET_KEY saknas)." }, { status: 503 });
  const admin = createAdminClient();
  const result = await syncFromStripe(admin, stripe, params.id);
  const { data: profile } = await admin.from("profiles").select("full_name, email, company_name").eq("id", params.id).maybeSingle();
  await logActivity(admin, {
    actorId: check.user.id,
    actorName: check.actorName,
    action: result.ok ? "synkade betalningen mot Stripe för" : "försökte synka betalningen mot Stripe för",
    targetType: "customer",
    targetId: params.id,
    targetLabel: profile?.company_name || profile?.full_name || profile?.email || params.id,
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 404 });
}

export const POST = withErrorLog("POST /api/admin/customers/[id]/sync-billing", POST_handler);
