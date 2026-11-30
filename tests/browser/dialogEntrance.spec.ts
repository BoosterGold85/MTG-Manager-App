import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seed } from "./workspaceHelpers";
import { legacyFixture } from "../legacyFixture";

// Regression for the dialog entrance animation (Phase 1B): dialogs must not fade text in while axe samples it.
async function openAddCard(page: import("@playwright/test").Page) {
  const f = legacyFixture();
  await seed(page, f.state, f.deck.name, "Cards");
  await page.getByRole("button", { name: "Add Card", exact: true }).click();
}

test("the add-card dialog has no color-contrast violations at first paint", async ({ page }) => {
  await openAddCard(page);
  // No waiting: the check runs while the entrance would have been in progress.
  const result = await new AxeBuilder({ page }).withRules(["color-contrast"]).include("dialog[open]").analyze();
  expect(result.violations).toEqual([]);
});

test("focus enters the dialog and returns to the trigger after Escape", async ({ page }) => {
  await openAddCard(page);
  await expect(page.getByRole("button", { name: "Close dialog", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add Card", exact: true })).toBeFocused();
});

test("reduced motion removes the dialog entrance animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAddCard(page);
  const running = await page.evaluate(() => document.querySelector("dialog[open]")?.getAnimations().length ?? -1);
  expect(running).toBe(0);
});
