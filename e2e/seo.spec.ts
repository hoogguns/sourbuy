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

/** Disallow lines of the robots.txt group for a given user agent ("*" = everyone without a group of their own). */
function disallowsFor(robots: string, agent: string): string[] | null {
  for (const group of robots.split(/\n\s*\n/)) {
    const lines = group.split("\n").map((l) => l.trim());
    const agents = lines.filter((l) => /^user-agent:/i.test(l)).map((l) => l.slice(11).trim().toLowerCase());
    if (agents.includes(agent.toLowerCase())) return lines.filter((l) => /^disallow:/i.test(l)).map((l) => l.slice(9).trim()).filter(Boolean);
  }
  return null;
}

test("every page in the sitemap is live: 200, no redirect, indexable, and not blocked by robots.txt", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const xml = await (await request.get("/sitemap.xml")).text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  expect(paths.length, "sitemap entries").toBeGreaterThanOrEqual(24);
  expect(new Set(paths).size, "no duplicate sitemap entries").toBe(paths.length);
  const robots = await (await request.get("/robots.txt")).text();
  const blocked = disallowsFor(robots, "*") ?? [];
  expect(blocked, "robots.txt keeps the APIs private").toContain("/api/");
  for (const path of paths) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    expect(html, `${path} must not be noindex`).not.toMatch(/<meta name="robots" content="[^"]*noindex/);
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
    if (canonical) expect(new URL(canonical, "http://x").pathname, `${path} canonical`).toBe(path);
    expect(blocked.some((d) => path.startsWith(d)), `${path} is blocked by robots.txt`).toBe(false);
  }
});

test("robots.txt shuts out AI-training crawlers but not search engines", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const robots = await (await request.get("/robots.txt")).text();
  for (const bot of ["GPTBot", "CCBot", "Google-Extended", "ClaudeBot"]) expect(disallowsFor(robots, bot), bot).toEqual(["/"]);
  for (const bot of ["Googlebot", "Bingbot"]) expect(disallowsFor(robots, bot), `${bot} uses the general rules`).toBeNull();
  expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
});

test("the guides blog is wired in: its sitemap in robots.txt, its admin kept out, a footer link", async ({ page, request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/^Sitemap: .*\/selling-tech-guides\/sitemap_index\.xml$/m);
  const blocked = disallowsFor(robots, "*") ?? [];
  expect(blocked).toContain("/selling-tech-guides/wp-admin/");
  expect(blocked, "the blog itself stays crawlable").not.toContain("/selling-tech-guides/");
  await page.goto("/");
  const guides = page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Guides", exact: true });
  await expect(guides).toHaveAttribute("href", "/selling-tech-guides/");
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
