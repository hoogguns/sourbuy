import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { newSecret } from "@/lib/security";
import { gbLabel, usd } from "@/lib/paths";
import type { PricingResult } from "@/lib/pricing/types";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { PhotoGrid, type AdminPhoto } from "@/components/admin/PhotoGrid";
import { createBuyback } from "../../_actions/ops";
import { setQuoteInFeed } from "../../_actions/feed";
import { FEED_DELAY_MINUTES } from "@/lib/recent-offers";
import { displayDetail } from "@/lib/market-label";

export default async function AdminQuotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [q] = await db()<{ id: string; quote_number: string; status: string; inputs: Record<string, unknown>; snapshot: { result: PricingResult; calculatedAt: string }; standard_offer_cents: number | null; dropoff_offer_cents: number | null; courier_offer_cents: number | null; zip: string | null; created_at: Date; expires_at: Date; version: number | null; hide_from_feed: boolean }[]>`
    select q.*, rs.version from app.quotes q left join app.pricing_rule_sets rs on rs.id = q.rule_set_id where q.id = ${id}`;
  if (!q) notFound();
  const txns = await db()<{ txn_ref: string; status: string; method: string; agreed_offer_cents: number }[]>`select txn_ref, status, method, agreed_offer_cents from app.transactions where quote_id = ${id}`;
  const challenges = await db()<{ id: string; ticket_ref: string; status: string }[]>`select id, ticket_ref, status from app.price_challenges where quote_id = ${id}`;
  const photos = await db()<AdminPhoto[]>`select id, kind, review_status, created_at, width, height from app.photos where quote_id = ${id} order by created_at`;
  const followUps = await db()<{ follow_ups: Record<string, string> }[]>`select follow_ups from app.quote_defects where quote_id = ${id} limit 1`;
  const r = q.snapshot.result;
  const i = q.inputs as { model?: string; storageGb?: number; color?: string; condition?: string; battery?: string; lockStatus?: string; financing?: string; originalCarrier?: string; defects?: string[]; sku?: string };
  const expired = q.expires_at.getTime() < Date.now();
  const open = txns.some((t) => t.status !== "CANCELLED");
  const answers = Object.entries(followUps[0]?.follow_ups ?? {});

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle sub={`${i.model} ${i.storageGb ? gbLabel(i.storageGb) : ""} · ${i.color} · SKU ${i.sku ?? "—"} · rules v${q.version ?? "?"}`}>
        {q.quote_number} <Pill s={q.status} />
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Mail-in"><p className="text-3xl font-extrabold text-forest">{usd(q.standard_offer_cents)}</p></Card>
        <Card title="Drop-off"><p className="text-3xl font-extrabold text-forest">{usd(q.dropoff_offer_cents)}</p></Card>
        <Card title="Courier"><p className="text-3xl font-extrabold text-forest">{usd(q.courier_offer_cents)}</p></Card>
      </div>
      <Card title="What they told us">
        <p className="text-sm">
          Condition {i.condition?.toLowerCase()} · battery {i.battery} · from {i.originalCarrier} · {i.lockStatus?.toLowerCase()} · {i.financing?.toLowerCase().replace("_", " ")} · ZIP {q.zip}
          {i.defects?.length ? <> · defects: {i.defects.join(", ").toLowerCase().replace(/_/g, " ")}</> : null}
        </p>
        {answers.length > 0 && (
          <p className="mt-2 text-sm text-stone">Follow-ups: {answers.map(([k, v]) => `${k} ${v.toLowerCase()}`).join(" · ")}</p>
        )}
        <p className="mt-1 text-xs text-stone">Issued {q.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })} · {expired ? "expired" : "valid until"} {q.expires_at.toLocaleDateString("en-US")}</p>
      </Card>
      <Card title="Fresh offers on the home page">
        <form action={setQuoteInFeed} className="flex flex-wrap items-center justify-between gap-3">
          <input type="hidden" name="id" value={q.id} />
          <input type="hidden" name="hide" value={q.hide_from_feed ? "0" : "1"} />
          <p className="max-w-xl text-sm text-stone">
            {q.hide_from_feed
              ? "Hidden: this quote never appears in the home page roll."
              : `Can appear in the home page roll once it's ${FEED_DELAY_MINUTES} minutes old, if it has an instant offer: device details and the mail-in offer only, never the ZIP, contact details or whether they sold. Your own quotes are hidden automatically.`}
          </p>
          <SubmitButton>{q.hide_from_feed ? "Show it" : "Hide it"}</SubmitButton>
        </form>
      </Card>
      <Card title={`Photos (${photos.length})`}>
        <PhotoGrid photos={photos} returnTo={`/admin/quotes/${q.id}`} />
      </Card>
      <Card title="Why this number">
        {r.status !== "OK" && <p className="mb-3 font-semibold">{r.reason}</p>}
        <Table head={["Line", "Amount", "Detail"]}>
          {r.lines.map((l) => (
            <tr key={l.code}><Td className="font-semibold">{l.label}</Td><Td className={l.cents < 0 ? "text-sour" : ""}>{l.cents < 0 ? `−${usd(-l.cents)}` : usd(l.cents)}</Td><Td className="text-stone">{displayDetail(l.detail)}</Td></tr>
          ))}
        </Table>
        {r.status === "OK" && r.suppressedDefects.length > 0 && <p className="mt-2 text-sm text-stone">Not double-charged: {r.suppressedDefects.map((s) => s.code).join(", ")}</p>}
        {r.warnings.length > 0 && <ul className="mt-2 text-sm text-stone">{r.warnings.map((w) => <li key={w}>• {w}</li>)}</ul>}
      </Card>
      {(txns.length > 0 || challenges.length > 0) && (
        <Card title="Linked">
          <ul className="space-y-1">
            {txns.map((t) => <li key={t.txn_ref}><Link className="font-bold underline" href={`/admin/orders/buyback/${t.txn_ref}`}>{t.txn_ref}</Link> · {t.method.toLowerCase()} · {usd(t.agreed_offer_cents)} <Pill s={t.status} /></li>)}
            {challenges.map((c) => <li key={c.id}><Link className="font-bold underline" href={`/admin/challenges/${c.id}`}>{c.ticket_ref}</Link> <Pill s={c.status} /></li>)}
          </ul>
        </Card>
      )}
      {!open && (
        <form action={createBuyback}>
          <Card title="Start a buyback order">
            <p className="mb-4 text-sm text-stone">For when the customer accepts by phone, text or email instead of online. They&rsquo;ll get a private tracking link (emailed, if email is connected).</p>
            <input type="hidden" name="quoteId" value={q.id} />
            <input type="hidden" name="idem" value={newSecret()} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Method">
                <select name="method" className={inputCls} defaultValue="MAIL_IN">
                  <option value="MAIL_IN">Mail-in ({usd(q.standard_offer_cents)})</option>
                  {q.dropoff_offer_cents !== null && <option value="DROPOFF">Same-day drop-off ({usd(q.dropoff_offer_cents)})</option>}
                  {q.courier_offer_cents !== null && <option value="COURIER">Same-day courier ({usd(q.courier_offer_cents)})</option>}
                </select>
              </Field>
              <Field label="Agreed amount ($)" hint="Leave blank to use the quoted amount for that method."><input name="agreedUsd" inputMode="decimal" className={inputCls} /></Field>
              <Field label="Customer name"><input name="name" autoComplete="off" className={inputCls} /></Field>
              <Field label="Email"><input name="email" type="email" autoComplete="off" className={inputCls} /></Field>
              <Field label="Phone"><input name="phone" type="tel" autoComplete="off" className={inputCls} /></Field>
            </div>
            <div className="mt-4"><SubmitButton>Create order</SubmitButton></div>
          </Card>
        </form>
      )}
    </div>
  );
}
