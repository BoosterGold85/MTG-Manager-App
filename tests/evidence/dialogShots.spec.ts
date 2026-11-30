import { test } from "@playwright/test";
import { seed } from "../browser/workspaceHelpers";
import { legacyFixture } from "../legacyFixture";

// Phase 1B evidence: add-card dialog at 390 px, captured immediately after opening (entrance in progress)
// and after it settles. Run once per build with SHOT_LABEL set to "before" or "after".
test("add-card dialog at 390px", async ({ page }) => {
  const label = process.env.SHOT_LABEL || "unlabelled";
  await page.setViewportSize({ width: 390, height: 844 });
  const f = legacyFixture();
  await seed(page, f.state, f.deck.name, "Cards");
  await page.getByRole("button", { name: "Add Card", exact: true }).click();
  await page.screenshot({ path: `${process.env.SHOT_OUT}/${label}-add-card-immediate.png` });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${process.env.SHOT_OUT}/${label}-add-card-settled.png` });
});
