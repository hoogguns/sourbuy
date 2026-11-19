"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db, transaction } from "@/lib/db";
import { newReference, newSecret, sha256 } from "@/lib/security";
import { parseUsdToCents } from "@/lib/csv";
import { BUYBACK_STATUSES, RETAIL_ADMIN_STATUSES, buybackLabel } from "@/lib/admin/statuses";
import { emailConfigured, sendEmail, siteUrl } from "@/lib/email";
import { challengeReply, orderAccepted, statusChanged } from "@/lib/email-templates";
import { invalidateCatalog } from "@/lib/data";

function back(path: string, kind: "ok" | "err", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string).trim() : "");
const uuid = (s: string) => /^[0-9a-f-]{36}$/.test(s);

/* ───────── notifications ───────── */

export async function ackNotification(id: string) {
  const v = await requireAdmin();
  await db()`update app.admin_notifications set acknowledged_at = now(), read_at = coalesce(read_at, now()) where id = ${id} and acknowledged_at is null`;
  await audit(db(), actorOf(v), "NOTIFICATION_ACK", "admin_notifications", id);
  revalidatePath("/admin", "layout");
}

export async function ackAllNotifications() {
  const v = await requireAdmin();
  const rows = await db()`update app.admin_notifications set acknowledged_at = now(), read_at = coalesce(read_at, now()) where acknowledged_at is null returning id`;
  await audit(db(), actorOf(v), "NOTIFICATION_ACK_ALL", "admin_notifications", null, null, { count: rows.length });
  revalidatePath("/admin", "layout");
}

/* ───────── price challenges ───────── */

export async function respondChallenge(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "id");
  const decision = str(form, "decision");
  const ret = `/admin/challenges/${id}`;
  if (!uuid(id) || !["IN_REVIEW", "NEEDS_INFO", "APPROVED", "DECLINED", "CLOSED"].includes(decision)) back(ret, "err", "Pick a decision.");
  const revised = str(form, "revisedUsd") ? parseUsdToCents(str(form, "revisedUsd")) : null;
  const response = str(form, "response").slice(0, 2000);
  if (decision === "APPROVED" && !revised) back(ret, "err", "Approving needs the revised offer amount.");
  if ((decision === "DECLINED" || decision === "NEEDS_INFO") && !response) back(ret, "err", "Write the customer a sentence or two explaining why.");
  const contact = await transaction(async (tx) => {
    const [before] = await tx`select status, revised_offer_cents, owner_response from app.price_challenges where id = ${id} for update`;
    if (!before) throw new Error("Unknown challenge");
    const [after] = await tx`update app.price_challenges set status = ${decision},
      revised_offer_cents = ${decision === "APPROVED" ? revised : null}, owner_response = ${response || null},
      responded_at = case when ${decision} in ('APPROVED','DECLINED','NEEDS_INFO') then now() else responded_at end
      where id = ${id} returning status, revised_offer_cents, owner_response`;
    await tx`update app.admin_notifications set acknowledged_at = coalesce(acknowledged_at, now()), read_at = coalesce(read_at, now())
      where type = 'PRICE_CHALLENGE' and ref_id = ${id}`;
    await audit(tx, actorOf(v), "CHALLENGE_" + decision, "price_challenges", id, before, after);
    const [c] = await tx<{ ticket_ref: string; contact_method: string; email: string | null }[]>`
      select ch.ticket_ref, ch.contact_method, cu.email from app.price_challenges ch left join app.customers cu on cu.id = ch.customer_id where ch.id = ${id}`;
    return c;
  });
  if (decision === "IN_REVIEW" || decision === "CLOSED") back(ret, "ok", decision === "IN_REVIEW" ? "Marked as in review." : "Closed.");
  if (contact?.contact_method === "EMAIL" && contact.email) {
    const sent = await sendEmail(contact.email, challengeReply({ ticketRef: contact.ticket_ref, decision: decision as "APPROVED" | "DECLINED" | "NEEDS_INFO", response, revisedCents: revised }), { template: `challenge_${decision.toLowerCase()}`, ref: contact.ticket_ref });
    back(ret, "ok", sent === "SENT" ? "Saved and emailed to the customer." : sent === "FAILED" ? "Saved, but the email failed. Reply to them by hand." : "Saved. Email isn't connected yet, so reply to them by hand.");
  }
  back(ret, "ok", "Saved. They asked for a call or text, so reach out using the details shown.");
}

/* ───────── buyback orders (transactions) ───────── */

/** Start a buyback from a quote, e.g. when the customer called or messaged to accept. */
export async function createBuyback(form: FormData) {
  const v = await requireAdmin();
  const quoteId = str(form, "quoteId");
  const method = str(form, "method");
  const ret = `/admin/quotes/${quoteId}`;
  if (!uuid(quoteId) || !["MAIL_IN", "DROPOFF", "COURIER"].includes(method)) back(ret, "err", "Pick how the phone is coming in.");
  const name = str(form, "name").slice(0, 120), email = str(form, "email").slice(0, 200), phone = str(form, "phone").slice(0, 30);
  if (!email && !phone) back(ret, "err", "Add an email or phone so we can reach them.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back(ret, "err", "That email doesn't look right.");
  const [q] = await db()<{ standard_offer_cents: number | null; dropoff_offer_cents: number | null; courier_offer_cents: number | null; status: string; model: string | null }[]>`
    select standard_offer_cents, dropoff_offer_cents, courier_offer_cents, status, inputs->>'model' model from app.quotes where id = ${quoteId}`;
  if (!q) back(ret, "err", "Unknown quote.");
  const quoted = method === "MAIL_IN" ? q.standard_offer_cents : method === "DROPOFF" ? q.dropoff_offer_cents : q.courier_offer_cents;
  const agreed = str(form, "agreedUsd") ? parseUsdToCents(str(form, "agreedUsd")) : quoted;
  if (!agreed) back(ret, "err", "There's no offer for that method on this quote. Enter the agreed amount.");
  const token = newSecret();
  const txnRef = newReference("TX");
  const idem = str(form, "idem") || newSecret();
  let created: string | null;
  try {
    created = await transaction(async (tx) => {
      const [dupe] = await tx<{ txn_ref: string }[]>`select txn_ref from app.transactions where idempotency_key = ${idem}`;
      if (dupe) return dupe.txn_ref;
      const [c] = await tx<{ id: string }[]>`insert into app.customers (name, email, phone, purpose) values (${name || null}, ${email || null}, ${phone || null}, 'Buyback transaction') returning id`;
      const [t] = await tx<{ id: string }[]>`
        insert into app.transactions (txn_ref, access_token_hash, quote_id, customer_id, method, agreed_offer_cents, status, idempotency_key, retain_until)
        values (${txnRef}, ${sha256(token)}, ${quoteId}, ${c.id}, ${method}, ${agreed}, 'QUOTE_ACCEPTED', ${idem}, now() + interval '7 years')
        returning id`;
      await tx`insert into app.transaction_events (transaction_id, status, note, actor) values (${t.id}, 'QUOTE_ACCEPTED', 'Created by admin', ${actorOf(v)})`;
      await audit(tx, actorOf(v), "BUYBACK_CREATED", "transactions", t.id, null, { txnRef, method, agreed });
      return null;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") back(ret, "err", "This quote already has an open order. Cancel that one first if you need a new one.");
    throw e;
  }
  if (created) back(ret, "err", `Already created as ${created}.`);
  let note = "Send the customer their tracking link (shown once below).";
  if (email) {
    const sent = await sendEmail(email, orderAccepted({ name: name || "there", txnRef, model: q.model ?? "phone", method: method as "MAIL_IN" | "DROPOFF" | "COURIER", amountCents: agreed, trackUrl: `${siteUrl()}/track/${token}` }), { template: "order_accepted_admin", ref: txnRef });
    if (sent === "SENT") note = "We emailed them the tracking link. It's also shown once below.";
  }
  redirect(`/admin/orders/buyback/${txnRef}?ok=${encodeURIComponent(`Order created. ${note}`)}&link=${encodeURIComponent(`/track/${token}`)}`);
}

export async function updateBuyback(form: FormData) {
  const v = await requireAdmin();
  const ref = str(form, "ref");
  const status = str(form, "status");
  const ret = `/admin/orders/buyback/${encodeURIComponent(ref)}`;
  if (!BUYBACK_STATUSES.some(([s]) => s === status)) back(ret, "err", "Pick a status.");
  if (status === "PAID") back(ret, "err", "“Paid” is only set when the payout provider confirms the money moved. Use “Payout processing” for now.");
  const finalCents = str(form, "finalUsd") ? parseUsdToCents(str(form, "finalUsd")) : null;
  if (str(form, "finalUsd") && finalCents === null) back(ret, "err", "Final offer must be a dollar amount.");
  const note = str(form, "note").slice(0, 1000) || null;
  const notify = form.get("notify") === "on";
  const res = await transaction(async (tx) => {
    const [t] = await tx<{ id: string; status: string; final_offer_cents: number | null; agreed_offer_cents: number; email: string | null }[]>`
      select t.id, t.status, t.final_offer_cents, t.agreed_offer_cents, c.email from app.transactions t join app.customers c on c.id = t.customer_id
      where t.txn_ref = ${ref} for update of t`;
    if (!t) throw new Error("Unknown order");
    await tx`update app.transactions set status = ${status}, final_offer_cents = coalesce(${finalCents}, final_offer_cents) where id = ${t.id}`;
    await tx`insert into app.transaction_events (transaction_id, status, note, actor) values (${t.id}, ${status}, ${note}, ${actorOf(v)})`;
    await audit(tx, actorOf(v), "BUYBACK_STATUS", "transactions", t.id, { status: t.status, final: t.final_offer_cents }, { status, final: finalCents });
    return t;
  });
  if (notify && res.email && (res.status !== status || note || finalCents !== null)) {
    const sent = await sendEmail(res.email, statusChanged({ txnRef: ref, statusLabel: buybackLabel(status), note, amountCents: finalCents ?? res.final_offer_cents ?? res.agreed_offer_cents }), { template: "status_changed", ref });
    back(ret, "ok", sent === "SENT" ? "Status updated and the customer was emailed." : `Status updated. ${emailConfigured() ? "The email failed" : "Email isn't connected yet"} — their tracking page shows it either way.`);
  }
  back(ret, "ok", "Status updated. The customer's tracking page shows it now.");
}

/* ───────── photos ───────── */

export async function setPhotoReview(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "id");
  const verdict = str(form, "verdict");
  const ret = str(form, "return").startsWith("/admin/") ? str(form, "return") : "/admin/photos";
  if (!uuid(id) || !["OK", "FLAGGED", "NEW"].includes(verdict)) back(ret, "err", "Unknown photo.");
  await db()`update app.photos set review_status = ${verdict}, reviewed_at = case when ${verdict} = 'NEW' then null else now() end where id = ${id}`;
  await audit(db(), actorOf(v), "PHOTO_" + verdict, "photos", id);
  revalidatePath(ret);
  back(ret, "ok", verdict === "FLAGGED" ? "Flagged. Mention it to the customer before inspection." : "Marked as reviewed.");
}

/* ───────── retail orders ───────── */

export async function updateRetailOrder(form: FormData) {
  const v = await requireAdmin();
  const ref = str(form, "ref");
  const status = str(form, "status");
  const ret = `/admin/orders/retail/${encodeURIComponent(ref)}`;
  if (!RETAIL_ADMIN_STATUSES.includes(status)) back(ret, "err", "Pick a status.");
  await transaction(async (tx) => {
    const [o] = await tx<{ id: string; status: string; is_test: boolean }[]>`select id, status, is_test from app.retail_orders where order_ref = ${ref} for update`;
    if (!o) throw new Error("Unknown order");
    if (o.is_test && status !== "CANCELLED" && status !== o.status) back(ret, "err", "Test orders can only be cancelled.");
    if (o.status === "PENDING_PAYMENT" && ["FULFILLING", "SHIPPED", "DELIVERED"].includes(status))
      back(ret, "err", "This order hasn't been paid. Fulfil it only after payment is confirmed.");
    const tracking = str(form, "tracking").slice(0, 200) || null;
    await tx`update app.retail_orders set status = ${status}, tracking = coalesce(${tracking}, tracking),
      shipped_at = case when ${status} = 'SHIPPED' and shipped_at is null then now() else shipped_at end where id = ${o.id}`;
    if (!o.is_test) {
      if (["SHIPPED", "DELIVERED"].includes(status))
        await tx`update app.inventory_items set status = 'SOLD', reserved_until = null where id in (select inventory_item_id from app.retail_order_items where order_id = ${o.id} and live)`;
      if (status === "CANCELLED")
        await tx`update app.inventory_items set status = 'LISTED', reserved_until = null where status = 'RESERVED' and id in (select inventory_item_id from app.retail_order_items where order_id = ${o.id} and live)`;
      if (status === "REFUNDED")
        await tx`update app.inventory_items set status = 'RETURNED' where id in (select inventory_item_id from app.retail_order_items where order_id = ${o.id} and live)`;
      if (["CANCELLED", "REFUNDED"].includes(status))
        await tx`update app.retail_order_items set live = false where order_id = ${o.id}`; // frees the phone to be sold again
    }
    await tx`insert into app.retail_order_events (order_id, status, note, actor) values (${o.id}, ${status}, ${str(form, "note").slice(0, 1000) || null}, ${actorOf(v)})`;
    await audit(tx, actorOf(v), "RETAIL_ORDER_STATUS", "retail_orders", o.id, { status: o.status }, { status, tracking });
  });
  back(ret, "ok", "Order updated.");
}

/* ───────── catalog & settings ───────── */

export async function setQuoting(slug: string, on: boolean) {
  const v = await requireAdmin();
  await db()`update app.device_models set quoting_enabled = ${on}, updated_at = now() where slug = ${slug}`;
  await audit(db(), actorOf(v), on ? "MODEL_QUOTING_ON" : "MODEL_QUOTING_OFF", "device_models", slug);
  invalidateCatalog();
  revalidatePath("/admin", "layout");
  back("/admin/catalog", "ok", `${on ? "Enabled" : "Disabled"} instant quotes for ${slug}.`);
}

export async function setResearch(id: string, status: "RESOLVED" | "WONT_FIX" | "OPEN") {
  const v = await requireAdmin();
  await db()`update app.research_queue set status = ${status}, resolved_at = ${status === "OPEN" ? null : new Date()} where id = ${id}`;
  await audit(db(), actorOf(v), "RESEARCH_" + status, "research_queue", id);
  back("/admin/catalog#research", "ok", "Research item updated.");
}

export async function saveSetting(form: FormData) {
  const v = await requireAdmin();
  const key = str(form, "key");
  const raw = str(form, "value");
  if (!/^[a-z0-9_]{2,60}$/.test(key)) back("/admin/settings", "err", "Setting names are lowercase letters, numbers and underscores.");
  if (key === "realtime_admin_topic") back("/admin/settings", "err", "realtime_admin_topic is generated by the database; changing it would disconnect live alerts.");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    back("/admin/settings", "err", `${key}: not valid JSON. Text needs "quotes"; true/false and numbers don't.`);
  }
  // admin_email is now editable because it's where alert emails go. It never grants access:
  // that's still the allow-listed account ID plus a TOTP code.
  if (key === "admin_email" && (typeof value !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)))
    back("/admin/settings", "err", 'admin_email must be an email in quotes, like "you@example.com".');
  await transaction(async (tx) => {
    const [before] = await tx<{ value: unknown }[]>`select value from app.settings where key = ${key}`;
    await tx`insert into app.settings (key, value, updated_at) values (${key}, ${tx.json(value as never)}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
    await audit(tx, actorOf(v), "SETTING_SAVED", "settings", key, before?.value ?? null, value);
  });
  invalidateCatalog();
  revalidatePath("/admin", "layout");
  back("/admin/settings", "ok", `Saved ${key}.`);
}
