import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withErrorLog } from "@/lib/errorLog";

// Vad flest andra kunder valt i "välj sida för sida", per sidtyp. Räknas av de
// sparade valen (content.onboardingPicks) och cachas en stund. Visar ett val
// som "Populärt" först när minst MIN_VOTES kunder valt för den sidtypen.
const MIN_VOTES = 8;
let cache: { at: number; data: Record<string, string> } | null = null;

async function GET_handler() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ popular: {} });
  if (cache && Date.now() - cache.at < 10 * 60 * 1000) return NextResponse.json({ popular: cache.data });

  const { data } = await createAdminClient()
    .from("sites")
    .select("picks:content->onboardingPicks")
    .not("content->onboardingPicks", "is", null)
    .limit(3000);

  const tally: Record<string, Record<string, number>> = {};
  for (const row of (data ?? []) as any[]) {
    for (const v of Object.values(row?.picks?.pages ?? {}) as any[]) {
      if (!v?.kind || !v?.option) continue;
      tally[v.kind] ??= {};
      tally[v.kind][v.option] = (tally[v.kind][v.option] ?? 0) + 1;
    }
  }
  const popular: Record<string, string> = {};
  for (const [kind, counts] of Object.entries(tally)) {
    const entries = Object.entries(counts);
    const total = entries.reduce((a, [, n]) => a + n, 0);
    const [top] = entries.sort((a, b) => b[1] - a[1]);
    if (top && total >= MIN_VOTES) popular[kind] = top[0];
  }
  cache = { at: Date.now(), data: popular };
  return NextResponse.json({ popular });
}

export const GET = withErrorLog("GET /api/onboarding/popular", GET_handler);
export const dynamic = "force-dynamic";
