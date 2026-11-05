import { expect, test } from "@playwright/test";
import { dismissConsent, expectNoHorizontalScroll } from "./helpers";

const PAGES = [
  "/", "/sell", "/how-we-price-damage", "/condition-guide", "/same-day-utah", "/faq",
  "/sell-my-iphone", "/sell-cracked-iphone", "/iphone-buyback", "/how-we-calculate-offers", "/broken-iphone-value",
  "/battery-health-resale-value", "/sell-iphone-ogden", "/sell-iphone-salt-lake-city", "/sell-iphone-provo",
  "/sell-iphone-logan", "/sell-iphone-tooele",
];

for (const path of PAGES) {
  test(`no sideways scrolling on ${path}`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await dismissConsent(page);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
}

test("primary buttons are at least 44px tall", async ({ page }) => {
  await page.goto("/");
  await dismissConsent(page);
  const sizes = await page.locator("a.tap, button.tap").evaluateAll((els) =>
    els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => ({ h: e.getBoundingClientRect().height, t: (e.textContent ?? "").trim().slice(0, 40) }))
  );
  const small = sizes.filter((s) => s.h > 0 && s.h < 43.5);
  expect(small, JSON.stringify(small)).toEqual([]);
});
