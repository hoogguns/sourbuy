import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { usd } from "@/lib/paths";
import { PAYOUT_LABEL, maskReceiver } from "@/lib/payments/core";
import { paypalMode, paypalWebhookConfigured } from "@/lib/payments/paypal";
import { Card, Flash, PageTitle, Pill, Table, Td } from "@/components/admin/ui";
import { CopyText } from "@/components/admin/CopyText";

const WALLET_NAME: Record<string, string> = { PAYPAL: "PayPal", VENMO: "Venmo" };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const mode = paypalMode();
  const hooked = paypalWebhookConfigured();
  const rows = await db()<{ txn_ref: string; provider: string; status: string; amount_cents: number; wallet: string | null; receiver: string | null; provider_status: string | null; attempt: number; updated_at: Date }[]>`
    select t.txn_ref, p.provider, p.status, p.amount_cents, p.wallet, p.receiver, p.provider_status, p.attempt, p.updated_at
    from app.payouts p join app.transactions t on t.id = p.transaction_id order by p.updated_at desc limit 50`;
  const [sum] = await db()<{ n: number; cents: number | null; waiting: number }[]>`
    select count(*) filter (where status = 'CONFIRMED' and confirmed_at > now() - interval '30 days')::int n,
      sum(amount_cents) filter (where status = 'CONFIRMED' and confirmed_at > now() - interval '30 days')::int cents,
      count(*) filter (where status in ('PENDING', 'PROCESSING'))::int waiting
    from app.payouts`;
  const [toPay] = await db()<{ n: number }[]>`
    select count(*)::int n from app.transactions where status in ('INSPECTION_COMPLETED', 'PAYOUT_APPROVED')`;

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle sub="Sellers get paid to their PayPal or Venmo through PayPal Payouts, from the order page. Cash and Zelle are recorded by hand there too. An order is only marked paid when PayPal confirms the money arrived (or you record it).">
        Payouts
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />

      <Card title="Status">
        <ul className="space-y-2">
          <li>PayPal: <strong>{mode === "live" ? "connected (live — real money)" : mode === "sandbox" ? "connected (sandbox — test money only)" : "not connected"}</strong>
            {!mode && <span className="block text-sm text-stone">Needs PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in ~/sourbuy/.env.production, then a redeploy. Start with sandbox keys.</span>}
          </li>
          <li>Confirmations from PayPal (webhook): <strong>{hooked ? "on" : mode ? "not yet — needs PAYPAL_WEBHOOK_ID" : "not yet"}</strong>
            {mode && !hooked && <span className="block text-sm text-stone">Without it, use &ldquo;Check with PayPal&rdquo; on each order to see when the money lands.</span>}
          </li>
          <li>Ready to pay (inspected, not paid yet): <Link className="font-bold underline" href="/admin/orders">{toPay.n}</Link></li>
          <li>Waiting on PayPal: <strong>{sum.waiting}</strong> · Paid in the last 30 days: <strong>{sum.n}</strong>, {usd(sum.cents ?? 0)}</li>
        </ul>
        {mode && (
          <div className="mt-4">
            <p className="text-sm font-semibold">Webhook URL — in the PayPal developer dashboard, open your app → Webhooks → Add webhook, paste this, and tick every &ldquo;Payouts batch&rdquo; and &ldquo;Payouts item&rdquo; event:</p>
            <p className="mb-2 text-xs text-stone">PayPal then shows a Webhook ID. That goes in the server file as PAYPAL_WEBHOOK_ID. Every delivery is checked with PayPal before it&rsquo;s believed.</p>
            <CopyText path="/api/hooks/paypal" />
          </div>
        )}
      </Card>

      <Card title="Recent payouts">
        {rows.length === 0 ? (
          <p className="text-stone">None yet.</p>
        ) : (
          <Table head={["Order", "Amount", "To", "Status", "Updated"]}>
            {rows.map((r) => (
              <tr key={r.txn_ref}>
                <Td><Link className="font-bold underline" href={`/admin/orders/buyback/${encodeURIComponent(r.txn_ref)}`}>{r.txn_ref}</Link></Td>
                <Td>{usd(r.amount_cents)}</Td>
                <Td>{r.provider === "MANUAL" ? (r.provider_status ?? "by hand").toLowerCase() : `${WALLET_NAME[r.wallet ?? ""] ?? "PayPal"} ${maskReceiver(r.receiver)}`}</Td>
                <Td><Pill s={r.status} /> <span className="text-xs text-stone">{PAYOUT_LABEL[r.status]}{r.provider_status && r.provider === "PAYPAL" ? ` · ${r.provider_status.toLowerCase()}` : ""}{r.attempt > 1 ? ` · try ${r.attempt}` : ""}</span></Td>
                <Td className="text-xs text-stone">{r.updated_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
