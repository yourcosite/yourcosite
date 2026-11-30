// Läser ?next= från adressen, men bara interna sökvägar (börjar med en enda
// snedstreck) så att ingen kan skicka en användare vidare till en annan sajt.
export function safeNext(search: string): string | null {
  const n = new URLSearchParams(search).get("next");
  if (!n || !n.startsWith("/") || n.startsWith("//") || n.includes("\\")) return null;
  return n;
}
