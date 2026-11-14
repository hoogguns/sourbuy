import { defineConfig } from "@playwright/test";
import { STORE_ORIGIN, STORE_SECRET } from "./e2e/store-env";
import { E2E_HELPER_SECRET } from "./e2e/helper-env";
import { E2E_SHIPPO_TOKEN, MOCK_SHIPPO_ORIGIN, MOCK_SHIPPO_PORT } from "./e2e/shippo-env";
import { E2E_PAYPAL_CLIENT_ID, E2E_PAYPAL_SECRET, E2E_PAYPAL_WEBHOOK_ID, MOCK_PAYPAL_ORIGIN, MOCK_PAYPAL_PORT } from "./e2e/paypal-env";

/**
 * Mobile-first end-to-end tests. Every project is Chromium with a phone viewport, touch and a phone
 * user agent — one browser download instead of three, and it still catches what matters most here:
 * layout overflow, tap targets that don't respond, and a journey that doesn't finish.
 */
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const phone = (width: number, height: number) => ({
  browserName: "chromium" as const,
  viewport: { width, height },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  userAgent: IPHONE_UA,
});

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        // A fake Shippo (e2e/mock-shippo.mjs), so mail-in labels and USPS tracking are tested for real
        // without ever reaching Shippo or USPS.
        {
          command: `node e2e/mock-shippo.mjs ${MOCK_SHIPPO_PORT}`,
          url: `${MOCK_SHIPPO_ORIGIN}/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
        // A fake PayPal (e2e/mock-paypal.mjs) for seller payouts and their webhooks (e2e/payouts.spec.ts).
        {
          command: `node e2e/mock-paypal.mjs ${MOCK_PAYPAL_PORT}`,
          url: `${MOCK_PAYPAL_ORIGIN}/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
        {
          command: "npm run start",
          url: "http://localhost:3000/api/health",
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          // Helper keys on, with a test-only secret (e2e/helper.spec.ts mints keys with the same one).
          // Shipping on, pointed at the fake Shippo (e2e/shipping.spec.ts). Payouts on, pointed at the fake PayPal.
          env: {
            HELPER_KEY_SECRET: E2E_HELPER_SECRET, SHIPPO_API_TOKEN: E2E_SHIPPO_TOKEN, SHIPPO_API_BASE: MOCK_SHIPPO_ORIGIN,
            PAYPAL_CLIENT_ID: E2E_PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET: E2E_PAYPAL_SECRET, PAYPAL_WEBHOOK_ID: E2E_PAYPAL_WEBHOOK_ID, PAYPAL_API_BASE: MOCK_PAYPAL_ORIGIN,
          },
        },
        // A second copy started the way the Lightsail service starts it (bound to 127.0.0.1), with the
        // hidden store switched on. e2e/store.spec.ts talks to this one.
        {
          command: "npx next start -p 3001 -H 127.0.0.1",
          url: `${STORE_ORIGIN}/api/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: { RETAIL_PATH: STORE_SECRET },
        },
      ],
  projects: [
    { name: "320", use: phone(320, 568) },
    { name: "375", use: phone(375, 667) },
    { name: "390", use: phone(390, 844) },
    { name: "430", use: phone(430, 932) },
    { name: "768", testMatch: /layout\.spec\.ts/, use: { browserName: "chromium", viewport: { width: 768, height: 1024 } } },
    { name: "1440", testMatch: /layout\.spec\.ts/, use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
  ],
});
