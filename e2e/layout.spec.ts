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

test("the whole hero phone is on screen the moment you land", async ({ page }) => {
  await page.goto("/");
  const box = await page.locator(".hero-phone-art").boundingBox();
  const vh = page.viewportSize()!.height;
  expect(box, "hero phone rendered").not.toBeNull();
  expect(box!.y, "phone starts below the header, not under it").toBeGreaterThanOrEqual(60);
  expect(box!.y + box!.height, `phone bottom ${Math.round(box!.y + box!.height)}px is below the ${vh}px screen`).toBeLessThanOrEqual(vh);
  expect(box!.height, "phone too small to see the crack").toBeGreaterThanOrEqual(150);
});

test("the home page is locked sideways: it can't be pushed left or right anywhere down the page", async ({ page }) => {
  await page.goto("/");
  expect(await page.locator(".home-lock").evaluate((el) => getComputedStyle(el).touchAction)).toBe("pan-y pinch-zoom");
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 400) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(160); // let the story settle on a step (the lifted glass is the widest moment)
    const x = await page.evaluate(() => { window.scrollTo(120, window.scrollY); return window.scrollX; });
    expect(x, `page moved sideways ${y}px down`).toBe(0);
  }
});

test("primary buttons are at least 44px tall", async ({ page }) => {
  await page.goto("/");
  await dismissConsent(page);
  const sizes = await page.locator("a.tap, button.tap").evaluateAll((els) =>
    els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => ({ h: e.getBoundingClientRect().height, t: (e.textContent ?? "").trim().slice(0, 40) }))
  );
  const small = sizes.filter((s) => s.h > 0 && s.h < 43.5);
  expect(small, JSON.stringify(small)).toEqual([]);
});
