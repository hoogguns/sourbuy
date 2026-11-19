import { expect, test } from "@playwright/test";
import { dismissConsent, expectNoHorizontalScroll, press, randomImei, walkWizard } from "./helpers";

test("quote → accept → tracking, start to finish", async ({ page }) => {
  await walkWizard(page, { condition: "Great" });
  await expect(page.getByRole("heading", { name: "Ready for your offer?" })).toBeVisible();
  await page.getByRole("button", { name: "Show my offer" }).click();

  await expect(page).toHaveURL(/\/quote\/[A-Za-z0-9_-]{30,}$/);
  await expect(page.getByText("Standard mail-in").first()).toBeVisible();
  await expect(page.getByText(/^\$\d/).first()).toBeVisible();
  await expectNoHorizontalScroll(page);

  // The price-challenge link looks like a button (solid border) and leads to the challenge form.
  const challenge = page.getByRole("link", { name: "The other guys offered more. Can you beat it?" });
  await expect(challenge).toBeVisible();
  await expect(challenge).toHaveAttribute("href", /\/challenge\//);
  expect(await challenge.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
  // It sits directly under "Accept this offer", nothing in between.
  const accept = page.getByRole("link", { name: "Accept this offer" });
  expect(await accept.evaluate((el) => el.nextElementSibling?.textContent?.trim())).toBe("The other guys offered more. Can you beat it?");
  const [a, c] = [await accept.boundingBox(), await challenge.boundingBox()];
  expect(c!.y - (a!.y + a!.height), "gap between Accept and the challenge link").toBeLessThanOrEqual(16);
  expect(c!.y).toBeGreaterThan(a!.y);

  await page.getByRole("link", { name: "Accept this offer" }).click();
  await expect(page.getByRole("heading", { name: /make it official/ })).toBeVisible();
  await dismissConsent(page);
  await page.locator('input[name="name"]').fill("Test Customer");
  await page.locator('input[name="email"]').fill(`e2e+${Date.now()}@example.com`);
  await page.locator('input[name="imei"]').fill(randomImei());
  await page.getByRole("button", { name: "Venmo", exact: true }).click();
  await page.locator('input[name="payoutHandle"]').fill("@sourbuy-e2e");
  // Mail-in (the default) asks where it's mailed from: that goes on the prepaid USPS label.
  await expect(page.getByRole("group", { name: "Where are you mailing it from?" })).toBeVisible();
  await page.locator('input[name="street1"]').fill("742 Evergreen Ter");
  await page.locator('input[name="city"]').fill("Ogden");
  await page.locator('select[name="state"]').selectOption("UT");
  await page.locator('input[name="zip"]').fill("84401");

  // Submitting with boxes unticked is refused, in plain English.
  await page.getByRole("button", { name: /^Accept \$/ }).click();
  // Next.js adds its own hidden role="alert" route announcer, so pick ours by its text.
  await expect(page.getByRole("alert").filter({ hasText: "tick every box" })).toBeVisible();

  for (const box of await page.locator('input[type="checkbox"][name^="a_"]').all()) await box.check();
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: /^Accept \$/ }).click();

  await expect(page).toHaveURL(/\/track\/[A-Za-z0-9_-]{30,}\?welcome=1/);
  await expect(page.getByRole("heading", { level: 1, name: "Quote accepted" })).toBeVisible();
  await expect(page.getByText(/prepaid shipping label/).first()).toBeVisible();
  await expectNoHorizontalScroll(page);

  // The same quote can't be accepted twice.
  await page.goBack();
  await page.goBack();
  await page.reload();
  await expect(page.getByText(/You.ve accepted this offer/)).toBeVisible();
});

test("cracked glass with a healthy display is priced as a glass repair", async ({ page }) => {
  await walkWizard(page, { condition: "except" });
  await expect(page.getByRole("heading", { name: /one little thing/ })).toBeVisible();
  await expectNoHorizontalScroll(page);

  const crack = page.getByRole("checkbox", { name: /Cracked screen glass/ });
  await crack.scrollIntoViewIfNeeded();
  await crack.check();
  for (const q of [/normal, clear image/, /touch work everywhere/]) {
    await page.getByRole("group", { name: q }).getByRole("button", { name: "Yes", exact: true }).click();
  }
  await page.getByRole("group", { name: /colored lines/ }).getByRole("button", { name: "No", exact: true }).click(); // exact: "No" is also inside "Not sure"

  // The diagram's region chips switch the checklist; picking the back shows back-glass options.
  await page.getByRole("tab", { name: "Back", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Cracked back glass/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Screen/ })).toContainText("Screen");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Ready for your offer?" })).toBeVisible();
  await expect(page.getByText(/except: cracked screen glass/i)).toBeVisible();
  await page.getByRole("button", { name: "Show my offer" }).click();

  await expect(page).toHaveURL(/\/quote\//);
  await expect(page.getByText(/display works normally/i).first()).toBeVisible();
});

test("screen problems without a crack need a description before continuing", async ({ page }) => {
  await walkWizard(page, { condition: "except" });
  const screen = page.getByRole("checkbox", { name: /Screen looks wrong/ });
  await screen.scrollIntoViewIfNeeded();
  await screen.check();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await press(page.getByRole("button", { name: "Lines across the screen" }));
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await dismissConsent(page);
});
