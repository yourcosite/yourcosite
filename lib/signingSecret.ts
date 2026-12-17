// Hemlighet för våra signerade länkar och kakor (avanmälan, "logga in som kund").
// Använder SIGNING_SECRET när den är satt, så att signeringen är skild från
// databasens service role-nyckel och kan roteras för sig. Tills den är satt
// används den gamla nyckeln, så ingenting slutar fungera. Saknas båda i
// produktion är det ett konfigurationsfel och vi nekar hellre än signerar med
// ett gissningsbart värde.
export function signingSecret(): string {
  const s = process.env.SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SIGNING_SECRET saknas");
  return "dev-secret";
}

// Äldre signaturer (innan SIGNING_SECRET sattes) ska fortsätta gälla, till
// exempel avanmälningslänkar i redan utskickade mejl.
export function legacySigningSecret(): string | null {
  return process.env.SIGNING_SECRET && process.env.SUPABASE_SERVICE_ROLE_KEY ? process.env.SUPABASE_SERVICE_ROLE_KEY : null;
}
