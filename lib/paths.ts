/** Only same-site relative paths are allowed as a post-login destination (no open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\r\n]/.test(next)) return "/account";
  return next;
}

/** The hidden store's public prefix, e.g. "/vault-8k2m...". Empty when the store is switched off. */
export function storeBase(): string {
  const s = (process.env.RETAIL_PATH ?? "").replace(/^\/+|\/+$/g, "");
  return s.length >= 12 ? `/${s}` : "";
}

export const gbLabel = (gb: number) => (gb >= 1024 ? `${gb / 1024}TB` : `${gb}GB`);
export const usd = (cents: number | null | undefined) =>
  cents === null || cents === undefined ? "—" : `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/**
 * The address customers actually see. Behind Render's proxy the request URL is the internal
 * http://localhost:10000, so redirects must never be built from it. Prefer the configured site URL,
 * then the proxy's forwarded host, and only fall back to the raw request origin in local dev.
 */
export function publicOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured && /^https?:\/\//.test(configured)) return configured.replace(/\/+$/, "");
  const host = req.headers.get("x-forwarded-host");
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) return `${req.headers.get("x-forwarded-proto") === "http" ? "http" : "https"}://${host}`;
  return new URL(req.url).origin;
}
