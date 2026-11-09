import { expect, test, type Page } from "@playwright/test";
import { expectNoHorizontalScroll } from "./helpers";

/** Scroll so the middle of the nth story beat sits on the line the page watches (58–60% down the screen). */
async function centerBeat(page: Page, n: number) {
  await page.evaluate((n) => {
    const el = document.querySelectorAll(".crack-story-beat")[n];
    const r = el.getBoundingClientRect();
    window.scrollBy(0, r.top + r.height / 2 - window.innerHeight * 0.59);
  }, n);
}

test("the glass cracks on its own once the whole phone is in view: no scrolling needed", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Oops. Still worth more than you think.")).toBeVisible();
  await expect(page.locator(".hero-phone")).toHaveAttribute("data-state", "cracking");
  expect(await page.evaluate(() => window.scrollY), "cracked without the visitor scrolling").toBe(0);

  // Once per session: back on the home page, it's already cracked rather than replaying.
  await page.reload();
  await expect(page.locator(".hero-phone")).toHaveAttribute("data-state", "cracked");
});

test("the cracked-glass story: the pinned phone follows each beat, and nothing scrolls sideways", async ({ page }, info) => {
  test.skip(info.project.name !== "390" && info.project.name !== "320", "runs on the smallest and a typical phone");
  await page.goto("/");
  const story = page.locator(".crack-story");
  for (const n of [0, 1, 2, 3]) {
    await centerBeat(page, n);
    await expect(story).toHaveAttribute("data-beat", String(n));
    await expectNoHorizontalScroll(page);
  }
  // The phone stays pinned on screen while the beats go by.
  const stage = await page.locator(".crack-story-stage").boundingBox();
  expect(stage!.y).toBeGreaterThanOrEqual(0);
  expect(stage!.y).toBeLessThan(page.viewportSize()!.height / 2);
  // Back up, and it follows backwards too.
  await centerBeat(page, 1);
  await expect(story).toHaveAttribute("data-beat", "1");
});

test("every section fades in as you reach it, and all of it ends up visible", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-fx", "on");
  const reveals = page.locator("[data-reveal]");
  // Below the fold, waiting for the visitor.
  await expect(page.locator("[data-reveal]:not([data-shown])").first()).toBeAttached();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 300) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(60);
  }
  await expect(page.locator("[data-reveal]:not([data-shown])")).toHaveCount(0);
  await page.waitForTimeout(1500); // longest transition plus its stagger delay
  const notOpaque = await reveals.evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "1").length);
  expect(notOpaque, "sections still faded out").toBe(0);
  await expectNoHorizontalScroll(page);
});

test("reduced motion: nothing is hidden or animated, and the story still reads", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-fx", "on");
  const faded = await page.locator("[data-reveal]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "1").length);
  expect(faded, "content hidden despite reduced motion").toBe(0);
  for (const t of ["They stop at the crack.", "We look under the glass.", "We price the repair, not the drama."]) {
    await expect(page.getByRole("heading", { name: t })).toBeAttached();
  }
  await expect(page.getByText("Oops. Still worth more than you think.")).toBeVisible();
});
