import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { usd } from "@/lib/paths";
import { BUYBACK_STATUSES, buybackLabel } from "@/lib/admin/statuses";
import { resolveItemPrice, type RetailCondition } from "@/lib/retail/pricing";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { CopyText } from "@/components/admin/CopyText";
import { updateBuyback } from "../../../_actions/ops";
import { cancelBuybackLabel, makeBuybackLabel } from "../../../_actions/shipping";
import { US_STATES, uspsTrackingUrl } from "@/lib/shipping/core";
import { shippoMode } from "@/lib/shipping/shippo";
import { checkPayoutAction, payBuybackAction, recordManualPayoutAction } from "../../../_actions/payouts";
import { PAYOUT_LABEL, toRecipient } from "@/lib/payments/core";
import { paypalMode } from "@/lib/payments/paypal";

interface Txn {
  id: string; txn_ref: string; status: string; method: string; agreed_offer_cents: number; final_offer_cents: number | null;
  quote_id: string; quote_number: string; model: string | null; name: string | null; email: string | null; phone: string | null;
  created_at: Date; payout_status: string | null; imei_last4: string | null; same_day_requested: boolean;
  payout_preference: { method?: string; handle?: string } | null; attestations: Record<string, unknown>; photos: number;
  ship_from: Record<string, string> | null;
}

interface Payout {
  provider: string; status: string; amount_cents: number; wallet: string | null; receiver: string | null; attempt: number; batch_id: string | null;
  provider_ref: string | null; provider_status: string | null; last_error: string | null; confirmed_at: Date | null; updated_at: Date;
}

const PAYABLE = ["INSPECTION_COMPLETED", "PAYOUT_APPROVED", "PAYOUT_PROCESSING", "ACTION_REQUIRED"];
const WALLET_NAME: Record<string, string> = { PAYPAL: "PayPal", VENMO: "Venmo" };
const HOW_NAME: Record<string, string> = { CASH: "in cash", ZELLE: "by Zelle", VENMO: "by Venmo (your app)", OTHER: "by hand" };

interface Stock {
  id: string; stock_ref: string; status: string; condition: RetailCondition; price_override_cents: number | null;
  cost_cents: number | null; repair_cost_cents: number; prices: { condition: RetailCondition | null; priceCents: number }[];
}

export default async function BuybackOrderPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ ok?: string; err?: string; link?: string }> }) {
  await requireAdminPage();
  const { ref } = await params;
  const sp = await searchParams;
  const [t] = await db()<Txn[]>`
    select t.id, t.txn_ref, t.status, t.method, t.agreed_offer_cents, t.final_offer_cents, t.quote_id, t.created_at, t.imei_last4,
      t.same_day_requested, t.payout_preference, t.attestations, t.ship_from,
      q.quote_number, q.inputs->>'model' model, c.name, c.email, c.phone, p.status payout_status,
      (select count(*)::int from app.photos ph where ph.quote_id = t.quote_id) photos
    from app.transactions t join app.quotes q on q.id = t.quote_id join app.customers c on c.id = t.customer_id
    left join app.payouts p on p.transaction_id = t.id
    where t.txn_ref = ${decodeURIComponent(ref)}`;
  if (!t) notFound();
  const events = await db()<{ status: string; note: string | null; actor: string; created_at: Date }[]>`
    select status, note, actor, created_at from app.transaction_events where transaction_id = ${t.id} order by created_at desc`;
  // The phone this buyback stocked (migration 0008 does it when the device is received).
  const [stock] = await db()<Stock[]>`
    select i.id, i.stock_ref, i.status, i.condition, i.price_override_cents, i.cost_cents, i.repair_cost_cents,
      coalesce((select json_agg(json_build_object('condition', rp.condition, 'priceCents', rp.price_cents)) from app.retail_prices rp
        where rp.model_id = i.model_id and rp.storage_id = i.storage_id), '[]') prices
    from app.inventory_items i where i.source_transaction_id = ${t.id}`;
  const [payout] = await db()<Payout[]>`
    select provider, status, amount_cents, wallet, receiver, attempt, batch_id, provider_ref, provider_status, last_error, confirmed_at, updated_at
    from app.payouts where transaction_id = ${t.id}`;
  const recipient = toRecipient(t.payout_preference?.method, t.payout_preference?.handle);
  const owed = t.final_offer_cents ?? t.agreed_offer_cents;
  const ppMode = paypalMode();
  const inFlight = payout && ["PENDING", "PROCESSING"].includes(payout.status);
  const payable = PAYABLE.includes(t.status) && (t.status !== "ACTION_REQUIRED" || !!payout) && payout?.status !== "CONFIRMED";
  const stockPrice = stock ? resolveItemPrice({ priceOverrideCents: stock.price_override_cents, condition: stock.condition }, stock.prices) : null;
  const labels = t.method === "MAIL_IN"
    ? await db()<{ id: string; tracking_number: string; label_url: string; status: string; service: string | null; rate_cents: number | null; test_mode: boolean; created_at: Date }[]>`
        select id, tracking_number, label_url, status, service, rate_cents, test_mode, created_at from app.shipping_labels where transaction_id = ${t.id} order by created_at desc`
    : [];
  const live = labels.find((l) => !["CANCELLED", "REFUND_REQUESTED", "REFUNDED"].includes(l.status));
  const canLabel = !live && ["QUOTE_ACCEPTED", "AWAITING_SHIPMENT", "ACTION_REQUIRED"].includes(t.status);
  const link = sp.link?.startsWith("/track/") ? sp.link : null;
  const attestedAt = typeof t.attestations?.at === "string" ? new Date(t.attestations.at) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle sub={`${t.model} · ${t.method.toLowerCase().replace("_", "-")}${t.same_day_requested ? " (needs a time)" : ""} · from quote ${t.quote_number}`}>{t.txn_ref}</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      {link && (
        <Card title="Customer tracking link — copy it now">
          <p className="mb-2 text-sm text-stone">We only store a hash of this link, so it can&rsquo;t be shown again. Send it to the customer.</p>
          <CopyText path={link} />
        </Card>
      )}
      {t.status === "QUOTE_ACCEPTED" && t.method === "MAIL_IN" && !live && (
        <p className="rounded-xl bg-lemon p-3 text-sm font-semibold">Next: make the prepaid USPS label below. The customer&rsquo;s tracking page shows it the moment it&rsquo;s made.</p>
      )}
      {t.method === "MAIL_IN" && (
        <Card title="Prepaid USPS label">
          {live ? (
            <div className="space-y-2">
              <p>
                <a className="font-bold text-forest underline" href={live.label_url} target="_blank" rel="noopener noreferrer">Open the label</a>
                {" "}· <a className="font-mono text-sm underline" href={uspsTrackingUrl(live.tracking_number)} target="_blank" rel="noopener noreferrer">{live.tracking_number}</a> <Pill s={live.status} />
              </p>
              <p className="text-sm text-stone">{live.service} · pay-on-use: {usd(live.rate_cents)} only if USPS scans it{live.test_mode ? " · test label" : ""}. USPS scans move this order along by themselves (in transit → device received).</p>
              {["CREATED", "PRE_TRANSIT"].includes(live.status) && (
                <form action={cancelBuybackLabel}>
                  <input type="hidden" name="labelId" value={live.id} />
                  <input type="hidden" name="ref" value={t.txn_ref} />
                  <SubmitButton confirm="Cancel this label? It was never scanned, so it costs nothing. You can make a new one after.">Cancel label</SubmitButton>
                </form>
              )}
            </div>
          ) : canLabel ? (
            <form action={makeBuybackLabel} className="space-y-3">
              <input type="hidden" name="ref" value={t.txn_ref} />
              <p className="text-sm text-stone">
                {shippoMode() ? "Ships from the customer's address below to the address on Admin → Shipping." : "Shippo isn't connected yet — see Admin → Shipping."}
                {" "}Leave the address as it is, or correct it first.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name"><input name="shipName" defaultValue={t.ship_from?.name ?? t.name ?? ""} className={inputCls} /></Field>
                <Field label="Street"><input name="street1" defaultValue={t.ship_from?.street1 ?? ""} className={inputCls} /></Field>
                <Field label="Apt / unit"><input name="street2" defaultValue={t.ship_from?.street2 ?? ""} className={inputCls} /></Field>
                <Field label="City"><input name="city" defaultValue={t.ship_from?.city ?? ""} className={inputCls} /></Field>
                <Field label="State">
                  <select name="state" defaultValue={t.ship_from?.state ?? "UT"} className={inputCls}>{US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
                </Field>
                <Field label="ZIP"><input name="zip" defaultValue={t.ship_from?.zip ?? ""} inputMode="numeric" className={inputCls} /></Field>
              </div>
              <SubmitButton>Make the prepaid label</SubmitButton>
            </form>
          ) : (
            <p className="text-stone">No label needed at this stage.</p>
          )}
          {labels.filter((l) => l !== live).length > 0 && (
            <p className="mt-3 text-xs text-stone">Earlier: {labels.filter((l) => l !== live).map((l) => `${l.tracking_number} (${l.status.toLowerCase()})`).join(", ")}</p>
          )}
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Money">
          <p className="text-3xl font-extrabold text-forest">{usd(t.final_offer_cents ?? t.agreed_offer_cents)}</p>
          <p className="text-sm text-stone">Agreed {usd(t.agreed_offer_cents)}{t.final_offer_cents !== null && ` · after inspection ${usd(t.final_offer_cents)}`}</p>
          <p className="mt-2 text-sm">Pay to: {t.payout_preference?.method ? `${t.payout_preference.method.toLowerCase()} · ${t.payout_preference.handle}` : "ask the customer"}</p>
          <p className="mt-1 text-sm">Payout: {payout ? PAYOUT_LABEL[payout.status] ?? payout.status.toLowerCase() : "not started"}</p>
        </Card>
        <Card title="Customer">
          <p>{t.name}</p>
          {t.email && <a className="block underline" href={`mailto:${t.email}?subject=${encodeURIComponent(`Your Sour Buy order ${t.txn_ref}`)}`}>{t.email}</a>}
          {t.phone && <a className="block underline" href={`tel:${t.phone}`}>{t.phone}</a>}
          <p className="mt-2 text-sm text-stone">IMEI ends {t.imei_last4 ?? "—"} · {t.photos} photo{t.photos === 1 ? "" : "s"}</p>
          {attestedAt && <p className="text-sm text-stone">Ownership, lost/stolen, paid-off and Activation Lock confirmed {attestedAt.toLocaleString("en-US", { timeZone: "America/Denver" })}</p>}
          <Link className="mt-2 inline-block text-sm font-bold underline" href={`/admin/quotes/${t.quote_id}`}>See the quote and photos</Link>
        </Card>
      </div>
      <Card title="Pay the seller">
        {payout?.status === "CONFIRMED" ? (
          <p>
            <strong className="text-forest">Paid {usd(payout.amount_cents)}</strong>{" "}
            {payout.provider === "MANUAL" ? HOW_NAME[payout.provider_status ?? ""] ?? "by hand" : `by ${WALLET_NAME[payout.wallet ?? ""] ?? "PayPal"} to ${payout.receiver}`}
            {payout.confirmed_at && ` · ${payout.confirmed_at.toLocaleString("en-US", { timeZone: "America/Denver" })}`}
            <span className="block text-sm text-stone">
              {payout.provider === "MANUAL" ? `Reference: ${payout.last_error ?? "—"}` : `PayPal item ${payout.provider_ref}`}
              {payout.provider_status && payout.provider !== "MANUAL" && payout.provider_status !== "SUCCESS" ? ` · PayPal now says ${payout.provider_status.toLowerCase()}` : ""}
            </span>
          </p>
        ) : (
          <div className="space-y-3">
            {payout && (
              <p className="text-sm">
                {payout.provider === "PAYPAL" ? `${WALLET_NAME[payout.wallet ?? ""] ?? "PayPal"} → ${payout.receiver}` : "By hand"} · {usd(payout.amount_cents)} · <strong>{PAYOUT_LABEL[payout.status] ?? payout.status}</strong>
                {payout.provider_status && ` (PayPal: ${payout.provider_status.toLowerCase()})`} · attempt {payout.attempt}
                {payout.last_error && <span className="mt-1 block rounded-lg bg-lemon p-2">{payout.last_error}</span>}
              </p>
            )}
            {!payable ? (
              <p className="text-stone">{t.status === "CANCELLED" ? "Cancelled — nothing to pay." : "Pay once inspection is done: set the status to “Inspection completed” (with the final price if it changed)."}</p>
            ) : !ppMode ? (
              <p className="text-sm text-stone">PayPal isn&rsquo;t connected yet, so payouts can&rsquo;t be sent from here — see <Link className="underline" href="/admin/payouts">Admin → Payouts</Link>. You can still pay from your Venmo app, cash or Zelle and record it below.</p>
            ) : !recipient ? (
              <p className="text-sm text-stone">
                {t.payout_preference?.method === "ZELLE" ? "They asked for Zelle, which PayPal can't send. Pay from your bank, then record it below." : "We can't pay that account automatically. Ask the customer for their PayPal email, or Venmo phone / @username."}
              </p>
            ) : payout?.status === "PROCESSING" ? null : (
              <form action={payBuybackAction} className="space-y-3">
                <input type="hidden" name="ref" value={t.txn_ref} />
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm" required className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>I inspected the phone and <strong>{usd(payout?.status === "PENDING" ? payout.amount_cents : owed)}</strong> to {WALLET_NAME[recipient.wallet]} <strong>{recipient.receiver}</strong> is right.</span>
                </label>
                <SubmitButton confirm={`Send ${usd(payout?.status === "PENDING" ? payout.amount_cents : owed)} to ${WALLET_NAME[recipient.wallet]} ${recipient.receiver}?`}>
                  {payout?.status === "PENDING" ? "Send again (safe — PayPal never pays it twice)" : `Pay ${usd(owed)} by ${WALLET_NAME[recipient.wallet]}`}
                </SubmitButton>
                {ppMode === "sandbox" && <p className="text-xs text-stone">PayPal sandbox: no real money moves.</p>}
              </form>
            )}
            {payout?.provider === "PAYPAL" && payout.batch_id && (
              <form action={checkPayoutAction}>
                <input type="hidden" name="ref" value={t.txn_ref} />
                <SubmitButton>Check with PayPal</SubmitButton>
                <span className="ml-2 text-xs text-stone">It updates by itself when PayPal confirms; this just looks now.</span>
              </form>
            )}
            {payable && !inFlight && (
              <details className="rounded-xl border border-mist p-3">
                <summary className="cursor-pointer text-sm font-bold">Paid another way (Venmo from your app, cash at drop-off, Zelle)?</summary>
                <form action={recordManualPayoutAction} className="mt-3 space-y-3">
                  <input type="hidden" name="ref" value={t.txn_ref} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="How">
                      <select name="how" className={inputCls} defaultValue={t.payout_preference?.method === "VENMO" ? "VENMO" : t.method === "MAIL_IN" ? "ZELLE" : "CASH"}>
                        <option value="VENMO">Venmo (sent from my Venmo app)</option><option value="CASH">Cash</option><option value="ZELLE">Zelle</option><option value="OTHER">Other</option>
                      </select>
                    </Field>
                    <Field label="Reference" hint="Venmo transaction ID, Zelle confirmation number, “cash at Ogden drop-off”…"><input name="reference" required minLength={2} maxLength={200} className={inputCls} /></Field>
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="confirm" required className="mt-0.5 h-5 w-5 shrink-0" />
                    <span>I paid <strong>{usd(owed)}</strong> and the money has left my account.</span>
                  </label>
                  <SubmitButton confirm={`Record ${usd(owed)} as paid? This marks the order paid.`}>Record payment</SubmitButton>
                </form>
              </details>
            )}
          </div>
        )}
      </Card>
      <Card title="In the store">
        {stock ? (
          <p>
            <Link className="font-bold text-forest underline" href={`/admin/inventory/${stock.id}`}>{stock.stock_ref}</Link> <Pill s={stock.status} />
            {" "}· store price <strong>{stockPrice === null ? "none — hidden" : usd(stockPrice)}</strong>
            {stockPrice !== null && stock.cost_cents !== null && <> · margin <strong>{usd(stockPrice - stock.cost_cents - stock.repair_cost_cents)}</strong></>}
          </p>
        ) : t.status === "CANCELLED" ? (
          <p className="text-stone">Cancelled — the phone went back to its owner, so it isn&rsquo;t in stock.</p>
        ) : (
          <p className="text-stone">The phone is added to inventory automatically when you mark it &ldquo;Device received&rdquo;, and listed once inspection is completed (or sent to refurbishing first if the quote expected repairs).</p>
        )}
      </Card>
      <form action={updateBuyback}>
        <Card title={`Status: ${buybackLabel(t.status)}`}>
          <input type="hidden" name="ref" value={t.txn_ref} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New status">
              <select name="status" defaultValue={t.status} className={inputCls}>
                {BUYBACK_STATUSES.filter(([s]) => s !== "PAID").map(([s, l]) => <option key={s} value={s}>{l}</option>)}
              </select>
            </Field>
            <Field label="Final offer after inspection ($)" hint="Only if inspection changed the price."><input name="finalUsd" inputMode="decimal" className={inputCls} /></Field>
          </div>
          <div className="mt-4"><Field label="Note — the customer sees this on their tracking page"><textarea name="note" rows={2} className={inputCls} /></Field></div>
          {t.email && (
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked className="h-5 w-5" /> Email the customer about this update</label>
          )}
          <div className="mt-4"><SubmitButton>Update</SubmitButton></div>
        </Card>
      </form>
      <Card title="History">
        <Table head={["When", "Status", "Note", "By"]}>
          {events.map((e, i) => <tr key={i}><Td>{e.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</Td><Td>{buybackLabel(e.status)}</Td><Td>{e.note}</Td><Td className="text-xs text-stone">{e.actor.startsWith("admin:") ? "admin" : e.actor}</Td></tr>)}
        </Table>
      </Card>
    </div>
  );
}
