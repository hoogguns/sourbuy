import { expect, type Locator, type Page } from "@playwright/test";

/** A random IMEI with a valid Luhn check digit, so every test run gets its own phone. */
export function randomImei(): string {
  const d = [3, 5, ...Array.from({ length: 12 }, () => Math.floor(Math.random() * 10))];
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let n = d[i];
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return [...d, (10 - (sum % 10)) % 10].join("");
}

/** Say no to analytics so the consent sheet doesn't cover the wizard's buttons. */
export async function dismissConsent(page: Page) {
  // The sheet appears after hydration, so give it a moment rather than checking once.
  const reject = page.getByRole("button", { name: "Reject", exact: true });
  await reject.waitFor({ state: "visible", timeout: 4000 }).then(() => reject.click(), () => {});
}

/**
 * Activate a control the way a keyboard user would. The wizard keeps a fixed action bar at the bottom of
 * the screen; on a 320px phone it can sit over an option, and a pointer click would hit the bar instead.
 * Focus + Enter also proves every option is keyboard-reachable.
 */
export async function press(l: Locator) {
  await l.scrollIntoViewIfNeeded();
  await l.focus();
  await l.press("Enter");
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page is wider than the screen").toBeLessThanOrEqual(0);
}

/** Walk the quote wizard from the ZIP to the review screen. Returns at the review step. */
export async function walkWizard(page: Page, opts: { condition: "Great" | "except" }) {
  await page.goto("/sell");
  await dismissConsent(page);
  await page.getByLabel("ZIP code").fill("84401");
  await page.getByRole("button", { name: "Continue" }).click();
  await press(page.getByRole("button", { name: /^Phone/ }));
  await press(page.getByRole("button", { name: /^Apple/ }));
  await expect(page.getByRole("heading", { name: "Which iPhone?" })).toBeVisible();
  // First priced model in the list, whatever the catalog currently is.
  await press(page.locator("section button[aria-pressed]").first());
  await expect(page.getByRole("heading", { name: "How much storage?" })).toBeVisible();
  await press(page.locator("section button[aria-pressed]").first());
  await expect(page.getByRole("heading", { name: "What color is it?" })).toBeVisible();
  await press(page.locator("section button[aria-pressed]").first());
  await press(page.getByRole("button", { name: /^Bought unlocked/ }));
  await press(page.getByRole("button", { name: "Yes, it's paid off" }));
  await press(page.getByRole("button", { name: "90–93%" }));
  if (opts.condition === "Great") {
    await press(page.getByRole("button", { name: /^Great/ }));
  } else {
    await press(page.getByRole("button", { name: /except for one little thing/ }));
  }
}
