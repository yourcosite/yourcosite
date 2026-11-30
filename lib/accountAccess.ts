import type { SupabaseClient } from "@supabase/supabase-js";

// Flera användare per konto (supabase/flera-anvandare.sql). Ett konto ägs av
// en person (sites.owner_id). Fler kan läggas till som medlemmar:
//   admin  – som redaktör, och kan dessutom bjuda in/ta bort personer,
//            publicera, hantera domän och ta bort sajten
//   editor – redigerar sajten, svarar på bokningar, ser statistik
// Fakturering och kontoborttagning är bara ägarens.

export const MAX_ACCOUNT_MEMBERS = 5; // medlemmar + väntande inbjudningar, utöver ägaren

export type AccountRole = "owner" | "admin" | "editor";

export const ROLE_LABEL: Record<AccountRole, string> = {
  owner: "Ägare",
  admin: "Admin",
  editor: "Redaktör",
};

// De konton (ägar-id) som användaren kan arbeta i: sitt eget plus de där hen
// är medlem. Tabellen kanske inte finns än (innan SQL-filen körts), då
// returneras bara användarens eget id så allt fungerar som förut.
export async function actingOwnerIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  try {
    const { data, error } = await supabase.from("account_members").select("owner_id").eq("user_id", userId);
    if (error || !data) return [userId];
    return [userId, ...data.map((r: { owner_id: string }) => r.owner_id)];
  } catch {
    return [userId];
  }
}

// Användarens roll i ett visst konto, eller null om hen inte hör dit.
export async function roleIn(supabase: SupabaseClient, userId: string, ownerId: string): Promise<AccountRole | null> {
  if (userId === ownerId) return "owner";
  try {
    const { data } = await supabase
      .from("account_members")
      .select("role")
      .eq("owner_id", ownerId)
      .eq("user_id", userId)
      .maybeSingle();
    return (data?.role as AccountRole | undefined) ?? null;
  } catch {
    return null;
  }
}

export const canAdmin = (role: AccountRole | null) => role === "owner" || role === "admin";
