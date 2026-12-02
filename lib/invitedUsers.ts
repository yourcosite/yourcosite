import { createAdminClient } from "@/lib/supabase/admin";

// Inbjudna användare (medlemmar på någon annans konto, eller med en väntande
// inbjudan) är inte kunder i sig: de visas under sin kund så länge de inte har
// en egen sajt. Används av Admin (översikt, kunder, statistik) så att de inte
// räknas eller listas som egna kunder. Tabellerna kommer från
// supabase/flera-anvandare.sql; saknas de blir mängderna tomma.
export async function invitedSets(): Promise<{ memberIds: Set<string>; invitedEmails: Set<string> }> {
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
  return { memberIds, invitedEmails };
}

export function isInvitedUser(
  c: { id: string; email?: string | null; sites?: unknown[] | null },
  sets: { memberIds: Set<string>; invitedEmails: Set<string> }
): boolean {
  return (c.sites ?? []).length === 0 && (sets.memberIds.has(c.id) || (!!c.email && sets.invitedEmails.has(String(c.email).toLowerCase())));
}
