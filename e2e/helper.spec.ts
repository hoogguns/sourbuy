import { expect, test } from "@playwright/test";
import { mintHelperKey } from "../lib/helper-key";
import { E2E_HELPER_SECRET } from "./helper-env";
import { dismissConsent } from "./helpers";

/**
 * Helper keys against a real server (started with E2E_HELPER_SECRET in playwright.config.ts). Requests carry a
 * made-up X-Forwarded-For, the way Caddy sends real visitors, so the limits genuinely apply to them.
 */
const ip = () => `192.0.2.${Math.floor(Math.random() * 250) + 1}`;
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

test.describe.configure({ mode: "serial" });

test("a helper key skips the quote caps and the scripting-tool block; a forged one doesn't", async ({ request, baseURL }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  const { key } = mintHelperKey(E2E_HELPER_SECRET, 1);
  const helper = { "x-forwarded-for": ip(), "user-agent": IPHONE_UA, origin: baseURL!, "x-sourbuy-key": key };
  // Well past the 7-in-10-minutes cap: never refused.
  for (let i = 1; i <= 10; i++) expect((await request.post("/api/quote", { headers: helper, data: {} })).status(), `quote ${i}`).toBe(400);

  const script = { "x-forwarded-for": ip(), "user-agent": "python-requests/2.32.3" };
  expect((await request.get("/api/catalog", { headers: { ...script, "x-sourbuy-key": key } })).status()).toBe(200);
  const forged = key.slice(0, -1) + (key.endsWith("A") ? "B" : "A");
  expect((await request.get("/api/catalog", { headers: { ...script, "x-sourbuy-key": forged } })).status()).toBe(403);
  expect((await request.get("/api/catalog", { headers: script })).status()).toBe(403);
});

test("a browser can store a helper key at /helper, and forget it", async ({ page }, info) => {
  test.skip(info.project.name !== "390", "runs once");
  await page.goto("/helper");
  await dismissConsent(page);
  await page.getByLabel("Helper key").fill("sbk_00000000_99999_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  await page.getByRole("button", { name: "Use this key" }).click();
  await expect(page.getByText("That key didn’t work")).toBeVisible();

  const { key } = mintHelperKey(E2E_HELPER_SECRET, 1);
  await page.getByLabel("Helper key").fill(key);
  await page.getByRole("button", { name: "Use this key" }).click();
  await expect(page.getByText("Done. This browser is set.")).toBeVisible();
  await expect(page.getByText("This browser has a helper key until")).toBeVisible();
  const cookie = (await page.context().cookies()).find((c) => c.name === "sb_helper");
  expect(cookie?.httpOnly, "page scripts can't read the key").toBe(true);

  await page.getByRole("button", { name: "Forget it on this browser" }).click();
  await expect(page.getByText("This browser no longer has a helper key.")).toBeVisible();
  expect((await page.context().cookies()).some((c) => c.name === "sb_helper" && c.value)).toBe(false);
});
