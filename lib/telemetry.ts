/** Pure helpers for privacy-respecting telemetry (unit-tested, no server deps). */

/** Paths are stored, never query strings. Secret link segments (quote/track/order tokens) become [token]. */
export function redactPath(raw: string): string | null {
  let p: string;
  try {
    p = new URL(raw, "https://x.invalid").pathname;
  } catch {
    return null;
  }
  if (p.startsWith("/admin") || p.startsWith("/account") || p.startsWith("/auth") || p.startsWith("/api")) return null;
  p = p
    .split("/")
    .map((seg) => (seg.length >= 20 && /^[A-Za-z0-9_-]+$/.test(seg) ? "[token]" : seg))
    .join("/");
  return p.slice(0, 200) || "/";
}

export function deviceType(ua: string): "mobile" | "tablet" | "desktop" | "other" {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|Android/i.test(ua)) return "mobile";
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return "desktop";
  return "other";
}

export function browserFamily(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser/.test(ua)) return "Samsung Internet";
  if (/CriOS|Chrome\//.test(ua)) return "Chrome";
  if (/FxiOS|Firefox\//.test(ua)) return "Firefox";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}

export function referrerHost(ref: string | undefined | null, ownHost: string): string | null {
  if (!ref) return null;
  try {
    const h = new URL(ref).hostname;
    return h && h !== ownHost ? h.slice(0, 100) : null;
  } catch {
    return null;
  }
}

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
export function utmFrom(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const u = new URL(url, "https://x.invalid");
    for (const k of UTM_KEYS) {
      const v = u.searchParams.get(k);
      if (v) out[k] = v.slice(0, 80);
    }
  } catch {
    /* ignore */
  }
  return out;
}

export type Consent = { analytics: boolean; messaging: boolean };

/** Privacy-choices cookie format: "a1m0" = usage stats on, messages off. Set only when the visitor makes a choice. */
export function parseConsent(v: string | undefined | null): Consent | null {
  const m = /^a([01])m([01])$/.exec(v ?? "");
  return m ? { analytics: m[1] === "1", messaging: m[2] === "1" } : null;
}

/**
 * Everyone is included until they say otherwise (Privacy choices, in the footer). The privacy policy
 * describes this; stats stay with Sour Buy and are never sold.
 */
export const DEFAULT_CONSENT: Consent = { analytics: true, messaging: true };

/** What applies to this visitor: their own choice if they made one, otherwise the default. */
export function effectiveConsent(cookie: string | undefined | null): Consent {
  return parseConsent(cookie) ?? DEFAULT_CONSENT;
}

/** Recorded with every choice a visitor makes, so we know which policy text they saw. */
export const POLICY_VERSION = "2026-11-19";

export const LIVE_SECONDS = 60;
export const NEW_VISIT_MINUTES = 30;
