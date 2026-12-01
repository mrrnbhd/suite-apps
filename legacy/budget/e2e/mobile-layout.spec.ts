import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { _electron as electron, expect, test } from "@playwright/test";

/**
 * The phone widths the shell has to survive.
 *
 * Below 768px Budget asks the shared shell for no navigation: the 236px rail is a desktop
 * column, so a phone spends its width on the register and the bottom bar carries Plan,
 * Accounts, Reports and Tools. Tablet widths get the shell's drawer instead; the pack's own
 * tests cover that arrangement, so this spec stays the phone's proof.
 */
const PHONE_WIDTHS = [360, 390, 430] as const;

async function openBudget() {
  const userData = await mkdtemp(join(tmpdir(), "suite-budget-mobile-"));
  const app = await electron.launch({
    args: [process.cwd(), "--no-sandbox"],
    env: {
      ...process.env,
      SUITE_BUDGET_USER_DATA: userData,
      SUITE_BUDGET_LIBRARY: join(userData, "documents"),
      ELECTRON_DISABLE_SECURITY_WARNINGS: "1",
    },
  });
  const page = await app.firstWindow();
  await page.getByRole("button", { name: "New budget" }).click();
  await page.getByLabel("Budget name").fill("Mobile Budget");
  await page.getByLabel("Starting balance").fill("1000");
  await page.getByRole("button", { name: "Create budget" }).click();
  await expect(page.getByText("Ready to Assign").first()).toBeVisible();
  return { app, page };
}

async function horizontalOverflow(page: import("@playwright/test").Page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

for (const width of PHONE_WIDTHS) {
  test(`keeps the bar and the register inside ${width}px`, async () => {
    const { app, page } = await openBudget();
    await page.setViewportSize({ width, height: 780 });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);

    // The rail is a desktop column, so it is not drawn here; the bottom bar is the phone's
    // navigation and the bar keeps Add transaction's control.
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add transaction" })).toBeVisible();

    const overflow = await horizontalOverflow(page);
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    // The bar still navigates at this width.
    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("button", { name: "Accounts" })
      .click();
    await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();

    const afterNavigation = await horizontalOverflow(page);
    expect(afterNavigation.scrollWidth).toBeLessThanOrEqual(afterNavigation.clientWidth);

    await app.close();
  });
}
