import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.ts";

const DAY = 24 * 60 * 60 * 1000;
const sha = (s: string) => createHash("sha256").update(s).digest();

/** Compares two strings without leaking how much of them matched. */
export const sameText = (a: string, b: string) => timingSafeEqual(sha(a), sha(b));

/** Signs small values so the server can trust them later without storing anything. */
export function createSigner(config: Config) {
  const secret = sha(["air-aim", config.accessCode, config.anthropicKey, config.fishKey].join("|"));
  const mac = (s: string) => createHmac("sha256", secret).update(s).digest("base64url");

  function sign(kind: string, data: object, ttl: number): string {
    const body = Buffer.from(JSON.stringify({ kind, data, exp: Date.now() + ttl })).toString("base64url");
    return `${body}.${mac(body)}`;
  }
  function verify<T>(kind: string, token: unknown): T | null {
    if (typeof token !== "string") return null;
    const [body, signature, extra] = token.split(".");
    if (!body || !signature || extra !== undefined || !sameText(signature, mac(body))) return null;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString());
    return parsed.kind === kind && parsed.exp > Date.now() ? (parsed.data as T) : null;
  }
  return {
    session: () => sign("session", {}, 30 * DAY),
    isSession: (token: unknown) => verify("session", token) !== null,
    speech: (text: string) => sign("speech", { text }, DAY),
    readSpeech: (token: unknown) => verify<{ text: string }>("speech", token)?.text ?? null,
  };
}

/** One shared daily allowance, so a leaked code cannot drain the API credits. */
export function createDailyLimit(max: number, now = () => new Date()) {
  let day = "";
  let used = 0;
  return () => {
    const today = now().toISOString().slice(0, 10);
    if (today !== day) [day, used] = [today, 0];
    return ++used <= max;
  };
}
