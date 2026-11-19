/** Shared by playwright.config.ts and e2e/shipping.spec.ts. Test-only values: they only ever talk to e2e/mock-shippo.mjs. */
export const MOCK_SHIPPO_PORT = 3999;
export const MOCK_SHIPPO_ORIGIN = `http://127.0.0.1:${MOCK_SHIPPO_PORT}`;
export const E2E_SHIPPO_TOKEN = "shippo_test_e2eonlynotarealtoken0123456789";
