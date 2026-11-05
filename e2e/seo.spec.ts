import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const LANDING = [
  "sell-my-iphone", "sell-cracked-iphone", "iphone-buyback", "how-we-calculate-offers", "broken-iphone-value",
  "battery-health-resale-value", "sell-iphone-ogden", "sell-iphone-salt-lake-city", "sell-iphone-provo", "sell-iphone-logan", "sell-iphone-tooele",
];

test("every landing page has one h1, a description, a canonical URL and valid structured data", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "content check runs once");
  const titles = new Set<string>();
  for (const slug of LANDING) {
    await page.goto(`/${slug}`);
    await expect(page.locator("h1")).toHaveCount(1);
    const desc = await page.locator('meta[name="description"]').getAttribute("content");
    expect(desc && desc.length > 50, `${slug} description`).toBeTruthy();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/${slug}$`));
    for (const raw of await page.locator('script[type="application/ld+json"]').allTextContents()) JSON.parse(raw);
    const title = await page.title();
    expect(titles.has(title), `duplicate title ${title}`).toBe(false);
    titles.add(title);
    await expect(page.getByRole("navigation", { name: "Related" })).toBeVisible();
  }
});

test("sitemap lists the landing pages and old names redirect", async ({ page, request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const xml = await (await request.get("/sitemap.xml")).text();
  for (const slug of LANDING) expect(xml).toContain(`/${slug}</loc>`);
  await page.goto("/how-we-grade-phones");
  await expect(page).toHaveURL(/\/condition-guide$/);
  await page.goto("/same-day-phone-buyback-utah");
  await expect(page).toHaveURL(/\/same-day-utah$/);
});
