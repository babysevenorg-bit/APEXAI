import crypto from "node:crypto";

const SECRET = process.env.APP_KEY_SECRET ?? "dev-only-insecure-secret";

export interface BotTokenPayload {
  sid: string;
  exp: number;
  scope: "bot-dev";
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

export function issueBotToken(sessionId: string, ttlMs = 24 * 60 * 60 * 1000): string {
  const payload: BotTokenPayload = {
    sid: sessionId,
    exp: Date.now() + ttlMs,
    scope: "bot-dev",
  };
  const payloadEncoded = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac("sha256", SECRET)
    .update(payloadEncoded)
    .digest("base64url");
  return `${payloadEncoded}.${signature}`;
}

export function verifyBotToken(token: string): BotTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadEncoded, signature] = parts;
  const expected = crypto
    .createHmac("sha256", SECRET)
    .update(payloadEncoded)
    .digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return null;
  }
  let payload: BotTokenPayload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadEncoded)) as BotTokenPayload;
  } catch {
    return null;
  }
  if (payload.scope !== "bot-dev") return null;
  if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
  if (typeof payload.sid !== "string" || !payload.sid) return null;
  return payload;
}
