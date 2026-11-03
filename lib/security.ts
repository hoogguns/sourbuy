import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";

/** Unguessable secret for links (quote results, transaction tracking). */
export const newSecret = () => randomBytes(32).toString("base64url");
export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I confusion
/** Human-readable reference like SB-7K4Q-M2XD. Not an access credential. */
export function newReference(prefix: string): string {
  const bytes = randomBytes(8);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${prefix}-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** CSRF defence for JSON APIs: browsers always send Origin on cross-site POSTs. */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.method === "GET" || req.method === "HEAD";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

/**
 * Fixed-window rate limit stored in Postgres, so it holds across restarts and
 * multiple instances. The IP is hashed before storage.
 */
export async function rateLimit(bucket: string, req: Request, limit: number, windowSeconds: number): Promise<boolean> {
  const key = `${bucket}:${sha256(clientIp(req)).slice(0, 24)}`;
  const [row] = await db()<{ count: number }[]>`
    insert into app.rate_limits (key, window_start, count)
    values (${key}, to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}), 1)
    on conflict (key, window_start) do update set count = app.rate_limits.count + 1
    returning count`;
  return row.count <= limit;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
