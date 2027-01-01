import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { writeState } from "./workspaceHelpers";
import { emptyCollection } from "../../src/models/collection";
import type { CollectionState } from "../../src/models/collection";

// Synthetic collection only. Every card and deck is invented for this test.
function syntheticState(): CollectionState {
  const state = emptyCollection() as unknown as CollectionState;
  state.revision = 1;
  const meta = (id: string, name: string, oracleId: string) => ({
    scryfallId: id, name, oracleId, typeLine: "Creature — Test", colorIdentity: ["G"], manaValue: 2, oracleText: "",
    setCode: "tst", collectorNumber: "1", legalities: { commander: "legal" }, aliases: [],
  });
  state.metadata = { "sc-commander": meta("sc-commander", "Test Commander", "oid-cmd") as never, "sc-card": meta("sc-card", "Test Card", "oid-card") as never };
  state.items = [{
    id: "item-1", scryfallId: "sc-card", setCode: "tst", collectorNumber: "1", finish: "nonfoil", language: "en", condition: "nm",
    binderName: "bulk", binderType: "", quantityOwned: 2, quantityAssigned: 1, quantityUnassigned: 1, sourceRows: [{ name: "Test Card" }],
  }] as never;
  state.decks = [{
    id: "deck-1", name: "Synthetic Deck", format: "commander",
    commanders: [{ scryfallId: "sc-commander", name: "Test Commander", cardIdentity: "oid-cmd", colorIdentity: ["G"], entryId: "deck-1:1" }],
    assignments: [{ itemId: "item-1", quantity: 1, entryId: "deck-1:2" }],
    entries: [
      { id: "deck-1:1", board: "commander", quantity: 1, name: "Test Commander", cardIdentity: "oid-cmd", scryfallId: "sc-commander" },
      { id: "deck-1:2", board: "main", quantity: 1, name: "Test Card", cardIdentity: "oid-card", scryfallId: "sc-card" },
      { id: "deck-1:3", board: "main", quantity: 1, name: "Unlinked Test Line", cardIdentity: "name:unlinked test line", unresolved: true },
    ],
    importIssues: [], source: { kind: "manabox-text", importedAt: "2027-01-01T00:00:00.000Z" },
    createdAt: "2027-01-01T00:00:00.000Z", modifiedAt: "2027-01-01T00:00:00.000Z",
  }] as never;
  return state;
}

async function openManage(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Manage Collection", exact: true }).click();
  await expect(page.getByText("Stored on this device", { exact: true })).toBeVisible();
}

async function dropFile(page: Page, text: string, name: string) {
  await page.evaluate(({ text, name }) => {
    const zone = document.querySelector(".restore-dropzone") as HTMLElement;
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: "application/json" }));
    zone.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    zone.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { text, name });
}

test("export warns about unresolved lines, and the exported file restores through a drop", async ({ page }, info) => {
  await page.goto("/");
  await writeState(page, syntheticState());
  await page.reload();
  await openManage(page);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup", exact: true }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString();
  expect(text.length).toBeGreaterThan(100);

  // Export is never blocked, and the notice says the file is structurally valid but incomplete.
  await expect(page.getByText(/structurally valid but incomplete/)).toBeVisible();
  await expect(page.getByText(/1 decklist line is unresolved/)).toBeVisible();

  // A drop onto the restore area checks the file and shows an incomplete-backup warning.
  await dropFile(page, text, "synthetic-roundtrip.json");
  await expect(page.getByRole("status").filter({ hasText: "synthetic-roundtrip.json passed the integrity check" })).toBeVisible();
  await expect(page.getByText("Incomplete backup.", { exact: false })).toBeVisible();
  await expect(page.getByText(/Unlinked Test Line/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("drop-preview.png") });
});

test("a dropped file that is not a backup is refused with a clear status and alert", async ({ page }) => {
  await openManage(page);
  await dropFile(page, "{\"not\":\"a backup\"}", "not-a-backup.json");
  await expect(page.getByRole("status").filter({ hasText: "not-a-backup.json was not restored" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "not an MTG Manager backup" })).toBeVisible();
});
