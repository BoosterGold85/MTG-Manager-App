import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { readState, writeState } from "./workspaceHelpers";
import { legacyFixture } from "../legacyFixture";
import { emptyCollection } from "../../src/models/collection";

// Synthetic data only, in an isolated browser context. Uses the real recovery panel in the error state.
const valid = () => ({ ...structuredClone(legacyFixture().state), revision: 4 });

async function exportBackup(page: Page) {
  await page.getByRole("button", { name: "Manage Collection", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup", exact: true }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  await page.keyboard.press("Escape");
  return Buffer.concat(chunks).toString();
}

// Writes an arbitrary raw value to the stored record (bypasses app validation, as corruption would).
async function writeRaw(page: Page, value: unknown) {
  await page.evaluate(async (v) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("mtg-manager-collection", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("state");
      request.onsuccess = () => {
        const db = request.result; const tx = db.transaction("state", "readwrite");
        tx.objectStore("state").put(v, "collection");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, value as never);
}

async function openPanel(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "newer version" })).toBeVisible();
}

test("confirmed corruption: preserve, acknowledge, check backup, type the phrase, replace, reload and see the restored binder", async ({ page }, info) => {
  const good = valid();
  await page.goto("/");
  await writeState(page, good);
  await page.reload();
  const backupText = await exportBackup(page);
  const backupPath = info.outputPath("valid-backup.json");
  writeFileSync(backupPath, backupText);
  const backup = JSON.parse(backupText).collection;

  const damaged = valid();
  damaged.revision = 6;
  (damaged.items[0] as unknown as { quantityOwned: number }).quantityOwned = -1;
  await writeRaw(page, damaged);
  await page.reload();
  await expect(page.getByRole("heading", { name: "The binder couldn’t open" })).toBeVisible();

  // Sentinels outside the collection store must survive recovery unchanged.
  await page.evaluate(() => localStorage.setItem("mtg-evidence-sentinel", "unrelated"));
  await expect(page.getByRole("heading", { name: "Recover stored data", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace damaged data", exact: true })).toBeDisabled();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Preserve damaged data", exact: true }).click();
  const preservedFile = await download;
  const preservedPath = info.outputPath("preserved-damaged-record.json");
  await preservedFile.saveAs(preservedPath);
  const preserved = JSON.parse(readFileSync(preservedPath, "utf8"));
  expect(preserved.format).toBe("mtg-manager-damaged-record");
  expect(preserved.canonical).toContain('{"n":"-1"}'); // the damaged quantity is preserved exactly

  await page.getByRole("checkbox", { name: /I have saved the preserved damaged-record file/ }).check();
  await page.getByLabel("Backup file").setInputFiles(backupPath);
  const preview = page.getByLabel("Replacement preview");
  await expect(preview).toContainText("valid-backup.json");
  await expect(preview).toContainText("Will restore:");
  await expect(preview).toContainText("replaces the unreadable stored data");
  await expect(page.getByRole("button", { name: "Replace damaged data", exact: true })).toBeDisabled();
  await page.getByRole("textbox", { name: "Typed confirmation" }).fill("replace damaged data");
  await expect(page.getByRole("button", { name: "Replace damaged data", exact: true })).toBeDisabled();
  await page.getByRole("textbox", { name: "Typed confirmation" }).fill("REPLACE DAMAGED DATA");
  await page.getByRole("button", { name: "Replace damaged data", exact: true }).click();
  await expect(page.getByText("Recovered.", { exact: false })).toBeVisible();

  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Reload and check my binder", exact: true }).click();
  await reloaded;
  await expect(page.locator(".sample-label")).toHaveText("YOUR COLLECTION");
  const stored = await readState(page);
  expect({ ...stored, revision: 0 }).toEqual({ ...backup, revision: 0 });
  expect(stored.revision).toBe(damaged.revision + 1);
  expect(await page.evaluate(() => localStorage.getItem("mtg-evidence-sentinel"))).toBe("unrelated");
});

test("a newer schema version is not corruption: no preservation or replacement is offered", async ({ page }) => {
  await page.goto("/");
  await writeRaw(page, { ...valid(), schemaVersion: 2 });
  await openPanel(page);
  await expect(page.getByRole("button", { name: "Preserve damaged data", exact: true })).toHaveCount(0);
});

test("a temporary storage access failure is not corruption: the panel offers retry only", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("mtg-test-idb-fail") === "1") {
      const original = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function () { throw new DOMException("Simulated blocked storage", "UnknownError"); };
      void original;
    }
  });
  await page.goto("/");
  await writeState(page, valid());
  await page.evaluate(() => localStorage.setItem("mtg-test-idb-fail", "1"));
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "Browser storage is unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Preserve damaged data", exact: true })).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("mtg-test-idb-fail"));
});

test("a value that cannot be preserved exactly refuses recovery and offers no replacement", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open("mtg-manager-collection", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("state");
    req.onsuccess = () => {
      const db = req.result; const tx = db.transaction("state", "readwrite");
      const value: Record<string, unknown> = { schemaVersion: 1, revision: 2, items: [{ id: "x", scryfallId: "x", setCode: "x", collectorNumber: "1", finish: "nonfoil", language: "en", condition: "nm", binderName: "b", binderType: "t", quantityOwned: -1, quantityAssigned: 0, quantityUnassigned: -1, sourceRows: [] }], metadata: {}, nameMatches: {}, unresolved: [], lastImport: null, bad: new Date(0) };
      tx.objectStore("state").put(value, "collection");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recover stored data", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preserve damaged data", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "cannot be preserved exactly" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /I have saved the preserved damaged-record file/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Replace damaged data", exact: true })).toBeDisabled();
});

test("a damaged record that changes after preservation is not replaced", async ({ page }, info) => {
  const good = valid();
  await page.goto("/");
  await writeState(page, good);
  await page.reload();
  const backupPath = info.outputPath("stale-backup.json");
  writeFileSync(backupPath, await exportBackup(page));

  const damaged = valid();
  damaged.revision = 3;
  (damaged.items[0] as unknown as { quantityOwned: number }).quantityOwned = -1;
  await writeRaw(page, damaged);
  await page.reload();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Preserve damaged data", exact: true }).click();
  await download;
  await page.getByRole("checkbox", { name: /I have saved the preserved damaged-record file/ }).check();
  await page.getByLabel("Backup file").setInputFiles(backupPath);
  await expect(page.getByLabel("Replacement preview")).toBeVisible();

  // The damaged value changes after it was preserved.
  const changed = { ...damaged, revision: 4, items: [{ ...(damaged.items[0] as object), quantityOwned: -7 }] };
  await writeRaw(page, changed);
  await page.getByRole("textbox", { name: "Typed confirmation" }).fill("REPLACE DAMAGED DATA");
  await page.getByRole("button", { name: "Replace damaged data", exact: true }).click();
  await expect(page.getByText("changed after it was preserved", { exact: false })).toBeVisible();
  expect(await readState(page)).toMatchObject({ revision: 4 });
});

test("an empty stored collection is not corruption", async ({ page }) => {
  await page.goto("/");
  await writeState(page, { ...emptyCollection(), revision: 1 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "The binder couldn’t open" })).toHaveCount(0);
});
