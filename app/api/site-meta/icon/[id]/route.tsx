import { publicContentOf } from "@/lib/publicContent";
import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidSiteContent } from "@/lib/contentModel";
import { absoluteUrl, initialsOf, readableOn } from "@/lib/siteMeta";

// Genererad favicon för en kunds sajt. Har sajten en logga används den (inpassad
// på en rundad kvadrat, med loggans egen bakgrundsfärg om den är satt, annars
// vit). Saknas loggan, eller går den inte att läsa, blir det initialer på
// sajtens accentfärg. Kundens egen uppladdade favicon går alltid först (se
// faviconFor i lib/siteMeta.ts).
export const dynamic = "force-dynamic";

// Hämtar loggan som data-URI (ImageResponse vill ha PNG, JPEG, GIF eller SVG).
async function logoDataUri(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!["image/png", "image/jpeg", "image/gif", "image/svg+xml"].includes(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const admin = createAdminClient();
  const { data } = await admin.from("sites").select("*").eq("id", params.id).maybeSingle();
  const live = data ? publicContentOf(data) : null;
  const content = isValidSiteContent(live) ? live : null;
  const name = data?.name || "?";
  const bg = content?.theme.accentColor && /^#[0-9a-f]{6}$/i.test(content.theme.accentColor) ? content.theme.accentColor : "#17171A";
  const logoUrl = absoluteUrl(content?.logoUrl);
  const logo = logoUrl ? await logoDataUri(logoUrl) : null;
  if (logo) {
    const logoBg = content?.theme.logoBg && /^#[0-9a-f]{6}$/i.test(content.theme.logoBg) ? content.theme.logoBg : "#FFFFFF";
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: logoBg, borderRadius: 28, padding: 12 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        </div>
      ),
      { width: 128, height: 128, headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" } }
    );
  }
  const text = initialsOf(name);
  const fontSize = text.length >= 3 ? 26 : text.length === 2 ? 34 : 42;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: bg, color: readableOn(bg), fontSize, fontWeight: 800, borderRadius: 14 }}>
        {text}
      </div>
    ),
    { width: 64, height: 64, headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" } }
  );
}
