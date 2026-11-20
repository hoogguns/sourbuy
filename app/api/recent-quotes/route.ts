import { db } from "@/lib/db";
import { json } from "@/lib/security";
import { FEED_DELAY_MINUTES, FEED_MAX_AGE_DAYS, buildFeed, type FeedRow } from "@/lib/recent-offers";

export const dynamic = "force-dynamic";

/**
 * "Fresh offers" for the home page. Only instant offers, only quotes nobody has hidden (Brandon's own quotes are
 * hidden automatically, see app/api/quote), at least FEED_DELAY_MINUTES old. buildFeed decides what's public.
 */
export async function GET() {
  try {
    const rows = await db()<FeedRow[]>`
      select q.created_at, q.inputs->>'model' model, (q.inputs->>'storageGb')::int storage_gb, q.inputs->>'color' color,
        q.inputs->>'condition' condition, q.inputs->>'battery' battery, q.inputs->>'lockStatus' lock_status,
        q.inputs->>'originalCarrier' original_carrier,
        array(select d.name from jsonb_array_elements_text(coalesce(q.inputs->'defects', '[]'::jsonb)) x(code)
          join app.defect_types d on d.code = x.code order by d.sort nulls last, d.name) defects,
        q.standard_offer_cents offer_cents
      from app.quotes q
      where not q.hide_from_feed and q.standard_offer_cents is not null and q.snapshot->'result'->>'status' = 'OK'
        and q.created_at < now() - make_interval(mins => ${FEED_DELAY_MINUTES})
        and q.created_at > now() - make_interval(days => ${FEED_MAX_AGE_DAYS})
      order by q.created_at desc limit 60`;
    return json({ offers: buildFeed(rows, new Date()) }, 200, { "cache-control": "public, max-age=60" });
  } catch {
    // The home page simply leaves the section out.
    return json({ offers: [] }, 200, { "cache-control": "no-store" });
  }
}
