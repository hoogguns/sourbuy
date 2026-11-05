/** Pure checks on price-source links (kept apart from fetch.ts so they can be unit-tested). */
import net from "node:net";

export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return false;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped) return isPublicAddress(mapped[1]);
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s)) return false;
    if (s.startsWith("64:ff9b:") || s.startsWith("2001:db8:")) return false;
    return true;
  }
  return false;
}

/** Validate a pasted link before it's saved. Returns an error message, or null when it's fine. */
export function checkFeedUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return "That doesn't look like a web address.";
  }
  if (u.protocol !== "https:") return "Use an https:// link.";
  if (u.port && u.port !== "443") return "Use a normal https link (no custom port).";
  if (u.username || u.password) return "Put any login token in the link's path or query, not before the @.";
  if (net.isIP(u.hostname.replace(/^\[|\]$/g, "")) || /^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) return "Use the site's public name, not an IP address or local host.";
  return null;
}

/** Show enough of a saved link to recognise it, never the secret part. */
export function maskUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const path = u.pathname.length > 1 ? `/${u.pathname.split("/").filter(Boolean)[0]?.slice(0, 12) ?? ""}…` : "";
    return `${u.host}${path}${u.search ? " (+ query)" : ""}`;
  } catch {
    return "invalid link";
  }
}
