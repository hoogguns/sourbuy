/**
 * Payout rules with no I/O (PayPal Payouts API, paying sellers by PayPal or Venmo).
 * Shared by the server code, unit tests and end-to-end tests.
 */

export type PayoutWallet = "PAYPAL" | "VENMO";
export type RecipientType = "EMAIL" | "PHONE" | "USER_HANDLE";

export interface Recipient { wallet: PayoutWallet; recipientType: RecipientType; receiver: string }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Turn what the customer typed at accept ("@sam-seller", "sam@example.com", "(801) 555-0123") into PayPal's
 * recipient fields. Venmo takes an email, a US mobile number or a Venmo username; PayPal takes an email or phone.
 * Returns null when it can't be paid automatically (e.g. a username for PayPal, or Zelle).
 */
export function toRecipient(method: string | undefined, handle: string | undefined): Recipient | null {
  const h = (handle ?? "").trim();
  if (!h || (method !== "PAYPAL" && method !== "VENMO")) return null;
  const wallet = method as PayoutWallet;
  if (EMAIL.test(h)) return { wallet, recipientType: "EMAIL", receiver: h.toLowerCase() };
  const digits = h.replace(/\D/g, "");
  if (/^[\d\s()+.-]+$/.test(h) && (digits.length === 10 || (digits.length === 11 && digits.startsWith("1"))))
    return { wallet, recipientType: "PHONE", receiver: digits.slice(-10) };
  if (wallet === "VENMO") {
    const user = h.replace(/^@/, "");
    if (/^[A-Za-z0-9_-]{5,30}$/.test(user)) return { wallet, recipientType: "USER_HANDLE", receiver: user };
  }
  return null;
}

/** "$123.00" style value for PayPal's amount.value (whole cents, never floats). */
export const centsToValue = (cents: number) => {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error("Payout amount must be a positive whole number of cents");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
};

/**
 * PayPal treats a sender_batch_id seen in the last 30 days as a duplicate and pays once. We make it from the order
 * and the attempt number, so a double click or a retry after a timeout can never pay twice.
 */
export const senderBatchId = (txnRef: string, attempt: number) => `SB-${txnRef}-${attempt}`.slice(0, 127);

/** PayPal payout-item status → our payouts.status. Only SUCCESS is money that has actually moved. */
export function payoutStatusFrom(transactionStatus: string): "CONFIRMED" | "PROCESSING" | "FAILED" | "CANCELLED" {
  switch (transactionStatus) {
    case "SUCCESS": return "CONFIRMED";
    case "PENDING": case "UNCLAIMED": case "ONHOLD": return "PROCESSING";
    case "RETURNED": case "REFUNDED": case "REVERSED": return "CANCELLED";
    default: return "FAILED"; // FAILED, BLOCKED, DENIED, anything new
  }
}

/** PayPal's "12.34" back to whole cents; null for anything that isn't a plain amount. */
export function valueToCents(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,9}(\.\d{1,2})?$/.test(v)) return null;
  const [d, c = ""] = v.split(".");
  return Number(d) * 100 + Number(c.padEnd(2, "0"));
}

/**
 * Did PayPal clearly refuse the call (nothing was created, so a fresh attempt is safe)? 4xx answers are refusals,
 * except the ones that can mean "try again" (408 timeout, 409 conflict, 429 rate limit). No answer, or a 5xx,
 * means we don't know — the payout stays waiting, and pressing Pay again resends the *same* batch id.
 */
export const isDefiniteRefusal = (httpStatus: number | null) =>
  httpStatus !== null && httpStatus >= 400 && httpStatus < 500 && ![408, 409, 429].includes(httpStatus);

/**
 * When a sender_batch_id was already used, PayPal refuses the call but links to the batch it already has.
 * That batch is ours: we learn its id instead of paying again.
 */
export function batchIdFromLinks(links: unknown): string | null {
  if (!Array.isArray(links)) return null;
  for (const l of links) {
    const m = typeof l?.href === "string" ? l.href.match(/\/v1\/payments\/payouts\/([A-Za-z0-9]+)(?:[?#].*)?$/) : null;
    if (m) return m[1];
  }
  return null;
}

/** Looks like a duplicate sender_batch_id refusal (PayPal words this a few ways). */
export const mentionsDuplicate = (s: string) => /duplicate|already (been )?used|already exists|sender_batch_id/i.test(s);

/** How the admin page and the customer read a payout's state. */
export const PAYOUT_LABEL: Record<string, string> = {
  PENDING: "waiting for PayPal's answer",
  PROCESSING: "sent — waiting for PayPal to confirm",
  CONFIRMED: "paid",
  FAILED: "didn't go through",
  CANCELLED: "came back",
};

/** Masks most of an email/phone/username for lists (the full one is on the order page). */
export function maskReceiver(r: string | null | undefined): string {
  if (!r) return "—";
  const at = r.indexOf("@");
  if (at > 0) return `${r.slice(0, Math.min(2, at))}…${r.slice(at)}`;
  if (/^\d{10}$/.test(r)) return `…${r.slice(-4)}`;
  return `${r.slice(0, 3)}…`;
}
