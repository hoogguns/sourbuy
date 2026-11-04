import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { gbLabel, usd } from "@/lib/paths";
import { Card, Field, Flash, PageTitle, Pill, SubmitButton, inputCls } from "@/components/admin/ui";
import { respondChallenge } from "../../_actions/ops";

export default async function ChallengePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [c] = await db()<{ id: string; ticket_ref: string; status: string; competitor_name: string; competitor_url: string | null; competitor_offer_cents: number; comparable_payment_method: boolean | null; contact_method: string; message: string | null; revised_offer_cents: number | null; owner_response: string | null; created_at: Date; responded_at: Date | null; quote_id: string; quote_number: string; inputs: Record<string, unknown>; standard_offer_cents: number | null; quote_created: Date; name: string | null; email: string | null; phone: string | null }[]>`
    select c.*, q.quote_number, q.inputs, q.standard_offer_cents, q.created_at quote_created, cu.name, cu.email, cu.phone
    from app.price_challenges c join app.quotes q on q.id = c.quote_id left join app.customers cu on cu.id = c.customer_id
    where c.id = ${id}`;
  if (!c) notFound();
  await db()`update app.admin_notifications set read_at = coalesce(read_at, now()) where type = 'PRICE_CHALLENGE' and ref_id = ${id}`;
  const i = c.inputs as { model?: string; storageGb?: number; color?: string; condition?: string; battery?: string; lockStatus?: string; defects?: string[] };

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle sub={`Opened ${c.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}`}>{c.ticket_ref} <Pill s={c.status} /></PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Their offer">
          <p className="text-3xl font-extrabold text-forest">{usd(c.competitor_offer_cents)}</p>
          <p className="mt-1">{c.competitor_name}{c.competitor_url && <> · <a href={c.competitor_url} target="_blank" rel="noopener noreferrer nofollow" className="underline">their site</a></>}</p>
          <p className="mt-2 text-sm text-stone">Same payment timing as our mail-in: {c.comparable_payment_method === null ? "not sure" : c.comparable_payment_method ? "yes" : "no"}</p>
          {c.message && <p className="mt-3 rounded-xl bg-mist p-3 text-sm">&ldquo;{c.message}&rdquo;</p>}
        </Card>
        <Card title="Our quote">
          <p className="text-3xl font-extrabold text-forest">{usd(c.standard_offer_cents)}</p>
          <p className="mt-1">{i.model} {i.storageGb ? gbLabel(i.storageGb) : ""} · {i.color}</p>
          <p className="mt-1 text-sm text-stone">{i.condition?.toLowerCase()} · battery {i.battery} · {i.lockStatus?.toLowerCase()} {i.defects?.length ? `· ${i.defects.join(", ").toLowerCase().replace(/_/g, " ")}` : ""}</p>
          <Link href={`/admin/quotes/${c.quote_id}`} className="mt-2 inline-block text-sm font-bold underline">{c.quote_number} — see the full breakdown</Link>
        </Card>
      </div>
      <Card title="Reply to">
        <p>Prefers: <strong>{c.contact_method.toLowerCase()}</strong></p>
        <p className="mt-1">{c.name} {c.email && <a className="underline" href={`mailto:${c.email}?subject=${encodeURIComponent(`Your Sour Buy price challenge ${c.ticket_ref}`)}`}>{c.email}</a>} {c.phone && <a className="underline" href={`tel:${c.phone}`}>{c.phone}</a>}</p>
        {!c.email && !c.phone && <p className="text-stone">No contact details — they chose not to get a reply.</p>}
      </Card>
      <form action={respondChallenge}>
        <Card title="Decision">
          <input type="hidden" name="id" value={c.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Decision">
              <select name="decision" defaultValue={c.status === "NEW" ? "IN_REVIEW" : c.status} className={inputCls}>
                <option value="IN_REVIEW">Looking into it</option>
                <option value="APPROVED">Approve a revised offer</option>
                <option value="NEEDS_INFO">Need more info</option>
                <option value="DECLINED">Decline</option>
                <option value="CLOSED">Close</option>
              </select>
            </Field>
            <Field label="Revised offer ($)" hint="Only for approvals."><input name="revisedUsd" defaultValue={c.revised_offer_cents ? c.revised_offer_cents / 100 : ""} inputMode="decimal" className={inputCls} /></Field>
          </div>
          <div className="mt-4"><Field label="What we're telling the customer"><textarea name="response" rows={4} defaultValue={c.owner_response ?? ""} className={inputCls} /></Field></div>
          <div className="mt-4"><SubmitButton>Save decision</SubmitButton></div>
        </Card>
      </form>
    </div>
  );
}
