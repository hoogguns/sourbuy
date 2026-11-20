import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { randomBytes } from "node:crypto";

/**
 * "Fresh offers" on the home page, against the CI database: real quotes show (device and offer only), a repeated
 * quote shows once, and hidden quotes, unpriced ones and anything under 10 minutes old stay out.
 */
test("Fresh offers: device and offer only, never the person; hidden and brand-new quotes stay out", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  test.skip(!process.env.DATABASE_URL, "needs the CI database");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, ssl: false, onnotice: () => {} });
  const tag = randomBytes(4).toString("hex");
  const color = (c: string) => `E2E ${c} ${tag}`;
  const quote = (n: string, mins: number, inputs: Record<string, unknown>, offer: number | null, hide = false) => sql`
    insert into app.quotes (quote_number, access_token_hash, status, inputs, snapshot, standard_offer_cents, zip, created_at, expires_at, hide_from_feed)
    values (${`Q-FEED-${tag}-${n}`}, ${randomBytes(32).toString("hex")}, ${offer ? "OFFERED" : "MANUAL_REVIEW"},
      ${sql.json({ storageGb: 256, condition: "GREAT", battery: "90_93", lockStatus: "UNLOCKED", originalCarrier: "VERIZON", zip: "84401", financing: "FINANCED", defects: [], ...inputs })},
      ${sql.json({ result: { status: offer ? "OK" : "MANUAL_REVIEW" } })}, ${offer}, '84401',
      now() - make_interval(mins => ${mins}), now() + interval '7 days', ${hide})`;
  try {
    await quote("a", 90, { model: "iPhone 16 Pro", color: color("Shown"), defects: ["FRONT_GLASS_CRACKED_DISPLAY_OK"] }, 54800);
    await quote("b", 60, { model: "iPhone 16 Pro", color: color("Shown"), defects: ["FRONT_GLASS_CRACKED_DISPLAY_OK"] }, 54800); // asked again
    await quote("c", 120, { model: "iPhone 15", color: color("Second"), originalCarrier: "UNLOCKED" }, 30400);
    await quote("d", 180, { model: "Galaxy Tab S11 Wi-Fi", color: color("Third"), originalCarrier: "UNLOCKED" }, 39400);
    await quote("e", 60, { model: "iPhone 14", color: color("Hidden") }, 20000, true);
    await quote("f", 2, { model: "iPhone 14", color: color("TooNew") }, 20000);
    await quote("g", 60, { model: "iPhone 14", color: color("NoOffer") }, null);

    await page.goto("/");
    const body = await page.evaluate(async () => (await fetch("/api/recent-quotes", { cache: "no-store" })).text());
    const mine = (JSON.parse(body).offers as Record<string, unknown>[]).filter((o) => String(o.color).includes(tag));
    expect(mine.map((o) => o.color)).toEqual([color("Shown"), color("Second"), color("Third")]); // newest first, the repeat once
    for (const o of mine) expect(Object.keys(o).sort()).toEqual(["ago", "battery", "carrier", "color", "condition", "damage", "model", "offerCents", "storage"]);
    expect(mine[0]).toMatchObject({ model: "iPhone 16 Pro", storage: "256GB", condition: "Great", battery: "Battery 90–93%", carrier: "Verizon, unlocked", offerCents: 54800, ago: "1 hour ago" });
    expect((mine[0].damage as string[]).length).toBe(1);
    expect(mine[2].carrier, "Wi-Fi tablets have no carrier").toBeNull();
    for (const leak of ["84401", "FINANCED", "Q-FEED", "OFFERED", "created_at"]) expect(body, `the public list mentions ${leak}`).not.toContain(leak);

    // On the home page: the receipts roll (it loads as you scroll towards it), with a working pause button.
    const heading = page.getByRole("heading", { name: "What phones are getting right now" });
    for (let i = 0; i < 40 && !(await heading.count()); i++) {
      await page.evaluate(() => window.scrollBy(0, 600));
      await page.waitForTimeout(150);
    }
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeVisible();
    const band = page.getByRole("region", { name: "Recent offers" });
    await expect(band.getByText(color("Shown")).first()).toBeAttached();
    await expect(band.getByText(color("Hidden"))).toHaveCount(0);
    await expect(band.getByText(color("TooNew"))).toHaveCount(0);
    const pause = page.getByRole("button", { name: "Pause the offers" });
    await pause.click();
    await expect(page.getByRole("button", { name: "Play the offers" })).toHaveAttribute("aria-pressed", "true");
  } finally {
    await sql`delete from app.quotes where quote_number like ${`Q-FEED-${tag}-%`}`;
    await sql.end();
  }
});
