import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { createHash } from "node:crypto";

/**
 * Everyone is included in site usage stats by default (privacy policy, "Site usage stats and live chat").
 * Privacy choices in the footer turns it off, and turning off both parts deletes the visitor's record.
 */
test("usage stats run without a banner; Privacy choices turns them off and deletes the record", async ({ page, context }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  test.skip(!process.env.DATABASE_URL, "needs the CI database");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, ssl: false, onnotice: () => {} });
  const cookie = async (name: string) => (await context.cookies()).find((c) => c.name === name)?.value;
  try {
    await page.goto("/faq");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog"), "nothing pops up over the page").toHaveCount(0);

    // The page view starts a pseudonymous session: a random code in an httpOnly cookie, stored only as a hash.
    await expect.poll(() => cookie("sb_vid")).toBeTruthy();
    const hash = createHash("sha256").update((await cookie("sb_vid"))!).digest("hex");
    const row = async () => (await sql<{ analytics: boolean; messaging: boolean; views: number }[]>`
      select s.consent_analytics analytics, s.consent_messaging messaging,
        (select count(*)::int from app.analytics_events e where e.session_id = s.id and e.type = 'page_view') views
      from app.visitor_sessions s where s.token_hash = ${hash}`)[0];
    await expect.poll(async () => (await row())?.views ?? 0).toBeGreaterThan(0);
    expect(await row()).toMatchObject({ analytics: true, messaging: true });

    // Privacy choices, from the footer: both boxes start ticked; untick them and save.
    await page.getByRole("button", { name: "Privacy choices" }).click();
    const panel = page.getByRole("dialog", { name: "Privacy choices" });
    await expect(panel).toBeVisible();
    await expect(panel.getByLabel(/Usage stats/)).toBeChecked();
    await expect(panel.getByLabel(/message me/)).toBeChecked();
    await panel.getByLabel(/Usage stats/).uncheck();
    await panel.getByLabel(/message me/).uncheck();
    await panel.getByRole("button", { name: "Save choices" }).click();
    await expect(panel).toBeHidden();
    await expect.poll(async () => (await row()) === undefined, { message: "record deleted" }).toBe(true);
    expect(await cookie("sb_consent")).toBe("a0m0");
    expect(await cookie("sb_vid"), "usage cookie removed").toBeUndefined();

    // Browsing on records nothing new.
    await page.goto("/how-it-works");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await cookie("sb_vid"), "no new usage cookie").toBeUndefined();

    // The choice sticks: reopening the panel shows both off.
    await page.getByRole("button", { name: "Privacy choices" }).click();
    await expect(panel.getByLabel(/Usage stats/)).not.toBeChecked();
    await expect(panel.getByLabel(/message me/)).not.toBeChecked();
  } finally {
    await sql.end();
  }
});

test("the privacy policy describes the usage stats and how to turn them off", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Site usage stats and live chat" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Turning it off" })).toBeVisible();
  await expect(page.getByText(/we don't sell it/i)).toBeVisible();
  await expect(page.getByText(/Optional analytics will only run if you agree/)).toHaveCount(0);
});
