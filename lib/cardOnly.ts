// Konton skapade från och med det här datumet kan bara betala med kort, aldrig
// faktura. Äldre konton behåller sin faktura. Kan flyttas med CARD_ONLY_FROM.
// Egen fil utan Stripe-import så att middleware (edge) kan använda den.
export const CARD_ONLY_FROM = process.env.CARD_ONLY_FROM || "2026-12-09T15:50:00Z";

export function isCardOnly(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return !Number.isNaN(t) && t >= Date.parse(CARD_ONLY_FROM);
}

// Kunden har en prenumeration som gäller (eller är försenad men inte avslutad).
export function hasActiveCardBilling(p: { billing_status?: string | null; stripe_subscription_id?: string | null } | null | undefined): boolean {
  return !!p?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(p.billing_status || "");
}

// Konton som personalen lagt upp själva (billing_setup_complete utan
// prenumeration) räknas inte som kort-only: de får skapa sajter och hanteras
// som förut (faktura eller kostnadsfritt).
export function isCardOnlyProfile(p: { created_at?: string | null; billing_setup_complete?: boolean | null; stripe_subscription_id?: string | null } | null | undefined): boolean {
  if (!p || !isCardOnly(p.created_at)) return false;
  return !(p.billing_setup_complete && !p.stripe_subscription_id);
}
