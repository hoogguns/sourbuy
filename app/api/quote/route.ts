import { transaction } from "@/lib/db";
import { getSetting, loadPricingContext, loadTerritories, resolveDevice } from "@/lib/data";
import { calculateQuote, quoteExpiresAt } from "@/lib/pricing/engine";
import { clientIp, isSameOrigin, json, newReference, newSecret, rateLimit, sha256 } from "@/lib/security";
import { isLoopback } from "@/lib/bot-guard";
import { checkHelperKey, helperKeyFrom, helperSecret, isRevoked, type HelperKeyRecord } from "@/lib/helper-key";
import { checkEligibility } from "@/lib/territory";
import { quoteRequestSchema } from "@/lib/validation";
import { getViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * How many quotes one IP address may create. Every quote counts, even the same phone asked twice. Someone
 * selling a phone needs a few; collecting our price list takes hundreds, so these stop that cold.
 * Not counted: requests from the box itself (tests, health checks), the signed-in admin, and anyone holding
 * a helper key that hasn't been revoked (Brandon's devices, AI assistants he's invited).
 */
const QUOTE_CAPS: [bucket: string, limit: number, windowSeconds: number, message: string][] = [
  ["quote", 7, 600, "That's a lot of quotes in a few minutes. Take a breather and try again shortly."],
  ["quote-hour", 12, 3600, "That's a lot of quotes for one hour. Try again a little later."],
  ["quote-day", 15, 86400, "That's the most quotes we give out in a day. Selling several phones? Contact us and we'll price them together."],
];

/** Seconds until a fixed window (aligned like app.rate_limits, from the epoch) starts over. */
const untilWindowEnds = (windowSeconds: number) => Math.max(1, Math.ceil(windowSeconds - ((Date.now() / 1000) % windowSeconds)));

/**
 * The browser sends only what the customer declared. Every number is computed
 * here from database rules, then frozen into an immutable quote record.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  const viewer = await getViewer();
  const ip = clientIp(req);
  const helper = checkHelperKey(helperKeyFrom(req.headers), helperSecret());
  // Revoking a key takes effect here straight away (this is where the prices are).
  const trustedHelper = !!helper && !isRevoked(await getSetting<HelperKeyRecord[]>("helper_keys", []), helper.id);
  // Brandon's own quotes (signed-in admin, his devices, assistants he's given a key, tests on the box) never show in
  // "Fresh offers" on the home page: that list is for real customers' quotes only.
  const hideFromFeed = viewer.isAdmin || !!helper || isLoopback(ip);
  if (!viewer.isAdmin && !trustedHelper && ip !== "unknown" && !isLoopback(ip)) {
    for (const [bucket, limit, windowSeconds, message] of QUOTE_CAPS) {
      if (!(await rateLimit(bucket, req, limit, windowSeconds))) return json({ error: message }, 429, { "retry-after": String(untilWindowEnds(windowSeconds)) });
    }
  }

  const parsed = quoteRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Some answers look off.", issues: parsed.error.flatten().fieldErrors }, 400);
  const q = parsed.data;

  const device = await resolveDevice(q.modelSlug, q.storageGb, q.color);
  if (!device) return json({ error: "Unknown model" }, 400);

  const eligibility = checkEligibility(q.zip, await loadTerritories());
  if (!eligibility.valid) return json({ error: "Enter a valid ZIP code" }, 400);

  const loaded = await loadPricingContext(device.modelId, q.color);
  if (!loaded) return json({ error: "Pricing is temporarily unavailable." }, 503);

  const known = new Set(loaded.ctx.defects.map((d) => d.code));
  const defects = [...new Set(q.defects)].filter((d) => known.has(d));

  const result = device.skuId
    ? calculateQuote(
        {
          modelId: device.modelId, storageGb: q.storageGb, colorName: q.color, originalCarrier: q.originalCarrier,
          lockStatus: q.lockStatus, financing: q.financing, battery: q.battery, condition: q.condition, defects,
          sameDayEligible: eligibility.sameDayEligible,
        },
        loaded.ctx
      )
    : ({ status: "NO_OFFER", code: "INVALID_CONFIGURATION", reason: "That storage and color combination doesn't exist for this model.", ruleSetVersion: loaded.ctx.ruleSetVersion, lines: [], warnings: [] } as const);

  const createdAt = new Date();
  const expiresAt = quoteExpiresAt(createdAt, loaded.ctx.params.quoteValidDays);
  const token = newSecret();
  const quoteNumber = newReference("SB");
  const status = result.status === "OK" ? "OFFERED" : result.status;
  const inputs = { ...q, defects, zip: eligibility.zip, model: device.modelName, sku: device.skuCode };
  const snapshot = {
    result,
    eligibility: eligibility.sameDayEligible ? { city: eligibility.city, area: eligibility.territoryName, bookingOpen: eligibility.bookingOpen } : null,
    calculatedAt: createdAt.toISOString(),
  };

  await transaction(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into app.quotes (quote_number, access_token_hash, rule_set_id, model_id, sku_id, status, inputs, snapshot,
        standard_offer_cents, dropoff_offer_cents, courier_offer_cents, zip, same_day_eligible, created_at, expires_at, user_id, hide_from_feed)
      values (${quoteNumber}, ${sha256(token)}, ${loaded.ruleSetId}, ${device.modelId}, ${device.skuId}, ${status},
        ${tx.json(inputs as never)}, ${tx.json(snapshot as never)},
        ${result.status === "OK" ? result.standardOfferCents : null},
        ${result.status === "OK" ? result.dropoffOfferCents : null},
        ${result.status === "OK" ? result.courierOfferCents : null},
        ${eligibility.zip}, ${eligibility.sameDayEligible}, ${createdAt}, ${expiresAt}, ${viewer.userId}, ${hideFromFeed})
      returning id`;
    for (const code of defects) {
      await tx`insert into app.quote_defects (quote_id, defect_code, follow_ups) values (${row.id}, ${code}, ${tx.json((q.followUps ?? {}) as never)})`;
    }
    if (status === "MANUAL_REVIEW") {
      await tx`insert into app.admin_notifications (type, ref_id, title, preview)
        values ('MANUAL_REVIEW', ${row.id}, ${`Manual review: ${device.modelName}`}, ${`${quoteNumber} · ${result.status !== "OK" ? result.code : ""}`})`;
    }
  });

  return json({ token, quoteNumber });
}
