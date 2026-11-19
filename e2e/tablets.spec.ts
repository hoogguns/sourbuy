import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { dismissConsent, expectNoHorizontalScroll, press } from "./helpers";

/**
 * Tablets (migration 0012), end to end. No tablet is quotable until a market value for it is approved, so the test
 * first does what Brandon does in Admin → Market values: approve one for the 128GB iPad Air 11-inch (M3).
 */
test.describe.configure({ mode: "serial" });

async function startTablet(page: Page) {
  await page.goto("/sell");
  await dismissConsent(page);
  await page.getByLabel("ZIP code").fill("84401");
  await page.getByRole("button", { name: "Continue" }).click();
  await press(page.getByRole("button", { name: /^Tablet/ }));
  await press(page.getByRole("button", { name: /^Apple/ }));
  await expect(page.getByRole("heading", { name: "Which iPad?" })).toBeVisible();
  await press(page.getByRole("button", { name: /^iPad Air 11-inch \(M3\)/ }));
  await expect(page.getByRole("heading", { name: /Wi-Fi only, or Wi-Fi \+ Cellular\?/ })).toBeVisible();
}

test("tablets: a Wi-Fi iPad gets an instant offer with no carrier questions; a cracked one goes to a person", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  test.skip(!process.env.DATABASE_URL, "needs the CI database");
  test.setTimeout(180_000);
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, ssl: false, onnotice: () => {} });
  try {
    await sql`insert into app.resale_basis (model_id, storage_id, amount_cents, status, origin, approved_at)
      select dm.id, s.id, 42000, 'APPROVED', 'MANUAL', now() from app.device_models dm join app.model_storage s on s.model_id = dm.id
      where dm.slug in ('ipad-air-11-m3-wifi', 'ipad-air-11-m3-cellular') and s.capacity_gb = 128
        and not exists (select 1 from app.resale_basis b where b.storage_id = s.id and b.status = 'APPROVED')`;
  } finally {
    await sql.end();
  }

  // The public device list is cached for a minute; wait for it to pick up the newly priced iPad.
  await page.goto("/sell");
  await expect.poll(() => page.evaluate(async () => {
    const d = await (await fetch("/api/catalog", { cache: "no-store" })).json();
    return (d.models as { slug: string; category?: string; family?: string }[]).some((m) => m.slug === "ipad-air-11-m3-wifi" && m.category === "tablet" && m.family === "iPad Air 11-inch (M3)");
  }), { timeout: 90_000, intervals: [5_000] }).toBe(true);

  // Wi-Fi only: storage, color, then straight to "paid off" (no carrier, no lock).
  await startTablet(page);
  await expectNoHorizontalScroll(page);
  await press(page.getByRole("button", { name: /^Wi-Fi only/ }));
  await press(page.getByRole("button", { name: "128GB" }));
  await press(page.locator("section button[aria-pressed]").first());
  await expect(page.getByRole("heading", { name: "Is the iPad paid off?" })).toBeVisible();
  await press(page.getByRole("button", { name: "Yes, it's paid off" }));
  await press(page.getByRole("button", { name: "I'm not sure" }));
  await press(page.getByRole("button", { name: /^Great/ }));
  await expect(page.getByRole("heading", { name: "Ready for your offer?" })).toBeVisible();
  await expect(page.getByText("Wi-Fi only", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show my offer" }).click();
  await expect(page).toHaveURL(/\/quote\/[A-Za-z0-9_-]{30,}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("iPad Air 11-inch (M3) Wi-Fi");
  await expect(page.getByText("Standard mail-in").first()).toBeVisible();
  await expect(page.getByText(/^\$\d/).first()).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Cellular asks about the carrier. Cracked glass on a tablet isn't priced with phone repair costs: a person looks.
  await page.context().clearCookies();
  await startTablet(page);
  await press(page.getByRole("button", { name: /^Wi-Fi \+ Cellular/ }));
  await press(page.getByRole("button", { name: "128GB" }));
  await press(page.locator("section button[aria-pressed]").first());
  await expect(page.getByRole("heading", { name: "Which carrier did it come from?" })).toBeVisible();
  await press(page.getByRole("button", { name: /^Bought unlocked/ }));
  await press(page.getByRole("button", { name: "Yes, it's paid off" }));
  await press(page.getByRole("button", { name: "90–93%" }));
  await press(page.getByRole("button", { name: /My iPad is in great shape… except for one little thing/ }));
  const crack = page.getByRole("checkbox", { name: /Cracked screen glass/ });
  await crack.scrollIntoViewIfNeeded();
  await crack.check();
  for (const q of [/normal, clear image/, /touch work everywhere/]) {
    await page.getByRole("group", { name: q }).getByRole("button", { name: "Yes", exact: true }).click();
  }
  await page.getByRole("group", { name: /colored lines/ }).getByRole("button", { name: "No", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Ready for your offer?" })).toBeVisible();
  await page.getByRole("button", { name: "Show my offer" }).click();
  await expect(page).toHaveURL(/\/quote\//);
  await expect(page.getByText("This one needs a human.")).toBeVisible();
  await expect(page.getByText(/haven.t priced the repair/)).toBeVisible();
  await expectNoHorizontalScroll(page);
});
