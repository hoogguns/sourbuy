import { db, transaction } from "@/lib/db";
import { isSameOrigin, json, newReference, rateLimit, sha256 } from "@/lib/security";
import { challengeSchema } from "@/lib/validation";
import { emailAdmin, siteUrl } from "@/lib/email";
import { adminAlert } from "@/lib/email-templates";

export const dynamic = "force-dynamic";

const usd = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;

/**
 * "The other guys offered more." Creates the ticket and an urgent admin
 * notification in one transaction. The notification preview never includes
 * the customer's contact details.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  if (!(await rateLimit("challenge", req, 5, 3600))) return json({ error: "You've sent a few already — we'll get back to you soon." }, 429);

  const parsed = challengeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Please check the form.", issues: parsed.error.flatten().fieldErrors }, 400);
  const c = parsed.data;

  const sql = db();
  const [quote] = await sql<{ id: string; quote_number: string; standard_offer_cents: number | null; inputs: { model?: string; storageGb?: number } }[]>`
    select id, quote_number, standard_offer_cents, inputs from app.quotes where access_token_hash = ${sha256(c.token)}`;
  if (!quote) return json({ error: "We couldn't find that quote." }, 404);

  const ticketRef = newReference("CH");
  const competitorCents = Math.round(c.competitorOfferUsd * 100);
  const retentionDays = 90;
  const ours = quote.standard_offer_cents;
  const preview = `${quote.inputs.model ?? "Device"} · ${c.competitorName} ${usd(competitorCents)} vs our ${ours === null ? "no offer" : usd(ours)}`;

  const challengeId = await transaction(async (tx) => {
    let customerId: string | null = null;
    if (c.contactMethod !== "NONE") {
      const [cust] = await tx<{ id: string }[]>`
        insert into app.customers (email, phone, purpose, delete_after)
        values (${c.email || null}, ${c.phone || null}, 'Reply to price challenge', now() + make_interval(days => ${retentionDays}))
        returning id`;
      customerId = cust.id;
    }
    const comparable = c.samePaymentTiming === "YES" && c.hasConditions === "NO";
    const [ch] = await tx<{ id: string }[]>`
      insert into app.price_challenges (ticket_ref, quote_id, customer_id, competitor_name, competitor_url, competitor_offer_cents,
        comparable_payment_method, contact_method, message)
      values (${ticketRef}, ${quote.id}, ${customerId}, ${c.competitorName}, ${c.competitorUrl || null}, ${competitorCents},
        ${c.samePaymentTiming === "NOT_SURE" ? null : comparable}, ${c.contactMethod},
        ${[c.message, `Payment timing comparable: ${c.samePaymentTiming}`, `Competitor offer has conditions: ${c.hasConditions}`].filter(Boolean).join("\n")})
      returning id`;
    await tx`
      insert into app.admin_notifications (type, ref_id, title, preview, urgent)
      values ('PRICE_CHALLENGE', ${ch.id}, ${`Price challenge ${ticketRef}`}, ${preview}, true)`;
    await tx`insert into app.audit_log (actor, action, entity, entity_id, after)
      values ('customer', 'price_challenge.created', 'price_challenge', ${ch.id}, ${tx.json({ ticketRef, quote: quote.quote_number } as never)})`;
    return ch.id;
  });

  // The 12-hour response target is easier to hit when the alert reaches your phone.
  await emailAdmin(adminAlert({ title: `Price challenge ${ticketRef}`, preview, url: `${siteUrl()}/admin/challenges/${challengeId}` }), { template: "admin_challenge", ref: ticketRef });

  return json({ ticketRef });
}
