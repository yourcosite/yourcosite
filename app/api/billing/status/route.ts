import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCardOnlyProfile } from "@/lib/cardOnly";
import { stripeEnabledFor } from "@/lib/stripe";

// Säger om den inloggade kunden ska se kortbetalning i registreringen, och
// om kort är obligatoriskt (konton skapade efter CARD_ONLY_FROM).
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ enabled: false, required: false });
  const { data: p } = await createAdminClient().from("profiles").select("created_at, billing_setup_complete, stripe_subscription_id").eq("id", user.id).maybeSingle();
  return NextResponse.json({ enabled: stripeEnabledFor(user.email, p?.created_at), required: isCardOnlyProfile(p) });
}
