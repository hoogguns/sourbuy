import "server-only";
import { batchIdFromLinks, centsToValue, isDefiniteRefusal, mentionsDuplicate, valueToCents, type Recipient } from "./core";

/**
 * PayPal REST with plain fetch (no SDK). PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET switch it on; PAYPAL_ENV picks
 * sandbox (the default) or live. PAYPAL_WEBHOOK_ID is the id PayPal shows for the webhook you add in the developer
 * dashboard. PAYPAL_API_BASE exists only so the end-to-end tests can point it at a fake PayPal.
 */
export class PaymentError extends Error {
  /** true = PayPal clearly refused it (nothing was created). false = we don't know what happened. */
  constructor(message: string, readonly definite: boolean) { super(message); }
}

const env = () => (process.env.PAYPAL_ENV === "live" ? "live" : "sandbox");
const base = () =>
  (process.env.PAYPAL_API_BASE || (env() === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com")).replace(/\/+$/, "");

export const paypalConfigured = () => !!process.env.PAYPAL_CLIENT_ID && !!process.env.PAYPAL_CLIENT_SECRET;
export const paypalMode = () => (paypalConfigured() ? env() : null);
export const paypalWebhookConfigured = () => paypalConfigured() && !!process.env.PAYPAL_WEBHOOK_ID;

let cached: { token: string; until: number; key: string } | null = null;

async function accessToken(): Promise<string> {
  const key = `${base()}|${process.env.PAYPAL_CLIENT_ID}`;
  if (cached && cached.key === key && cached.until > Date.now() + 60_000) return cached.token;
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const r = await fetch(`${base()}/v1/oauth2/token`, {
    method: "POST",
    headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  }).catch((e) => { throw new PaymentError(`Couldn't reach PayPal (${String(e).slice(0, 80)}).`, true); });
  const d = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  // Signing in happens before any payout exists, so a failure here never leaves money in doubt.
  if (!r.ok || !d.access_token) throw new PaymentError(`PayPal sign-in failed (${r.status}). Check PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET and PAYPAL_ENV.`, true);
  cached = { token: d.access_token, until: Date.now() + (d.expires_in ?? 300) * 1000, key };
  return d.access_token;
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 15_000): Promise<{ status: number | null; data: T; error?: string }> {
  if (!paypalConfigured()) throw new PaymentError("PayPal isn't connected yet (no client ID and secret on the server).", true);
  const token = await accessToken();
  try {
    const r = await fetch(`${base()}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    return { status: r.status, data: (await r.json().catch(() => ({}))) as T };
  } catch (e) {
    return { status: null, data: {} as T, error: String(e).slice(0, 120) };
  }
}

type PayPalError = { name?: string; message?: string; details?: { issue?: string; description?: string }[]; links?: { href?: string }[] };
const describe = (d: PayPalError) =>
  [d.name, d.message, ...(d.details ?? []).map((x) => [x.issue, x.description].filter(Boolean).join(": "))].filter(Boolean).join(" · ").slice(0, 300);

export interface SentPayout { batchId: string; batchStatus: string; duplicate: boolean }

/**
 * Send one payout to one seller. senderBatchId comes from the database (app.begin_payout); PayPal pays a
 * sender_batch_id at most once, so calling this again after a timeout can never pay twice.
 */
export async function sendPayout(o: { senderBatchId: string; txnRef: string; cents: number; to: Recipient; note: string }): Promise<SentPayout> {
  const { status, data, error } = await call<{ batch_header?: { payout_batch_id?: string; batch_status?: string } } & PayPalError>(
    "POST", "/v1/payments/payouts", {
      sender_batch_header: {
        sender_batch_id: o.senderBatchId,
        email_subject: `Sour Buy paid you for order ${o.txnRef}`,
        email_message: o.note,
      },
      items: [{
        recipient_type: o.to.recipientType,
        receiver: o.to.receiver,
        recipient_wallet: o.to.wallet,
        amount: { value: centsToValue(o.cents), currency: "USD" },
        note: o.note,
        sender_item_id: o.txnRef,
        purpose: "GOODS",
      }],
    }, 20_000);
  if (status !== null && status < 300 && data.batch_header?.payout_batch_id)
    return { batchId: data.batch_header.payout_batch_id, batchStatus: data.batch_header.batch_status ?? "PENDING", duplicate: false };
  if (status === null) throw new PaymentError(`No answer from PayPal (${error}). It may or may not have the payout — press "Check with PayPal" or try again; it can't pay twice.`, false);
  const why = describe(data);
  const existing = batchIdFromLinks(data.links);
  if (existing && (status === 400 || status === 409 || status === 422) && mentionsDuplicate(why || "duplicate"))
    return { batchId: existing, batchStatus: "PENDING", duplicate: true };
  if (mentionsDuplicate(why)) throw new PaymentError(`PayPal already has this payout (${why}). It'll confirm by itself.`, false);
  throw new PaymentError(`PayPal refused the payout (${status}${why ? `: ${why}` : ""}).`, isDefiniteRefusal(status));
}

export interface PayoutItem {
  batchId: string; itemId: string; status: string; senderItemId: string | null; amountCents: number | null; currency: string | null; error: string | null;
}

function toItem(d: {
  payout_batch_id?: string; payout_item_id?: string; transaction_status?: string;
  payout_item?: { sender_item_id?: string; amount?: { value?: string; currency?: string } };
  errors?: { name?: string; message?: string };
}, batchId?: string): PayoutItem | null {
  const b = d.payout_batch_id ?? batchId;
  if (!b || !d.payout_item_id || !d.transaction_status) return null;
  return {
    batchId: b, itemId: d.payout_item_id, status: d.transaction_status, senderItemId: d.payout_item?.sender_item_id ?? null,
    amountCents: valueToCents(d.payout_item?.amount?.value), currency: d.payout_item?.amount?.currency ?? null,
    error: d.errors ? [d.errors.name, d.errors.message].filter(Boolean).join(": ").slice(0, 300) || null : null,
  };
}

/** One payout item, as PayPal sees it right now. */
export async function getPayoutItem(itemId: string): Promise<PayoutItem | null> {
  if (!/^[A-Za-z0-9]{6,40}$/.test(itemId)) return null;
  const { status, data } = await call<Parameters<typeof toItem>[0]>("GET", `/v1/payments/payouts-item/${itemId}`, undefined, 8_000);
  return status !== null && status < 300 ? toItem(data) : null;
}

/** A batch and its items, as PayPal sees them right now. */
export async function getPayoutBatch(batchId: string): Promise<{ batchStatus: string; senderBatchId: string | null; items: PayoutItem[] } | null> {
  if (!/^[A-Za-z0-9]{6,40}$/.test(batchId)) return null;
  const { status, data } = await call<{
    batch_header?: { batch_status?: string; sender_batch_header?: { sender_batch_id?: string } };
    items?: Parameters<typeof toItem>[0][];
  }>("GET", `/v1/payments/payouts/${batchId}`, undefined, 8_000);
  if (status === null || status >= 300 || !data.batch_header) return null;
  return {
    batchStatus: data.batch_header.batch_status ?? "UNKNOWN",
    senderBatchId: data.batch_header.sender_batch_header?.sender_batch_id ?? null,
    items: (data.items ?? []).map((i) => toItem(i, batchId)).filter((i): i is PayoutItem => !!i),
  };
}

/**
 * PayPal signs its webhooks; its own API tells us whether a delivery is genuine. Without PAYPAL_WEBHOOK_ID
 * nothing is believed. (Even a genuine webhook only tells us *which* payout changed: the status itself is
 * re-read from PayPal before anything moves.)
 */
export async function webhookIsGenuine(headers: Headers, event: unknown): Promise<boolean> {
  const id = process.env.PAYPAL_WEBHOOK_ID;
  if (!id || !paypalConfigured()) return false;
  const h = (k: string) => headers.get(k) ?? "";
  if (!h("paypal-transmission-sig") || !h("paypal-cert-url")) return false;
  const { status, data } = await call<{ verification_status?: string }>("POST", "/v1/notifications/verify-webhook-signature", {
    auth_algo: h("paypal-auth-algo"), cert_url: h("paypal-cert-url"), transmission_id: h("paypal-transmission-id"),
    transmission_sig: h("paypal-transmission-sig"), transmission_time: h("paypal-transmission-time"), webhook_id: id, webhook_event: event,
  }, 8_000);
  return status !== null && status < 300 && data.verification_status === "SUCCESS";
}
