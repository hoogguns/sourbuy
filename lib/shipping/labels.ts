import "server-only";
import { after } from "next/server";
import { db, transaction } from "../db";
import { audit } from "../auth";
import { getSetting } from "../data";
import { sendEmail } from "../email";
import { statusChanged } from "../email-templates";
import { buybackLabel } from "../admin/statuses";
import {
  DEFAULT_PARCEL, LIVE_LABEL_STATUSES, TRACKING_NOTE, isCompleteAddress, labelStatusAdvances, nextBuybackStatus, withLabelEmail,
  type Parcel, type ShipAddress, type TrackingStatus,
} from "./core";
import { ShippingError, buyReturnLabel, requestRefund, shippoConfigured, shippoMode, trackingStatus } from "./shippo";

export { ShippingError, shippoConfigured };

export interface LabelRow {
  id: string; transaction_id: string; provider_ref: string; tracking_number: string; label_url: string; status: string; service: string | null;
  rate_cents: number | null; is_return: boolean; test_mode: boolean; created_at: Date; last_event_at: Date | null;
}

export async function shippingSetup() {
  const [receiving, parcel, auto, adminEmail] = await Promise.all([
    getSetting<Partial<ShipAddress> | null>("receiving_address", null),
    getSetting<Parcel>("shipping_parcel", DEFAULT_PARCEL),
    getSetting<boolean>("auto_labels", true),
    getSetting<string>("admin_email", ""),
  ]);
  const complete = isCompleteAddress(receiving) ? receiving : null;
  const ready = complete ? withLabelEmail(complete, adminEmail) : null;
  return { receiving: ready, needsEmail: !!complete && !ready, parcel: { ...DEFAULT_PARCEL, ...parcel }, autoLabels: auto !== false };
}

/** Labels are made automatically only when everything they need is in place. */
export async function canAutoLabel() {
  if (!shippoConfigured()) return false;
  const s = await shippingSetup();
  return s.autoLabels && !!s.receiving;
}

const OPEN_FOR_LABEL = ["QUOTE_ACCEPTED", "AWAITING_SHIPMENT", "ACTION_REQUIRED"];

/**
 * Buy the prepaid USPS label for a mail-in buyback, record it, and move the order to "Awaiting shipment".
 * The order row stays locked while Shippo answers (a few seconds), so a double click can't buy two labels.
 */
export async function createBuybackLabel(transactionId: string, actor: string): Promise<{ label: LabelRow; txnRef: string; email: string | null }> {
  const setup = await shippingSetup();
  if (!shippoConfigured()) throw new ShippingError("Shipping isn't connected yet (no Shippo API token on the server).");
  if (!setup.receiving) throw new ShippingError(setup.needsEmail
    ? "Add an email for the label on Admin → Shipping first. Shippo won't make a label without one."
    : "Add the address phones get mailed to on Admin → Shipping first.");
  return transaction(async (tx) => {
    const [t] = await tx<{ id: string; txn_ref: string; method: string; status: string; ship_from: Partial<ShipAddress> | null; name: string | null; email: string | null; phone: string | null }[]>`
      select t.id, t.txn_ref, t.method, t.status, t.ship_from, c.name, c.email, c.phone
      from app.transactions t join app.customers c on c.id = t.customer_id where t.id = ${transactionId} for update of t`;
    if (!t) throw new ShippingError("Unknown order.");
    if (t.method !== "MAIL_IN") throw new ShippingError("Only mail-in orders get a shipping label.");
    if (!OPEN_FOR_LABEL.includes(t.status)) throw new ShippingError(`This order is "${buybackLabel(t.status)}", so it doesn't need a label now.`);
    const [existing] = await tx`select 1 from app.shipping_labels where transaction_id = ${t.id} and status = any(${LIVE_LABEL_STATUSES})`;
    if (existing) throw new ShippingError("This order already has a label. Cancel it first if you need a new one.");
    const from = { ...(t.ship_from ?? {}), name: t.ship_from?.name || t.name || "", email: t.email ?? undefined, phone: t.phone ?? undefined };
    if (!isCompleteAddress(from)) throw new ShippingError("We don't have the customer's full address yet. Add it below, then try again.");

    const bought = await buyReturnLabel({ us: setup.receiving!, customer: from, parcel: setup.parcel, ref: t.txn_ref });
    const [label] = await tx<LabelRow[]>`
      insert into app.shipping_labels (transaction_id, provider_ref, test_mode, is_return, service, rate_cents, tracking_number, label_url, created_by)
      values (${t.id}, ${bought.providerRef}, ${shippoMode() !== "live"}, true, ${bought.service}, ${bought.rateCents}, ${bought.trackingNumber}, ${bought.labelUrl}, ${actor})
      returning *`;
    if (t.status === "QUOTE_ACCEPTED") {
      await tx`update app.transactions set status = 'AWAITING_SHIPMENT' where id = ${t.id}`;
      await tx`insert into app.transaction_events (transaction_id, status, note, actor) values (${t.id}, 'AWAITING_SHIPMENT',
        ${`Your prepaid USPS label is ready. Print it from this page, pack the phone, and drop it at any post office or hand it to your mail carrier. Tracking number ${bought.trackingNumber}.`}, ${actor})`;
    }
    await audit(tx, actor, "LABEL_CREATED", "shipping_labels", label.id, null,
      { txnRef: t.txn_ref, tracking: bought.trackingNumber, service: bought.service, rateCents: bought.rateCents, payOnUse: true, mode: shippoMode() });
    return { label, txnRef: t.txn_ref, email: t.email };
  });
}

/**
 * Take a label out of use. A pay-on-use label that was never scanned costs nothing, so it's simply cancelled;
 * an ordinary label gets a refund request. Never once USPS has the package.
 */
export async function cancelLabel(labelId: string, actor: string): Promise<string> {
  const [l] = await db()<LabelRow[]>`select * from app.shipping_labels where id = ${labelId}`;
  if (!l) throw new ShippingError("Unknown label.");
  if (!["CREATED", "PRE_TRANSIT"].includes(l.status)) throw new ShippingError("USPS has already scanned this label, so it can't be cancelled.");
  let status = "CANCELLED";
  if (!l.is_return) {
    const r = await requestRefund(l.provider_ref);
    status = r === "SUCCESS" ? "REFUNDED" : "REFUND_REQUESTED";
  }
  await transaction(async (tx) => {
    await tx`update app.shipping_labels set status = ${status}, cancelled_at = now() where id = ${labelId} and status in ('CREATED', 'PRE_TRANSIT')`;
    await audit(tx, actor, "LABEL_" + status, "shipping_labels", labelId, { status: l.status }, { status });
  });
  return status === "CANCELLED" ? "Label cancelled. It was pay-on-use and never scanned, so it cost nothing." : "Refund requested. Shippo credits it within about 14 business days.";
}

/**
 * Called for a tracking webhook. We look the status up with Shippo ourselves (webhooks aren't signed), move the
 * label forward, and move the buyback forward: in transit, then device received (which stocks the phone).
 */
export async function applyTracking(trackingNumber: string): Promise<{ changed: boolean; buyback?: string | null; ignored?: string }> {
  const [l] = await db()<{ id: string }[]>`
    select id from app.shipping_labels where tracking_number = ${trackingNumber} and status not in ('CANCELLED', 'REFUND_REQUESTED', 'REFUNDED')
    order by created_at desc limit 1`;
  if (!l) return { changed: false, ignored: "not one of our labels" };
  const s: TrackingStatus = await trackingStatus(trackingNumber);
  if (s === "UNKNOWN") return { changed: false, ignored: "no tracking yet" };

  const result = await transaction(async (tx) => {
    const [row] = await tx<{ id: string; status: string; transaction_id: string; txn_ref: string; txn_status: string; email: string | null; agreed: number; final: number | null }[]>`
      select l.id, l.status, l.transaction_id, t.txn_ref, t.status txn_status, c.email, t.agreed_offer_cents agreed, t.final_offer_cents final
      from app.shipping_labels l join app.transactions t on t.id = l.transaction_id join app.customers c on c.id = t.customer_id
      where l.id = ${l.id} for update of l, t`;
    if (!row || !labelStatusAdvances(row.status, s)) return null;
    await tx`update app.shipping_labels set status = ${s}, last_event_at = now() where id = ${row.id}`;
    await audit(tx, "system:usps", "LABEL_" + s, "shipping_labels", row.id, { status: row.status }, { status: s });
    const next = nextBuybackStatus(row.txn_status, s);
    if (next) {
      await tx`update app.transactions set status = ${next} where id = ${row.transaction_id}`;
      await tx`insert into app.transaction_events (transaction_id, status, note, actor) values (${row.transaction_id}, ${next}, ${TRACKING_NOTE[next]}, 'system:usps')`;
      await audit(tx, "system:usps", "BUYBACK_STATUS", "transactions", row.transaction_id, { status: row.txn_status }, { status: next });
    }
    if (next === "DEVICE_RECEIVED" || s === "RETURNED" || s === "FAILURE") {
      await tx`insert into app.admin_notifications (type, ref_id, title, preview, urgent) values (
        ${next === "DEVICE_RECEIVED" ? "PHONE_ARRIVED" : "LABEL_PROBLEM"}, ${row.transaction_id},
        ${next === "DEVICE_RECEIVED" ? `Phone arrived: ${row.txn_ref}` : `USPS problem: ${row.txn_ref}`},
        ${next === "DEVICE_RECEIVED" ? "USPS delivered it. Inspect it and set the final price." : `USPS reports "${s.toLowerCase()}" for tracking ${trackingNumber}.`},
        ${s !== "DELIVERED"})`;
    }
    return { next, email: row.email, txnRef: row.txn_ref, amount: row.final ?? row.agreed };
  });
  if (!result) return { changed: false, ignored: "nothing new" };
  if (result.next && result.email) {
    // After the reply: Shippo only waits 3 seconds for the webhook to answer.
    const { next, email, txnRef, amount } = { ...result, next: result.next, email: result.email };
    after(() => sendEmail(email, statusChanged({ txnRef, statusLabel: buybackLabel(next), note: TRACKING_NOTE[next], amountCents: amount }),
      { template: "status_changed_usps", ref: txnRef }).then(() => undefined));
  }
  return { changed: true, buyback: result.next };
}
