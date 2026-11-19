import { db, transaction } from "@/lib/db";
import { isSameOrigin, json, newReference, newSecret, rateLimit, sha256 } from "@/lib/security";
import { acceptSchema } from "@/lib/validation";
import { imeiHash, isValidImei } from "@/lib/imei";
import { getViewer } from "@/lib/auth";
import { emailAdmin, sendEmail, siteUrl } from "@/lib/email";
import { adminAlert, orderAccepted } from "@/lib/email-templates";
import { canAutoLabel, createBuybackLabel, type LabelRow } from "@/lib/shipping/labels";

export const dynamic = "force-dynamic";

const usd = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const METHOD_LABEL = { MAIL_IN: "mail-in", DROPOFF: "same-day drop-off", COURIER: "same-day courier" } as const;

interface QuoteRow {
  id: string;
  quote_number: string;
  status: string;
  expires_at: Date;
  same_day_eligible: boolean;
  standard_offer_cents: number | null;
  dropoff_offer_cents: number | null;
  courier_offer_cents: number | null;
  inputs: { model?: string; financing?: string };
}

/**
 * The customer accepts their own quote. The amount always comes from the frozen quote, never the
 * browser. The database backs up every rule we check here: one open order per quote (unique index),
 * one transaction per idempotency key, IMEI kept only as a keyed hash plus the last four digits.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  if (!(await rateLimit("accept", req, 10, 3600))) return json({ error: "That's a lot of tries. Give it a few minutes, or contact us." }, 429);

  const parsed = acceptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const fe = parsed.error.flatten().fieldErrors;
    const first = Object.values(fe).flat()[0];
    return json({ error: first && !first.startsWith("Invalid literal") ? first : "Please tick every box and fill in the form.", fields: fe }, 400);
  }
  const a = parsed.data;
  if (!isValidImei(a.imei)) return json({ error: "That IMEI doesn't check out. Dial *#06# on the phone to see it.", fields: { imei: ["Check the IMEI"] } }, 400);

  const [q] = await db()<QuoteRow[]>`
    select id, quote_number, status, expires_at, same_day_eligible, standard_offer_cents, dropoff_offer_cents, courier_offer_cents, inputs
    from app.quotes where access_token_hash = ${sha256(a.token)}`;
  if (!q) return json({ error: "We couldn't find that quote." }, 404);
  if (q.status !== "OFFERED") return json({ error: "This quote doesn't have an instant offer, so it can't be accepted online." }, 409);
  if (q.expires_at.getTime() <= Date.now()) return json({ error: "This quote has expired. Start a new one for today's price." }, 409);
  if (q.inputs.financing === "RESTRICTED") return json({ error: "We can't buy phones that are reported lost, stolen or blocked." }, 409);

  const amount = a.method === "MAIL_IN" ? q.standard_offer_cents : a.method === "DROPOFF" ? q.dropoff_offer_cents : q.courier_offer_cents;
  if (amount === null || (a.method !== "MAIL_IN" && !q.same_day_eligible)) return json({ error: "That option isn't available for this quote." }, 409);

  let imei: { hash: string; last4: string };
  try {
    imei = imeiHash(a.imei);
  } catch {
    return json({ error: "Online accept isn't switched on yet. Contact us with your quote number and we'll do it by hand." }, 503);
  }

  const viewer = await getViewer();
  const token = newSecret();
  const txnRef = newReference("TX");
  const model = q.inputs.model ?? "Phone";

  let created: { id: string } | null = null;
  try {
    created = await transaction(async (tx) => {
      const [dupe] = await tx`select 1 from app.transactions where idempotency_key = ${a.idem}`;
      if (dupe) return null;
      const [sameImei] = await tx`select 1 from app.transactions where imei_hash = ${imei.hash} and status not in ('CANCELLED','PAID')`;
      if (sameImei) throw Object.assign(new Error("imei"), { code: "IMEI_OPEN" });

      const [c] = await tx<{ id: string }[]>`
        insert into app.customers (name, email, phone, purpose)
        values (${a.name}, ${a.email.toLowerCase()}, ${a.phone || null}, 'Buyback transaction') returning id`;
      const sameDay = a.method !== "MAIL_IN";
      const [t] = await tx<{ id: string }[]>`
        insert into app.transactions (txn_ref, access_token_hash, quote_id, customer_id, method, agreed_offer_cents, status,
          imei_last4, imei_hash, ownership_attested, activation_lock_off, idempotency_key, retain_until,
          user_id, payout_preference, attestations, same_day_requested, ship_from)
        values (${txnRef}, ${sha256(token)}, ${q.id}, ${c.id}, ${a.method}, ${amount}, 'QUOTE_ACCEPTED',
          ${imei.last4}, ${imei.hash}, true, true, ${a.idem}, now() + interval '7 years',
          ${viewer.userId}, ${tx.json({ method: a.payoutMethod, handle: a.payoutHandle } as never)},
          ${tx.json({ ...a.attest, at: new Date().toISOString(), version: "2026-11" } as never)}, ${sameDay},
          ${a.method === "MAIL_IN" && a.address ? tx.json({ name: a.name, ...a.address } as never) : null})
        returning id`;
      await tx`insert into app.transaction_events (transaction_id, status, note, actor) values (${t.id}, 'QUOTE_ACCEPTED',
        ${sameDay ? "You accepted online and asked for same-day. We'll contact you to confirm a real time." : "You accepted online. Next: we email you a prepaid shipping label."},
        'customer')`;
      await tx`insert into app.admin_notifications (type, ref_id, title, preview, urgent)
        values ('NEW_BUYBACK', ${t.id}, ${`New buyback ${txnRef}`},
          ${`${model} · ${METHOD_LABEL[a.method]} · ${usd(amount)}${sameDay ? " · needs a time" : " · send a label"}`}, true)`;
      await tx`insert into app.audit_log (actor, action, entity, entity_id, after)
        values ('customer', 'buyback.accepted', 'transactions', ${t.id}, ${tx.json({ txnRef, quote: q.quote_number, method: a.method, amount } as never)})`;
      return t;
    });
  } catch (e) {
    const err = e as { code?: string; constraint_name?: string };
    if (err.code === "IMEI_OPEN") return json({ error: "That phone is already in an open order with us. Contact us if that's a surprise." }, 409);
    if (err.code === "23505" && err.constraint_name === "one_open_txn_per_quote")
      return json({ error: "This quote has already been accepted. Check your email for the tracking link, or contact us." }, 409);
    throw e;
  }
  if (!created) return json({ error: "Already accepted — check your email for your tracking link." }, 409);

  const trackPath = `/track/${token}`;

  // Mail-in: buy the prepaid USPS label now (pay-on-use, so it costs nothing unless it's used). The order is
  // already committed, so if Shippo is slow or says no, the customer still has their order and the admin is told.
  let label: LabelRow | null = null;
  if (a.method === "MAIL_IN" && (await canAutoLabel().catch(() => false))) {
    try {
      label = (await createBuybackLabel(created.id, "system:auto-label")).label;
    } catch (e) {
      console.error("[auto-label]", txnRef, String(e).slice(0, 300));
      await db()`insert into app.admin_notifications (type, ref_id, title, preview, urgent)
        values ('LABEL_FAILED', ${created.id}, ${`Label not made: ${txnRef}`}, ${`Make it from the order page. ${String((e as Error).message ?? e).slice(0, 160)}`}, true)`.catch(() => {});
    }
  }

  // Emails go out after the order is safely committed; a slow or missing provider never loses an order.
  const [customerMail] = await Promise.all([
    sendEmail(a.email, orderAccepted({ name: a.name, txnRef, model, method: a.method, amountCents: amount, trackUrl: `${siteUrl()}${trackPath}`, label: label ? { url: label.label_url, tracking: label.tracking_number } : null }), { template: "order_accepted", ref: txnRef }),
    emailAdmin(adminAlert({ title: `New buyback ${txnRef}`, preview: `${model} · ${METHOD_LABEL[a.method]} · ${usd(amount)}`, url: `${siteUrl()}/admin/orders/buyback/${txnRef}` }), { template: "admin_new_buyback", ref: txnRef }),
  ]);

  return json({ txnRef, track: trackPath, emailed: customerMail === "SENT", label: !!label });
}
