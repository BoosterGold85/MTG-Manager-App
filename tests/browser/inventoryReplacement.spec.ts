import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { exportCsv, solRow, sol, forest, fixtureRow } from "../importFixtures";

async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator(".card-tile").first()).toBeVisible();
}

async function open(page: Page) {
  await page.locator(".import-button").click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Import Collection", exact: true }),
  ).toBeVisible();
  return dialog;
}

async function upload(page: Page, csv: string) {
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "ManaBox.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(
    page.getByRole("dialog").getByText("REVIEW BEFORE SAVING", { exact: true }),
  ).toBeVisible();
}

test("replace mode previews removals, offers a backup, and saves only after confirmation", async ({
  page,
}) => {
  await start(page);

  // Start from a merge import containing Sol Ring and Forest.
  let dialog = await open(page);
  await upload(page, exportCsv([solRow(2), fixtureRow(forest, 5)]));
  await page.getByRole("button", { name: "Confirm import", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Collection imported", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Return to binder" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  // Replace with a file that no longer lists Sol Ring.
  dialog = await open(page);
  await dialog.getByLabel(/Replace whole collection/).check();
  await upload(page, exportCsv([fixtureRow(forest, 5)]));
  await expect(dialog.getByText("1 record(s) will be removed.")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Replace collection", exact: true }),
  ).toBeVisible();

  // The backup is offered before anything is saved, and downloads a restorable file.
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download backup first" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("mtg-manager-collection-backup.json");

  // Confirming saves the replacement.
  await dialog.getByRole("button", { name: "Replace collection", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Collection imported", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Return to binder" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.locator(".card-tile", { hasText: sol.name })).toHaveCount(0);
  await expect(page.locator(".card-tile", { hasText: forest.name }).first()).toBeVisible();
});
