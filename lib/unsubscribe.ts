import { createHmac, timingSafeEqual } from "crypto";
import { signingSecret, legacySigningSecret } from "@/lib/signingSecret";

// Avanmälan från våra automatiska mejl (välkomst, tips). Länken är signerad
// med servernyckeln, så ingen kan avanmäla någon annan genom att gissa ett id.
const sign = (userId: string, secret: string = signingSecret()) => createHmac("sha256", secret).update(`unsub:${userId}`).digest("hex").slice(0, 32);

export function unsubscribeUrl(userId: string): string {
  return `https://www.yourcosite.com/avanmal?u=${encodeURIComponent(userId)}&t=${sign(userId)}`;
}

export function verifyUnsubscribe(userId: string, token: string): boolean {
  const b = Buffer.from(token || "");
  const secrets = [signingSecret(), legacySigningSecret()].filter((x): x is string => !!x);
  return secrets.some((s) => {
    const a = Buffer.from(sign(userId, s));
    return a.length === b.length && timingSafeEqual(a, b);
  });
}
