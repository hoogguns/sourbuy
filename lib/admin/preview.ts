import "server-only";
import { db } from "../db";
import { loadPricingContext } from "../data";
import { calculateQuote } from "../pricing/engine";

export const PREVIEW_SAMPLE: [string, number, string[]][] = [
  ["iphone-17-pro-max", 256, []], ["iphone-16-pro", 128, []], ["iphone-15-pro-max", 256, []], ["iphone-15", 128, []],
  ["iphone-15", 128, ["FRONT_GLASS_CRACKED_DISPLAY_OK"]], ["iphone-14-pro", 128, []], ["iphone-13", 128, []], ["iphone-11", 64, []],
];

export interface OfferPreview {
  label: string;
  marketCents: number | null;
  standard: number | null;
  dropoff: number | null;
  courier: number | null;
  note?: string;
}

/**
 * What a "Great, 100% battery, unlocked, same-day eligible" phone would be offered under a rule set.
 * Pending market values count as approved here so a preview works before anything is published.
 */
export async function previewOffers(ruleSetId: string, sample: [string, number, string[]][] = PREVIEW_SAMPLE): Promise<OfferPreview[]> {
  const out: OfferPreview[] = [];
  for (const [slug, gb, defects] of sample) {
    const [m] = await db()<{ id: string; name: string; color: string | null }[]>`
      select m.id, m.name, (select name from app.model_colors c where c.model_id = m.id order by sort limit 1) color
      from app.device_models m where m.slug = ${slug}`;
    const label = m ? `${m.name} ${gb >= 1024 ? gb / 1024 + "TB" : gb + "GB"}${defects.length ? " · cracked glass, display OK" : ""}` : slug;
    if (!m || !m.color) { out.push({ label, marketCents: null, standard: null, dropoff: null, courier: null, note: "Not in catalog" }); continue; }
    const loaded = await loadPricingContext(m.id, m.color, { ruleSetId, treatPendingAsApproved: true });
    if (!loaded) { out.push({ label, marketCents: null, standard: null, dropoff: null, courier: null, note: "No rule set" }); continue; }
    const r = calculateQuote(
      { modelId: m.id, storageGb: gb, colorName: m.color, originalCarrier: "UNLOCKED", lockStatus: "UNLOCKED", financing: "PAID_OFF", battery: "100", condition: "GREAT", defects, sameDayEligible: true },
      { ...loaded.ctx, model: { ...loaded.ctx.model, quotingEnabled: true } }
    );
    const market = loaded.ctx.resaleBases.find((b) => b.storageGb === gb)?.amountCents ?? null;
    out.push(r.status === "OK"
      ? { label, marketCents: market, standard: r.standardOfferCents, dropoff: r.dropoffOfferCents, courier: r.courierOfferCents }
      : { label, marketCents: market, standard: null, dropoff: null, courier: null, note: r.reason });
  }
  return out;
}
