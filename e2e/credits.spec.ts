import { expect, test, type Page } from "@playwright/test";
import { expectNoHorizontalScroll } from "./helpers";

/**
 * The "From the Guides" credits roll (components/GuideCredits.tsx). WordPress doesn't run in CI, so its REST
 * feed and a guide page are faked here: eight posts, of which the newest must never roll.
 */
const TITLES = ["Should you fix a cracked Samsung S24 Ultra before selling", "Battery at 84%? What that number really costs you", "Wipe it before you sell it",
  "The free iPhone isn't free", "Selling a phone in Logan", "Is the Pro tax worth paying twice?", "What Face ID failure does to an offer", "Newest post, never rolls"];

async function fakeWordPress(page: Page, origin: string, up = true) {
  const posts = TITLES.map((t, i) => ({
    id: 500 + i, date: `2026-11-${String(i + 1).padStart(2, "0")}T09:00:00`, link: `${origin}/selling-tech-guides/guide-${i}/`, title: { rendered: t },
    excerpt: { rendered: "<p>A cracked screen doesn&#8217;t automatically kill your phone&#8217;s resale value. Learn when fixing it makes sense.</p>" }, categories: [6],
  })).reverse();
  await page.route((u) => u.pathname === "/selling-tech-guides/" && !!u.searchParams.get("rest_route"), (r) => {
    if (!up) return r.fulfill({ status: 503, body: "{}" });
    // Tell the two requests apart by rest_route: the posts request also says "categories" (in its _fields).
    const cats = new URL(r.request().url()).searchParams.get("rest_route") === "/wp/v2/categories";
    return r.fulfill({ json: cats ? [{ id: 6, name: "Cracked &amp; Broken" }] : posts });
  });
  await page.route((u) => /^\/selling-tech-guides\/guide-\d+\/$/.test(u.pathname), (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>guide</title><h1>Guide</h1><script>document.title='star:'+sessionStorage.getItem('sb:star')</script>" }));
}

test("long page, wide screen: the roll sits in the margin, skips the newest guide, and steps aside at the footer", async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  // A desktop browser, not a phone stretched wide: the margin roll is for laptops and monitors.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await fakeWordPress(page, baseURL!);
  await page.goto(`${baseURL}/how-we-price-damage`);
  const gutter = page.locator(".sbc-gutter");
  await expect(gutter).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".sbc-break")).toBeHidden();
  const titles = await gutter.locator(".sbc-card:not([aria-hidden]) .sbc-title").allTextContents();
  expect(titles).toHaveLength(7);
  expect(titles).not.toContain("Newest post, never rolls");
  await expect(gutter.locator("mark").first()).toHaveText("doesn’t automatically kill your phone’s resale value.");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(gutter).toHaveAttribute("data-away", "true");
  await expect(page.locator(".sbc-foot")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await ctx.close();
});

test("long page, phone: a dark break partway down, and a tap sends the star to the guide", async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await fakeWordPress(page, baseURL!);
  await page.goto("/how-we-price-damage");
  const brk = page.locator(".sbc-break");
  await brk.scrollIntoViewIfNeeded();
  await expect(brk.getByText("Go on, squint.")).toBeVisible();
  await expect(brk.locator(".sbc-card").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".sbc-gutter")).toBeHidden();
  await expectNoHorizontalScroll(page);
  // Pause the roll (also proves the pause button works), then tap whichever card shows the most inside the window.
  // The roll holds the list twice so it loops without a seam; either copy takes you to the guide.
  await brk.getByRole("button", { name: "Pause the guides" }).tap();
  await expect(brk.getByRole("button", { name: "Play the guides" })).toBeVisible();
  const { spot, seen } = await brk.evaluate((el) => {
    const win = el.querySelector(".sbc-window")!.getBoundingClientRect();
    const top = win.top + 10, bottom = win.bottom - 10;
    let best: { x: number; y: number; h: number } | null = null;
    const seen: string[] = [];
    for (const a of el.querySelectorAll<HTMLElement>(".sbc-card a")) {
      const r = a.getBoundingClientRect();
      seen.push(`${Math.round(r.top)}-${Math.round(r.bottom)}`);
      const h = Math.min(r.bottom, bottom) - Math.max(r.top, top);
      if (h > 24 && (!best || h > best.h)) best = { x: r.left + r.width / 2, y: (Math.max(r.top, top) + Math.min(r.bottom, bottom)) / 2, h };
    }
    return { spot: best, seen: `window ${Math.round(win.top)}-${Math.round(win.bottom)}; cards ${seen.join(", ")}` };
  });
  expect(spot, `a card is in view (${seen})`).not.toBeNull();
  await page.touchscreen.tap(spot!.x, spot!.y);
  await expect(page.locator(".sb-star")).toHaveCount(1);
  await page.waitForURL(/\/selling-tech-guides\/guide-\d+\/$/);
  await expect(page).toHaveTitle(/^star:\d+$/); // the guide page gets the hand-off for the second half of the star
});

test("short pages get the footer roll; busy pages don't; WordPress down leaves nothing broken", async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await fakeWordPress(page, baseURL!);
  await page.goto("/contact");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".sbc-foot .sbc-card").first()).toBeVisible({ timeout: 10_000 });
  await expectNoHorizontalScroll(page);

  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1500);
  await expect(page.locator(".sbc-foot")).toHaveCount(0);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await fakeWordPress(page, baseURL!, false);
  await page.goto("/how-we-price-damage");
  await page.locator(".sbc-break").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await expect(page.locator(".sbc")).toHaveCount(0);
  await expect(page.locator(".sbc-break").getByRole("link", { name: "All guides" })).toBeVisible();
});

test("reduced motion: no rolling and no star, just the link", async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await fakeWordPress(page, baseURL!);
  await page.goto(`${baseURL}/how-we-price-damage`);
  const gutter = page.locator(".sbc-gutter");
  await expect(gutter).toBeVisible({ timeout: 10_000 });
  expect(await gutter.locator(".sbc-track").evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
  await gutter.locator(".sbc-card:not([aria-hidden]) a").first().click();
  await page.waitForURL(/\/selling-tech-guides\/guide-\d+\/$/);
  await expect(page).toHaveTitle("star:null");
  await ctx.close();
});
