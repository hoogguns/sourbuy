import "server-only";
import { after } from "next/server";
import { db } from "../db";
import { sendEmail } from "../email";
import { statusChanged } from "../email-templates";
import { usd } from "../paths";
import { toRecipient } from "./core";
import { PaymentError, getPayoutBatch, getPayoutItem, paypalConfigured, sendPayout, type PayoutItem } from "./paypal";

/**
 * Paying sellers. The money rules are in the database (migration 0010: app.begin_payout, app.apply_payout_item,
 * the paid_needs_payout trigger); this file is the glue between them and PayPal.
 *
 *   Pay ──▶ begin_payout (PENDING, sender_batch_id SB-<order>-<attempt>) ──▶ PayPal ──▶ payout_sent (PROCESSING)
 *   PayPal's answer (verified webhook, or "Check with PayPal") ──▶ apply_payout_item ──▶ CONFIRMED + order PAID
 */
export class PayoutError extends Error {}

const dbMessage = (e: unknown) => {
  const m = (e as Error)?.message ?? "";
  return m.startsWith("PAYOUT: ") ? m.slice(8) : null;
};
const WALLET = { PAYPAL: "PayPal", VENMO: "Venmo" } as const;
type Applied = { result: "PAID" | "FAILED" | "UPDATED" | "UNCHANGED" | "UNKNOWN"; txnRef?: string; email?: string | null; amountCents?: number; wallet?: "PAYPAL" | "VENMO"; how?: string; problem?: string };

function emailPaid(a: Applied, how: string) {
  const { email, txnRef } = a;
  if (a.result !== "PAID" || !email || !txnRef) return;
  const amountCents = a.amountCents ?? 0;
  // After the response: a slow email provider never holds up PayPal's webhook or the admin's click.
  after(() => sendEmail(email, statusChanged({ txnRef, statusLabel: "Paid", note: `${usd(amountCents)} ${how}. Thanks for selling with Sour Buy!`, amountCents }),
    { template: "status_paid", ref: txnRef }).then(() => undefined));
}

/** What PayPal says about one payout item → the database (which decides whether that means PAID). */
export async function applyPayoutItem(item: PayoutItem): Promise<Applied> {
  const [{ r }] = await db()<{ r: Applied }[]>`
    select app.apply_payout_item(${item.batchId}, ${item.itemId}, ${item.status}, ${item.senderItemId}, ${item.amountCents}, ${item.currency}, ${item.error}) r`;
  emailPaid(r, `went to your ${WALLET[r.wallet ?? "PAYPAL"]}`);
  return r;
}

/** Re-read a batch from PayPal and apply what it says. */
export async function syncBatch(batchId: string, senderBatchId?: string | null): Promise<Applied["result"] | "DENIED" | null> {
  const b = await getPayoutBatch(batchId);
  if (!b) return null;
  if (b.items.length === 0) {
    if (b.batchStatus === "DENIED") {
      await db()`select app.payout_batch_denied(${batchId}, ${b.senderBatchId ?? senderBatchId ?? ""}, ${"PayPal denied the batch"})`;
      return "DENIED";
    }
    return "UNCHANGED";
  }
  let last: Applied["result"] = "UNCHANGED";
  for (const it of b.items) last = (await applyPayoutItem(it)).result;
  return last;
}

/** The admin's "Pay" button. Also safely resends a payout whose last call never got an answer. */
export async function payBuyback(txnRef: string, actor: string): Promise<string> {
  if (!paypalConfigured()) throw new PayoutError("PayPal isn't connected yet — see Admin → Payouts.");
  const [t] = await db()<{ payout_preference: { method?: string; handle?: string } | null }[]>`
    select payout_preference from app.transactions where txn_ref = ${txnRef}`;
  if (!t) throw new PayoutError("Unknown order.");
  const to = toRecipient(t.payout_preference?.method, t.payout_preference?.handle);
  if (!to)
    throw new PayoutError(t.payout_preference?.method === "ZELLE"
      ? "They asked for Zelle, which PayPal can't send. Pay them from your bank, then record it below."
      : "We can't pay that account automatically (PayPal needs an email or phone; Venmo also takes a @username). Ask the customer, or pay by hand and record it below.");

  let begun: { payout_id: string; sender_batch_id: string; amount_cents: number; attempt: number; resend: boolean };
  try {
    [begun] = await db()<(typeof begun)[]>`select * from app.begin_payout(${txnRef}, ${to.wallet}, ${to.recipientType}, ${to.receiver}, ${actor})`;
  } catch (e) {
    const m = dbMessage(e);
    if (m) throw new PayoutError(m);
    throw e;
  }

  try {
    const sent = await sendPayout({
      senderBatchId: begun.sender_batch_id, txnRef, cents: begun.amount_cents, to,
      note: `Thanks for selling your phone to Sour Buy (order ${txnRef}).`,
    });
    await db()`select app.payout_sent(${begun.payout_id}, ${begun.sender_batch_id}, ${sent.batchId}, ${sent.batchStatus})`;
    // Payouts to existing accounts often settle within seconds: look once, so the page can already say "paid".
    const now = await syncBatch(sent.batchId, begun.sender_batch_id).catch(() => null);
    const what = `${usd(begun.amount_cents)} to ${WALLET[to.wallet]} ${to.receiver}`;
    if (now === "PAID") return `Paid: ${what}. PayPal confirmed it and the customer's tracking page says paid.`;
    if (now === "FAILED" || now === "DENIED") return `PayPal took the payout of ${what}, then said it didn't go through. See the payout box for why.`;
    return `${sent.duplicate ? "PayPal already had this payout" : "Sent"}: ${what}. It marks itself paid when PayPal confirms (usually within minutes); "Check with PayPal" looks now.`;
  } catch (e) {
    if (!(e instanceof PaymentError)) throw e;
    await db()`select app.payout_call_failed(${begun.payout_id}, ${begun.sender_batch_id}, ${e.definite}, ${e.message})`;
    throw new PayoutError(e.definite ? `${e.message} Nothing was sent. Fix it and press Pay again.` : e.message);
  }
}

/** The admin's "Check with PayPal" button. */
export async function checkPayout(txnRef: string): Promise<string> {
  const [p] = await db()<{ status: string; batch_id: string | null; idempotency_key: string; provider: string }[]>`
    select p.status, p.batch_id, p.idempotency_key, p.provider from app.payouts p join app.transactions t on t.id = p.transaction_id where t.txn_ref = ${txnRef}`;
  if (!p) throw new PayoutError("No payout has been started for this order.");
  if (p.provider !== "PAYPAL") throw new PayoutError("This one was recorded by hand, so there's nothing to check at PayPal.");
  if (!p.batch_id)
    throw new PayoutError(p.status === "PENDING"
      ? "PayPal never answered our last call, so we don't have its batch id. Press Pay again: it resends the same payout, which PayPal never pays twice."
      : "PayPal refused this payout before creating it. Press Pay to try again.");
  if (!paypalConfigured()) throw new PayoutError("PayPal isn't connected on the server anymore.");
  const r = await syncBatch(p.batch_id, p.idempotency_key);
  if (r === null) throw new PayoutError("Couldn't reach PayPal just now. Try again in a minute.");
  return r === "PAID" ? "PayPal confirmed it: marked paid, and the customer was told."
    : r === "FAILED" || r === "DENIED" ? "PayPal says it didn't go through. See the payout box for why."
    : r === "UPDATED" ? "Updated from PayPal. Still waiting for it to complete." : "No change at PayPal yet.";
}

/** Cash at a drop-off, Zelle from your bank, Venmo from your own Venmo app, …: you are the confirmation. */
const MANUAL_HOW: Record<string, { customer: string; admin: string }> = {
  CASH: { customer: "in cash", admin: "in cash" },
  ZELLE: { customer: "by Zelle", admin: "by Zelle" },
  VENMO: { customer: "went to your Venmo", admin: "by Venmo (from your Venmo app)" },
  OTHER: { customer: "sent", admin: "by hand" },
};
export async function recordManualPayout(txnRef: string, how: string, reference: string, actor: string): Promise<string> {
  let r: Applied;
  try {
    [{ r }] = await db()<{ r: Applied }[]>`select app.record_manual_payout(${txnRef}, ${how}, ${reference}, ${actor}) r`;
  } catch (e) {
    const m = dbMessage(e);
    if (m) throw new PayoutError(m);
    throw e;
  }
  const words = MANUAL_HOW[how] ?? MANUAL_HOW.OTHER;
  emailPaid(r, words.customer);
  return `Recorded: ${usd(r.amountCents ?? 0)} paid ${words.admin}. The order is marked paid.`;
}

/**
 * A webhook delivery PayPal has already vouched for. Its body only tells us *which* payout changed; what it
 * changed to is read back from PayPal's API. Returns false when PayPal couldn't be reached (so it retries).
 */
export async function handlePayPalEvent(event: { event_type?: unknown; resource?: Record<string, unknown> }): Promise<{ ok: boolean; result?: string; ignored?: string }> {
  const type = typeof event.event_type === "string" ? event.event_type : "";
  const res = event.resource ?? {};
  if (type.startsWith("PAYMENT.PAYOUTS-ITEM.")) {
    const itemId = typeof res.payout_item_id === "string" ? res.payout_item_id : null;
    if (!itemId) return { ok: true, ignored: "no item id" };
    const item = await getPayoutItem(itemId);
    if (!item) return { ok: false };
    return { ok: true, result: (await applyPayoutItem(item)).result };
  }
  if (type.startsWith("PAYMENT.PAYOUTSBATCH.")) {
    const h = res.batch_header as { payout_batch_id?: unknown; sender_batch_header?: { sender_batch_id?: unknown } } | undefined;
    const batchId = typeof h?.payout_batch_id === "string" ? h.payout_batch_id : null;
    if (!batchId) return { ok: true, ignored: "no batch id" };
    const sender = typeof h?.sender_batch_header?.sender_batch_id === "string" ? h.sender_batch_header.sender_batch_id : null;
    const r = await syncBatch(batchId, sender);
    return r === null ? { ok: false } : { ok: true, result: r };
  }
  return { ok: true, ignored: `event ${type.slice(0, 60) || "?"}` };
}
