/**
 * Prints buyback offers (rule set v2) and hidden-store retail prices for a
 * sample of phones, straight from the pricing engine. Assumes Great condition,
 * 100% battery, unlocked, paid off, same-day eligible.
 *
 *   npm run spot-check            # default sample
 *   npm run spot-check -- all     # every model/storage with market data
 */
import { calculateQuote } from "../lib/pricing/engine";
import { DEFECTS, REPAIR_RULES, RULE_SET_V2 } from "../data/pricing-defaults";
import { SWAPPA_SALE_BY_STORAGE } from "../data/market-2026-11-03";
import { MODELS } from "../data/catalog";
import { roundToX9Cents } from "../lib/retail/pricing";

const SAMPLE: [string, number, string[]?][] = [
  ["iphone-17-pro-max", 256], ["iphone-16-pro", 128], ["iphone-15-pro-max", 256], ["iphone-15", 128],
  ["iphone-15", 128, ["FRONT_GLASS_CRACKED_DISPLAY_OK"]], ["iphone-14-pro", 128], ["iphone-13", 128],
  ["iphone-12-mini", 64], ["iphone-11", 64],
];

const all = process.argv[2] === "all";
const picks: [string, number, string[]?][] = all
  ? Object.entries(SWAPPA_SALE_BY_STORAGE).flatMap(([slug, rows]) => rows.map(([gb]) => [slug, gb] as [string, number]))
  : SAMPLE;

const $ = (c: number | null) => (c === null ? "—" : `$${c / 100}`);
console.log("| Phone | Swappa avg sale | Mail-in | Drop-off | Courier | Our retail |");
console.log("|---|---|---|---|---|---|");
for (const [slug, gb, defects = []] of picks) {
  const m = MODELS.find((x) => x.slug === slug)!;
  const mkt = SWAPPA_SALE_BY_STORAGE[slug].find((r) => r[0] === gb)![1];
  const r = calculateQuote(
    { modelId: slug, storageGb: gb, colorName: m.colors[0], originalCarrier: "UNLOCKED", lockStatus: "UNLOCKED", financing: "PAID_OFF", battery: "100", condition: "GREAT", defects, sameDayEligible: true },
    {
      ruleSetVersion: 2, params: RULE_SET_V2, defects: DEFECTS,
      repairRules: REPAIR_RULES.map((x) => ({ ...x, modelId: null, validated: false })),
      model: { id: slug, name: m.name, quotingEnabled: true },
      storages: m.storage.map((s) => ({ gb: s.gb, launchMsrpCents: s.launchMsrpUsd ? s.launchMsrpUsd * 100 : null })),
      resaleBases: [{ amountCents: mkt * 100, storageGb: gb, approved: true, sourceLabel: "Swappa" }],
      requireApprovedBasis: true,
    }
  );
  const label = `${m.name} ${gb >= 1024 ? gb / 1024 + "TB" : gb + "GB"}${defects.length ? " — cracked glass, display OK" : ""}`;
  if (r.status !== "OK") console.log(`| ${label} | $${mkt} | ${r.status} | | | ${$(roundToX9Cents(mkt * 100))} |`);
  else console.log(`| ${label} | $${mkt} | ${$(r.standardOfferCents)} | ${$(r.dropoffOfferCents)} | ${$(r.courierOfferCents)} | ${$(roundToX9Cents(mkt * 100))} |`);
}
