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
