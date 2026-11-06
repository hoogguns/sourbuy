import { expect, test } from "@playwright/test";

/**
 * The bot guard against a real server. Requests carry X-Forwarded-For the way Caddy sends it in
 * production; each test uses its own made-up address so the counters never collide. (Requests without
 * the header, like the rest of the suite, are treated as local and never throttled.)
 */
const ip = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

test.describe.configure({ mode: "serial" });

test("a visitor hammering the site is slowed down with 429 + Retry-After, and pointed at the terms", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const headers = { "x-forwarded-for": ip(), "user-agent": IPHONE_UA };
  let throttled: Awaited<ReturnType<typeof request.get>> | null = null;
  // The burst allowance is 240; a little over that, sent quickly, must trip it.
  for (let round = 0; round < 15 && !throttled; round++) {
    const batch = await Promise.all(Array.from({ length: 20 }, () => request.get("/terms", { headers })));
    throttled = batch.find((r) => r.status() === 429) ?? null;
  }
  expect(throttled, "no 429 after 300 rapid requests").not.toBeNull();
  expect(Number(throttled!.headers()["retry-after"])).toBeGreaterThan(0);
  expect(await throttled!.text()).toContain("/terms");

  // Someone else at the same moment is unaffected.
  expect((await request.get("/terms", { headers: { "x-forwarded-for": ip(), "user-agent": IPHONE_UA } })).status()).toBe(200);
});

test("scripting tools are refused on the APIs, in JSON the wizard can show", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const res = await request.get("/api/catalog", { headers: { "x-forwarded-for": ip(), "user-agent": "python-requests/2.32.3" } });
  expect(res.status()).toBe(403);
  expect((await res.json()).error).toBeTruthy();
  // The same tool may still read public pages (search tools, link previews); it's only rate-limited there.
  expect((await request.get("/faq", { headers: { "x-forwarded-for": ip(), "user-agent": "curl/8.4.0" } })).status()).toBe(200);
  // And the deploy health check (curl, straight to the app) always gets through.
  expect((await request.get("/api/health", { headers: { "user-agent": "curl/8.4.0" } })).status()).toBe(200);
});

test("quotes are capped per address: the 8th in ten minutes is refused, someone else is unaffected", async ({ request, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const visitor = { "x-forwarded-for": ip(), "user-agent": IPHONE_UA, origin: baseURL! };
  // The caps are checked before the request is read, so empty bodies count just like real quotes.
  for (let i = 1; i <= 7; i++) expect((await request.post("/api/quote", { headers: visitor, data: {} })).status(), `quote ${i}`).toBe(400);
  const eighth = await request.post("/api/quote", { headers: visitor, data: {} });
  expect(eighth.status()).toBe(429);
  expect(Number(eighth.headers()["retry-after"])).toBeGreaterThan(0);
  expect((await eighth.json()).error).toContain("quotes");
  expect((await request.post("/api/quote", { headers: { ...visitor, "x-forwarded-for": "203.0.113.77" }, data: {} })).status()).toBe(400);
});

test("the terms spell out the no-scraping rule", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "No robots, scrapers or automated access" })).toBeVisible();
  await expect(page.getByText("train, tune or feed an AI")).toBeVisible();
});

test("the legal pages are final: no draft banner", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  for (const path of ["/terms", "/privacy"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByText(/draft for legal review|not yet reviewed by an attorney/i), path).toHaveCount(0);
  }
});
