/**
 * Helper keys: let Brandon's devices and the AI assistants he trusts skip the bot guard and the quote caps,
 * while everyone else still gets them.
 *
 * A key looks like  sbk_<id>_<expiry>_<signature>
 *   id         8 hex characters; names the key in admin and on the revoke list
 *   expiry     the day number (days since 1970) on which it stops working
 *   signature  HMAC-SHA256 of the id and expiry under HELPER_KEY_SECRET, a server-only secret
 *
 * Because each key carries its own signature, checking one is a little arithmetic with no database
 * lookup, so the middleware can do it on every request for free. Nobody without the secret can make a
 * key that passes. Revoking adds the id to a short list that quote creation checks (that's where the
 * prices are), and the expiry date retires every key on its own.
 *
 * No Next.js imports: the middleware, routes and unit tests all use this file directly.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const HELPER_COOKIE = "sb_helper";
export const HELPER_HEADER = "x-sourbuy-key";
export const MAX_HELPER_DAYS = 365;
const DAY_MS = 86_400_000;

export interface HelperKey { id: string; expiresAt: Date }

/** The secret must be long and random; anything shorter switches the feature off rather than weakening it. */
export const helperSecret = (): string | null => {
  const s = process.env.HELPER_KEY_SECRET ?? "";
  return s.length >= 32 ? s : null;
};

const sign = (secret: string, id: string, expDay: number) =>
  createHmac("sha256", secret).update(`sourbuy-helper:${id}.${expDay}`).digest("base64url").slice(0, 32);

const keyFor = (secret: string, id: string, expDay: number) => `sbk_${id}_${expDay}_${sign(secret, id, expDay)}`;

export function mintHelperKey(secret: string, days: number, now = Date.now()): { key: string; id: string; expiresAt: Date } {
  const span = Math.min(MAX_HELPER_DAYS, Math.max(1, Math.round(days)));
  const id = randomBytes(4).toString("hex");
  const expDay = Math.floor(now / DAY_MS) + span;
  return { key: keyFor(secret, id, expDay), id, expiresAt: new Date(expDay * DAY_MS) };
}

/** Admin can show a key again: it's fully determined by the id, the expiry and the secret. */
export function rebuildHelperKey(secret: string, id: string, expiresAt: Date | string): string {
  return keyFor(secret, id, Math.round(new Date(expiresAt).getTime() / DAY_MS));
}

export function checkHelperKey(raw: string | null | undefined, secret: string | null, now = Date.now()): HelperKey | null {
  if (!raw || !secret) return null;
  const m = /^sbk_([0-9a-f]{8})_(\d{5,6})_([A-Za-z0-9_-]{32})$/.exec(raw.trim());
  if (!m) return null;
  const [, id, day, sig] = m;
  const expDay = Number(day);
  if (expDay * DAY_MS <= now) return null;
  const want = Buffer.from(sign(secret, id, expDay));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null; // constant time: no guessing by timing
  return { id, expiresAt: new Date(expDay * DAY_MS) };
}

/** The key a request carries: the header (scripts, AI tools) wins over the cookie (browsers). */
export function helperKeyFrom(headers: { get(name: string): string | null }): string | null {
  const h = headers.get(HELPER_HEADER);
  if (h) return h;
  const m = new RegExp(`(?:^|;\\s*)${HELPER_COOKIE}=([^;]+)`).exec(headers.get("cookie") ?? "");
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/** What admin keeps about each key (never the key itself; it can be rebuilt from these). */
export interface HelperKeyRecord {
  id: string;
  label: string;
  kind: "device" | "assistant";
  createdAt: string;
  expiresAt: string;
  revokedAt?: string | null;
}

export const isRevoked = (records: HelperKeyRecord[] | null | undefined, id: string) =>
  !!records?.some((r) => r.id === id && r.revokedAt);
