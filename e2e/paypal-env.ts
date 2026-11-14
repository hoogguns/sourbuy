/** Shared by playwright.config.ts and e2e/payouts.spec.ts. Test-only values: they only ever talk to e2e/mock-paypal.mjs. */
export const MOCK_PAYPAL_PORT = 3998;
export const MOCK_PAYPAL_ORIGIN = `http://127.0.0.1:${MOCK_PAYPAL_PORT}`;
export const E2E_PAYPAL_CLIENT_ID = "e2e-client-id-not-real";
export const E2E_PAYPAL_SECRET = "e2e-client-secret-not-real";
export const E2E_PAYPAL_WEBHOOK_ID = "WH-E2E-NOT-REAL";
/** The fake PayPal says a webhook is genuine only when it carries this signature. */
export const E2E_GOOD_SIG = "e2e-good-signature";
