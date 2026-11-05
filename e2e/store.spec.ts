import { expect, test } from "@playwright/test";
import { STORE_ORIGIN, STORE_SECRET } from "./store-env";

/**
 * The hidden store, served by a second app server started exactly like production: bound to
 * 127.0.0.1 and reached with X-Forwarded-Proto: https, the way Caddy sends it. That combination is
 * what broke the old middleware rewrite on Lightsail (it tried to proxy to https://localhost:3000).
 */
const viaCaddy = { "x-forwarded-proto": "https", "x-forwarded-host": "sourbuy.example" };

test.describe.configure({ mode: "serial" });

test("the secret prefix serves the store, behind a production-style proxy", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  for (const path of [`/${STORE_SECRET}`, `/${STORE_SECRET}/cart`]) {
    const res = await request.get(`${STORE_ORIGIN}${path}`, { headers: viaCaddy });
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    expect(html, path).toContain("Sour Buy Store");
    expect(res.headers()["x-robots-tag"], path).toContain("noindex");
  }
});

test("the store opens in a real browser and its links work", async ({ browser }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  // (No X-Forwarded-Host here: server actions compare it with the Origin header.)
  const ctx = await browser.newContext({ baseURL: STORE_ORIGIN, extraHTTPHeaders: { "x-forwarded-proto": "https" } });
  const page = await ctx.newPage();
  await page.goto(`/${STORE_SECRET}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Cart", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${STORE_SECRET}/cart$`));
  await ctx.close();
});

test("the store can't be reached any other way", async ({ request }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  // The internal path, with and without a forged tag.
  expect((await request.get(`${STORE_ORIGIN}/store-internal`, { headers: viaCaddy })).status()).toBe(404);
  expect((await request.get(`${STORE_ORIGIN}/store-internal`, { headers: { ...viaCaddy, "x-sb-store": "1" } })).status()).toBe(404);
  // A forged tag on an ordinary path, and on a path the middleware skips.
  expect((await request.get(`${STORE_ORIGIN}/not-the-secret-prefix`, { headers: { ...viaCaddy, "x-sb-store": "1" } })).status()).toBe(404);
  expect((await request.get(`${STORE_ORIGIN}/fake.png`, { headers: { ...viaCaddy, "x-sb-store": "guess" } })).status()).toBe(404);
  // A near miss of the secret.
  expect((await request.get(`${STORE_ORIGIN}/${STORE_SECRET}x`, { headers: viaCaddy })).status()).toBe(404);
  // Ordinary pages on the same server are untouched.
  expect((await request.get(`${STORE_ORIGIN}/condition-guide`, { headers: viaCaddy })).status()).toBe(200);
});
