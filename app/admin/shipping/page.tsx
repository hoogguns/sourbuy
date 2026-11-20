import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { usd } from "@/lib/paths";
import { US_STATES, uspsTrackingUrl } from "@/lib/shipping/core";
import { shippingSetup } from "@/lib/shipping/labels";
import { shippoMode, shippoWebhookToken } from "@/lib/shipping/shippo";
import { getSetting } from "@/lib/data";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, Table, Td, inputCls } from "@/components/admin/ui";
import { CopyText } from "@/components/admin/CopyText";
import { saveShippingSettings } from "../_actions/shipping";

export default async function ShippingPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const setup = await shippingSetup();
  const saved = await getSetting<Record<string, string> | null>("receiving_address", null); // shown even if incomplete
  const mode = shippoMode();
  const hook = shippoWebhookToken();
  const labels = await db()<{ id: string; txn_ref: string; tracking_number: string; status: string; service: string | null; rate_cents: number | null; test_mode: boolean; created_at: Date }[]>`
    select l.id, t.txn_ref, l.tracking_number, l.status, l.service, l.rate_cents, l.test_mode, l.created_at
    from app.shipping_labels l join app.transactions t on t.id = l.transaction_id order by l.created_at desc limit 25`;
  const [used] = await db()<{ used: number; spent: number | null }[]>`
    select count(*)::int used, sum(rate_cents)::int spent from app.shipping_labels
    where status in ('TRANSIT', 'DELIVERED', 'RETURNED', 'FAILURE') and not test_mode and created_at > now() - interval '30 days'`;
  const ready = !!mode && !!setup.receiving;

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle sub="Prepaid USPS labels for mail-in buybacks, through Shippo. They're pay-on-use return labels: USPS only charges when one is actually scanned, so a label nobody uses costs nothing and never needs a refund.">
        Shipping
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />

      <Card title="Status">
        <ul className="space-y-2">
          <li>Shippo: <strong>{mode === "live" ? "connected (live — real labels)" : mode === "test" ? "connected (test — labels USPS won't accept)" : "not connected"}</strong>
            {!mode && <span className="block text-sm text-stone">Put SHIPPO_API_TOKEN in ~/sourbuy/.env.production on the server, then redeploy. Start with the shippo_test_ token.</span>}
          </li>
          <li>Address phones are mailed to: <strong>{setup.receiving ? `${setup.receiving.city}, ${setup.receiving.state}` : setup.needsEmail ? "needs an email (below)" : "not set"}</strong></li>
          <li>Labels made automatically when a customer accepts mail-in: <strong>{ready && setup.autoLabels ? "yes" : setup.autoLabels ? "not yet (needs both of the above)" : "off"}</strong></li>
          <li>Used in the last 30 days: <strong>{used.used}</strong> label{used.used === 1 ? "" : "s"}, {usd(used.spent ?? 0)}</li>
        </ul>
        {hook && (
          <div className="mt-4">
            <p className="text-sm font-semibold">Tracking webhook — paste into Shippo → Settings → Webhooks, event &ldquo;Track updated&rdquo;:</p>
            <p className="mb-2 text-xs text-stone">It contains a token made from your API token. Treat it like a password; if the API token changes, paste the new URL.</p>
            <CopyText path={`/api/hooks/shippo?token=${hook}`} />
          </div>
        )}
      </Card>

      <form action={saveShippingSettings}>
        <Card title="Where phones get mailed to">
          <p className="mb-4 text-sm text-stone">This prints on every customer&rsquo;s label as the destination. A PO box or a mailbox at a shipping store keeps your home address private. Saved in the database, never in the code.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name on the label"><input name="name" defaultValue={saved?.name ?? "Sour Buy"} className={inputCls} /></Field>
            <Field label="Company (optional)"><input name="company" defaultValue={saved?.company ?? ""} className={inputCls} /></Field>
            <Field label="Street"><input name="street1" defaultValue={saved?.street1 ?? ""} autoComplete="off" className={inputCls} /></Field>
            <Field label="Suite / box (optional)"><input name="street2" defaultValue={saved?.street2 ?? ""} autoComplete="off" className={inputCls} /></Field>
            <Field label="City"><input name="city" defaultValue={saved?.city ?? ""} className={inputCls} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="State">
                <select name="state" defaultValue={saved?.state ?? "UT"} className={inputCls}>{US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
              </Field>
              <Field label="ZIP"><input name="zip" defaultValue={saved?.zip ?? ""} inputMode="numeric" className={inputCls} /></Field>
            </div>
            <Field label="Phone (optional; USPS may print it)"><input name="phone" defaultValue={saved?.phone ?? ""} inputMode="tel" className={inputCls} /></Field>
            <Field label="Email for the label (blank uses your alert email)"><input name="email" type="email" defaultValue={saved?.email ?? ""} inputMode="email" autoComplete="off" className={inputCls} /></Field>
          </div>
          <p className="mt-6 font-semibold">The box (inches, pounds)</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Length"><input name="length" defaultValue={setup.parcel.length} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Width"><input name="width" defaultValue={setup.parcel.width} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Height"><input name="height" defaultValue={setup.parcel.height} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Weight"><input name="weight" defaultValue={setup.parcel.weight} inputMode="decimal" className={inputCls} /></Field>
          </div>
          <label className="mt-5 flex items-center gap-2"><input type="checkbox" name="auto" defaultChecked={setup.autoLabels} className="h-5 w-5" /> Make the label automatically when a customer accepts mail-in</label>
          <div className="mt-5"><SubmitButton>Save</SubmitButton></div>
        </Card>
      </form>

      <Card title="Recent labels">
        {labels.length === 0 ? <p className="text-stone">None yet.</p> : (
          <Table head={["Order", "Tracking", "Status", "Service", "If used", "Made"]}>
            {labels.map((l) => (
              <tr key={l.id}>
                <Td><Link className="font-bold underline" href={`/admin/orders/buyback/${encodeURIComponent(l.txn_ref)}`}>{l.txn_ref}</Link></Td>
                <Td><a className="font-mono text-xs underline" href={uspsTrackingUrl(l.tracking_number)} target="_blank" rel="noopener noreferrer">{l.tracking_number}</a>{l.test_mode && <span className="block text-xs text-stone">test</span>}</Td>
                <Td><Pill s={l.status} /></Td>
                <Td className="text-sm">{l.service}</Td>
                <Td>{usd(l.rate_cents)}</Td>
                <Td className="text-xs text-stone">{l.created_at.toLocaleDateString("en-US", { timeZone: "America/Denver" })}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
