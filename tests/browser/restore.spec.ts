import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { readState, writeState } from "./workspaceHelpers";
import { legacyFixture } from "../legacyFixture";
import { emptyCollection } from "../../src/models/collection";

// Synthetic collection only: every write happens in this isolated browser context.
async function openManage(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Manage Collection", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Manage Collection", exact: true }).click();
  await expect(page.getByText("Stored on this device", { exact: true })).toBeVisible();
}

async function exportBackup(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup", exact: true }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
}

function richSyntheticState() {
  const f = legacyFixture();
  const state = structuredClone(f.state);
  state.decks![0].savedCandidates = [{
    id: "restore-candidate", intent: "improve", candidateIdentity: "restore-candidate-identity",
    candidateName: "Saved Candidate", createdAt: "2026-11-01T00:00:00.000Z",
  }];
  state.decks![0].intelligenceIntent = { plan: "Synthetic restore plan", target: "casual" };
  return state;
}

const withoutRevision = (state: Record<string, unknown>) => {
  const rest = { ...state };
  delete rest.revision;
  return rest;
};

test("restore replaces the collection only after a pre-restore backup and explicit confirmation", async ({ page }, info) => {
  const state = richSyntheticState();
  await page.goto("/");
  await writeState(page, state);
  await page.reload();
  await openManage(page);

  const backupText = await exportBackup(page);
  const backupPath = info.outputPath("synthetic-backup.json");
  writeFileSync(backupPath, backupText);
  const backup = JSON.parse(backupText);
  expect(backup.applicationVersion).toBe(JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version);
  expect(backup.formatVersion).toBe(2);

  // Simulate loss with an empty stored collection and no decks. Clearing through the app is refused
  // while copies are assigned to decks (PD-002). A store that fails validation is NOT covered here:
  // the app cannot open it and Manage Collection is disabled (escalated; see the Phase 1A report).
  await page.reload();
  await writeState(page, { ...emptyCollection(), revision: state.revision + 1 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your binder is waiting" })).toBeVisible();
  await page.getByRole("button", { name: "Manage Collection", exact: true }).click();

  await page.getByLabel("Backup file").setInputFiles(backupPath);
  await expect(page.getByRole("heading", { name: "Preview", exact: true })).toBeVisible();
  const replace = page.getByRole("button", { name: "Replace with backup", exact: true });
  await expect(replace).toBeDisabled();

  // Replacement is locked until a pre-restore backup is downloaded and the user confirms.
  const safeguard = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download current backup first", exact: true }).click();
  await safeguard;
  await expect(replace).toBeDisabled();
  // A download is not proof of retention: the user must also acknowledge saving the file.
  await expect(replace).toBeDisabled();
  await page.getByRole("checkbox", { name: /I have saved the downloaded file/ }).check();
  await page.getByRole("checkbox", { name: /I understand this replaces/ }).check();
  await expect(replace).toBeEnabled();
  await page.screenshot({ path: info.outputPath("restore-preview.png") });

  await replace.click();
  const done = page.getByRole("heading", { name: "Backup restored", exact: true });
  await expect(done).toBeVisible();
  await expect(page.getByText(`This device now holds ${backup.collection.items.length} collection records`)).toBeVisible();
  await page.screenshot({ path: info.outputPath("restore-complete.png") });
  // Reload is explicit: the binder then reads the restored store through its normal startup path.
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Show my restored binder", exact: true }).click();
  await reloaded;
  await expect(page.locator(".sample-label")).toHaveText("YOUR COLLECTION");

  const restored = await readState(page);
  expect(withoutRevision(restored as unknown as Record<string, unknown>)).toEqual(withoutRevision(backup.collection));
  expect(restored.decks![0].savedCandidates).toEqual(state.decks![0].savedCandidates);
  expect(restored.decks![0].intelligenceIntent).toEqual(state.decks![0].intelligenceIntent);
  expect(restored.decks![0].assignments).toEqual(state.decks![0].assignments);
  expect(restored.items).toEqual(state.items);
});

test("invalid backup files are refused and stored data is untouched", async ({ page }, info) => {
  const state = richSyntheticState();
  await page.goto("/");
  await writeState(page, state);
  await page.reload();
  await openManage(page);

  const badPath = info.outputPath("not-a-backup.json");
  writeFileSync(badPath, "{\"application\":\"Someone else\"}");
  await page.getByLabel("Backup file").setInputFiles(badPath);
  await expect(page.getByRole("alert")).toContainText("not an MTG Manager backup");
  await expect(page.getByRole("heading", { name: "Preview", exact: true })).toHaveCount(0);

  const stored = await readState(page);
  expect(stored.items).toEqual(state.items);
  expect(stored.decks).toEqual(state.decks);
});

test("a collection change after the preview keeps restore locked until the preview is redone", async ({ page }, info) => {
  const state = richSyntheticState();
  await page.goto("/");
  await writeState(page, state);
  await page.reload();
  await openManage(page);
  const backupPath = info.outputPath("stale-backup.json");
  writeFileSync(backupPath, await exportBackup(page));

  await page.getByLabel("Backup file").setInputFiles(backupPath);
  await expect(page.getByRole("heading", { name: "Preview", exact: true })).toBeVisible();

  // Another tab saves a newer revision before the user downloads the safeguard.
  await writeState(page, { ...state, revision: state.revision + 1 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download current backup first", exact: true }).click();
  await download;
  await expect(page.getByRole("alert")).toContainText("changed after this preview");
  await page.getByRole("checkbox", { name: /I understand this replaces/ }).check();
  await expect(page.getByRole("button", { name: "Replace with backup", exact: true })).toBeDisabled();
});

async function previewBackup(page: Page, path: string) {
  await page.getByLabel("Backup file").setInputFiles(path);
  await expect(page.getByRole("heading", { name: "Preview", exact: true })).toBeVisible();
}

test("cancelling a preview before committing writes nothing", async ({ page }, info) => {
  const state = richSyntheticState();
  await page.goto("/");
  await writeState(page, state);
  await page.reload();
  await openManage(page);
  const backupPath = info.outputPath("cancel-backup.json");
  writeFileSync(backupPath, await exportBackup(page));
  const before = await readState(page);

  await previewBackup(page, backupPath);
  await page.getByRole("button", { name: "Close dialog", exact: true }).first().click();
  await expect(page.getByText("Stored on this device", { exact: true })).toHaveCount(0);

  expect(await readState(page)).toEqual(before);
});

test("the safeguard alone does not unlock replacement; saving acknowledgment is required", async ({ page }, info) => {
  const state = richSyntheticState();
  await page.goto("/");
  await writeState(page, state);
  await page.reload();
  await openManage(page);
  const backupPath = info.outputPath("ack-backup.json");
  writeFileSync(backupPath, await exportBackup(page));
  await previewBackup(page, backupPath);

  const replace = page.getByRole("button", { name: "Replace with backup", exact: true });
  const safeguard = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download current backup first", exact: true }).click();
  await safeguard;
  await page.getByRole("checkbox", { name: /I understand this replaces/ }).check();
  await expect(replace).toBeDisabled(); // Downloaded and confirmed, but not acknowledged as saved.
  await page.getByRole("checkbox", { name: /I have saved the downloaded file/ }).check();
  await expect(replace).toBeEnabled();
});

test("offline restore succeeds and a double confirmation produces exactly one revision step", async ({ page, context }, info) => {
  const state = richSyntheticState();
  await page.goto("/");
  await writeState(page, state);
  await page.reload();
  await openManage(page);
  const backupPath = info.outputPath("offline-backup.json");
  writeFileSync(backupPath, await exportBackup(page));
  await previewBackup(page, backupPath);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download current backup first", exact: true }).click();
  await download;
  await page.getByRole("checkbox", { name: /I have saved the downloaded file/ }).check();
  await page.getByRole("checkbox", { name: /I understand this replaces/ }).check();

  const revisionBefore = (await readState(page)).revision;
  await context.setOffline(true); // No network service may be needed for restoration.
  const replace = page.getByRole("button", { name: "Replace with backup", exact: true });
  await replace.dblclick();
  await expect(page.getByRole("heading", { name: "Backup restored", exact: true })).toBeVisible();
  await context.setOffline(false);

  const restored = await readState(page);
  expect(restored.revision).toBe(revisionBefore + 1);
  expect(restored.items).toEqual(state.items);
  expect(restored.decks![0].savedCandidates).toEqual(state.decks![0].savedCandidates);
});
