import "server-only";
import { createHmac } from "node:crypto";

/** 15-digit IMEI with a valid Luhn check digit. */
export function isValidImei(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let n = Number(d[i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

/**
 * IMEIs are only ~10^14 possibilities, so a plain hash could be brute-forced back. A keyed HMAC can't be
 * reversed without the server secret, yet still lets us spot the same phone twice.
 */
export function imeiHash(raw: string): { hash: string; last4: string } {
  const secret = process.env.IMEI_HASH_SECRET;
  if (!secret || secret.length < 16) throw new Error("IMEI_HASH_SECRET is not configured");
  const d = raw.replace(/\D/g, "");
  return { hash: createHmac("sha256", secret).update(d).digest("hex"), last4: d.slice(-4) };
}
