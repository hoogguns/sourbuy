import { expect, test, type Page } from "@playwright/test";
import { dismissConsent, expectNoHorizontalScroll } from "./helpers";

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

// ───────── Selling Tech Guides strip ─────────
// WordPress isn't running in CI, so these tests answer the strip's two requests themselves.
// Real time, not Playwright's fake clock: the strip moves on every 6 s, so the waits below are a few seconds each.
const NEXT_GUIDE = { timeout: 12_000 }; // one 6 s step, with room to spare on a slow CI machine
const FEED = [
  { id: 1, link: "http://localhost:3000/selling-tech-guides/cracked-s24/", title: { rendered: "Is a cracked S24 worth fixing&#8217;?" }, excerpt: { rendered: "<p>Short answer: usually not [&hellip;]</p>" }, categories: [6] },
  { id: 2, link: "http://localhost:3000/selling-tech-guides/wipe-it/", title: { rendered: "Wipe it before you sell it" }, excerpt: { rendered: "<p>Backups, Activation Lock and more.</p>" }, categories: [7] },
  { id: 3, link: "https://evil.example/selling-tech-guides/nope/", title: { rendered: "Off-site post" }, excerpt: { rendered: "" }, categories: [] },
  { id: 4, link: "http://localhost:3000/selling-tech-guides/logan/", title: { rendered: "Selling a phone in Logan" }, excerpt: { rendered: "" }, categories: [1] },
];
const CATS = [{ id: 1, name: "Uncategorized" }, { id: 6, name: "Cracked &amp; Broken Phones" }, { id: 7, name: "Prep &amp; Privacy" }];

async function answerGuides(page: Page, posts: unknown = FEED, status = 200) {
  await page.route((url) => url.searchParams.get("rest_route") === "/wp/v2/posts", (r) =>
    status === 200 ? r.fulfill({ json: posts }) : r.fulfill({ status, body: "error" }));
  await page.route((url) => url.searchParams.get("rest_route") === "/wp/v2/categories", (r) => r.fulfill({ json: CATS }));
}

/** Let go of the strip: mouse elsewhere, nothing focused inside it (both pause it, on purpose). */
async function leaveStrip(page: Page) {
  await page.mouse.move(1, 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

test("guides strip: one guide at a time, moves on by itself, and pause and arrows work", async ({ page }, info) => {
  test.skip(info.project.name !== "390" && info.project.name !== "320", "runs on the smallest and a typical phone");
  await answerGuides(page);
  await page.goto("/");
  await dismissConsent(page); // on a 320px phone the consent sheet covers the strip's buttons
  const strip = page.locator("#guides");
  await strip.scrollIntoViewIfNeeded();
  // Hovering holds it still (on purpose), so it can't move on while we check the first guide.
  await strip.locator('[aria-roledescription="carousel"]').hover();
  const title = strip.locator(".guide-slide[data-active] h3");

  await expect(title).toHaveText("Is a cracked S24 worth fixing’?");
  await expect(strip.locator(".guide-slide[data-active]")).toContainText("Cracked & Broken Phones");
  await expect(strip.locator(".guide-slide")).toHaveCount(3); // the off-site post is dropped
  await expect(strip.getByText("1 / 3")).toBeVisible();
  await expect(strip.getByRole("heading", { name: "Wipe it before you sell it" })).toBeHidden(); // one at a time
  await expect(strip.locator(".guide-slide[data-active]").getByRole("link", { name: /Read the guide/ })).toHaveAttribute("href", "/selling-tech-guides/cracked-s24/");
  await expectNoHorizontalScroll(page);

  await leaveStrip(page);
  await expect(title).toHaveText("Wipe it before you sell it", NEXT_GUIDE); // moved on by itself once let go

  await strip.getByRole("button", { name: "Pause guides" }).click();
  await leaveStrip(page);
  const pausedOn = await title.textContent();
  await page.waitForTimeout(7_000);
  await expect(title).toHaveText(pausedOn!); // paused stays put

  // Next and back work from wherever it paused, and wrap around.
  const order = ["Is a cracked S24 worth fixing’?", "Wipe it before you sell it", "Selling a phone in Logan"];
  const at = order.indexOf(pausedOn!);
  await strip.getByRole("button", { name: "Next guide" }).click();
  await expect(title).toHaveText(order[(at + 1) % 3]);
  await strip.getByRole("button", { name: "Next guide" }).click();
  await expect(title).toHaveText(order[(at + 2) % 3]);
  await strip.getByRole("button", { name: "Next guide" }).click();
  await expect(title).toHaveText(order[at]); // wrapped all the way round
  await strip.getByRole("button", { name: "Previous guide" }).click();
  await expect(title).toHaveText(order[(at + 2) % 3]);

  await strip.getByRole("button", { name: "Play guides" }).click();
  await leaveStrip(page);
  await expect(title).toHaveText(order[at], NEXT_GUIDE); // playing again
  await expectNoHorizontalScroll(page);
});

test("guides strip: if WordPress can't be reached, it offers a link to the guides instead", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await answerGuides(page, FEED, 500);
  await page.goto("/");
  const strip = page.locator("#guides");
  await strip.scrollIntoViewIfNeeded();
  await expect(strip.getByText("The guides didn’t load just now.")).toBeVisible();
  await expect(strip.getByRole("link", { name: "Browse the Selling Tech Guides" })).toHaveAttribute("href", "/selling-tech-guides/");
});

test("guides strip: no guides published yet says so, and reduced motion never moves on by itself", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await answerGuides(page, []);
  await page.goto("/");
  await page.locator("#guides").scrollIntoViewIfNeeded();
  await expect(page.locator("#guides").getByText("New guides are on the way.")).toBeVisible();

  await page.unrouteAll();
  await answerGuides(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const strip = page.locator("#guides");
  await strip.scrollIntoViewIfNeeded();
  await expect(strip.getByRole("button", { name: "Play guides" })).toBeVisible(); // starts paused
  await leaveStrip(page);
  await page.waitForTimeout(7_000);
  await expect(strip.locator(".guide-slide[data-active] h3")).toHaveText("Is a cracked S24 worth fixing’?");
});
