import { NextResponse } from "next/server";
import { clientIp, rateLimited } from "@/lib/rateLimit";

// Tar emot Content-Security-Policy-rapporter (se next.config.mjs). Policyn körs
// än så länge bara i rapportläge: inget blockeras, men varje överträdelse
// loggas i Vercels funktionsloggar så vi ser vad en strikt policy skulle
// stoppa innan den slås på på riktigt.
export async function POST(request: Request) {
  if (await rateLimited(`csp:${clientIp(request)}`, 30, 600)) return new NextResponse(null, { status: 204 });
  try {
    const raw = await request.text();
    if (raw.length > 8000) return new NextResponse(null, { status: 204 });
    const body = JSON.parse(raw);
    const r = body?.["csp-report"] ?? (Array.isArray(body) ? body[0]?.body : body) ?? {};
    const pick = (k: string, k2?: string) => String(r[k] ?? (k2 ? r[k2] : "") ?? "").slice(0, 300);
    console.warn("[csp-report]", JSON.stringify({
      directive: pick("violated-directive", "effectiveDirective"),
      blocked: pick("blocked-uri", "blockedURL"),
      page: pick("document-uri", "documentURL"),
    }));
  } catch {
    // Felaktig rapport, strunta i den.
  }
  return new NextResponse(null, { status: 204 });
}
