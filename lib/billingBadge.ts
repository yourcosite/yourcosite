// Visar i adminvyerna hur kunden betalar, så att man ser både när betalningen
// är kopplad och när den saknas.
export type BillingFields = {
  billing_setup_complete?: boolean | null;
  billing_status?: string | null;
  billing_exempt?: boolean | null;
  stripe_subscription_id?: string | null;
};

export function billingBadge(p: BillingFields): { label: string; cls: string; title: string; ok: boolean; dot: string; text: string } {
  if (p.billing_exempt) return { label: "KOSTNADSFRITT", dot: "#9CA3AF", text: "Kostnadsfritt", cls: "bg-[#E5E7EB] text-[#374151]", title: "Kontot faktureras inte", ok: true };
  if (p.stripe_subscription_id && p.billing_status === "past_due") return { label: "BETALNING MISSLYCKADES", dot: "#DC2626", text: "Betalning misslyckades", cls: "bg-[#FECACA] text-[#7F1D1D]", title: "Stripe kunde inte dra kortet. Kunden har fått besked.", ok: false };
  if (p.stripe_subscription_id && p.billing_status === "active") return { label: "KORT KOPPLAT", dot: "#16A34A", text: "Kort kopplat", cls: "bg-[#BBF7D0] text-[#14532D]", title: "Betalar månadsvis med kort via Stripe", ok: true };
  if (p.billing_setup_complete) return { label: "FAKTURA", dot: "#2563EB", text: "Faktura", cls: "bg-[#DBEAFE] text-[#1E3A8A]", title: "Ingen kortprenumeration kopplad. Kunden faktureras manuellt.", ok: true };
  return { label: "BETALNING EJ KLAR", dot: "#D97706", text: "Betalning ej klar", cls: "bg-[#FDE68A] text-[#7C4A03]", title: "Kunden har inte slutfört kortbetalningen, eller så har vi inte fått besked från Stripe än", ok: false };
}
