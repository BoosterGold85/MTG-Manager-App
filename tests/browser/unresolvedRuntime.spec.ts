import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { seed } from "./workspaceHelpers";
import { emptyCollection } from "../../src/models/collection";
import type { CollectionState } from "../../src/models/collection";

// Synthetic collection only. Every card and deck is invented. Unresolved lines are the explicit marker, with no printing.
function state(): CollectionState {
  const s = emptyCollection() as unknown as CollectionState;
  s.revision = 1;
  const card = (id: string, name: string, oracle: string, type: string, text: string, mv: number) => ({
    scryfallId: id, name, oracleId: oracle, typeLine: type, colorIdentity: ["G"], manaValue: mv, oracleText: text,
    setCode: "tst", collectorNumber: id.slice(-1), legalities: { commander: "legal" }, aliases: [], keywords: [], producedMana: [],
    power: "2", toughness: "2", cardFaces: undefined, rarity: "common", layout: "normal",
  });
  s.metadata = {
    "sc-cmdr": card("sc-cmdr", "Synthetic Commander", "oid-cmdr", "Legendary Creature — Test", "Whenever a creature you control dies, create a Food token.", 3) as never,
    "sc-a": card("sc-a", "Synthetic Food Maker", "oid-a", "Artifact", "When this enters, create a Food token.", 2) as never,
    "sc-b": card("sc-b", "Synthetic Food Feeder", "oid-b", "Creature — Test", "Sacrifice a Food: You gain 3 life.", 2) as never,
  } as never;
  s.items = [
    { id: "item-cmdr", scryfallId: "sc-cmdr", setCode: "tst", collectorNumber: "r", finish: "nonfoil", language: "en", condition: "nm", binderName: "bulk", binderType: "", quantityOwned: 1, quantityAssigned: 1, quantityUnassigned: 0, sourceRows: [{ name: "Synthetic Commander" }] },
    { id: "item-a", scryfallId: "sc-a", setCode: "tst", collectorNumber: "a", finish: "nonfoil", language: "en", condition: "nm", binderName: "bulk", binderType: "", quantityOwned: 2, quantityAssigned: 1, quantityUnassigned: 1, sourceRows: [{ name: "Synthetic Food Maker" }] },
    { id: "item-b", scryfallId: "sc-b", setCode: "tst", collectorNumber: "b", finish: "nonfoil", language: "en", condition: "nm", binderName: "bulk", binderType: "", quantityOwned: 1, quantityAssigned: 1, quantityUnassigned: 0, sourceRows: [{ name: "Synthetic Food Feeder" }] },
  ] as never;
  const now = "2027-01-01T00:00:00.000Z";
  s.decks = [
    { id: "deck-mixed", name: "Unresolved Mixed Deck", format: "commander",
      commanders: [{ itemId: "item-cmdr", scryfallId: "sc-cmdr", cardIdentity: "oid-cmdr", name: "Synthetic Commander", colorIdentity: ["G"], entryId: "deck-mixed:1" }],
      assignments: [{ itemId: "item-a", quantity: 1, entryId: "deck-mixed:2" }],
      entries: [
        { id: "deck-mixed:1", board: "commander", quantity: 1, name: "Synthetic Commander", cardIdentity: "oid-cmdr", scryfallId: "sc-cmdr" },
        { id: "deck-mixed:2", board: "main", quantity: 1, name: "Synthetic Food Maker", cardIdentity: "oid-a", scryfallId: "sc-a" },
        { id: "deck-mixed:3", board: "main", quantity: 1, name: "Unlinked Test Line", cardIdentity: "name:unlinked test line", unresolved: true },
      ],
      importIssues: [{ line: 3, text: "1 Unlinked Test Line", reason: "Card not recognized." }], source: { kind: "manabox-text", importedAt: now }, createdAt: now, modifiedAt: now },
    { id: "deck-cmdr", name: "Unresolved Commander Deck", format: "commander",
      commanders: [],
      assignments: [{ itemId: "item-b", quantity: 1, entryId: "deck-cmdr:2" }],
      entries: [
        { id: "deck-cmdr:1", board: "commander", quantity: 1, name: "Unlinked Commander", cardIdentity: "name:unlinked commander", unresolved: true },
        { id: "deck-cmdr:2", board: "main", quantity: 1, name: "Synthetic Food Feeder", cardIdentity: "oid-b", scryfallId: "sc-b" },
      ],
      importIssues: [], source: { kind: "manabox-text", importedAt: now }, createdAt: now, modifiedAt: now },
  ] as never;
  return s;
}

async function visitEverything(page: Page, deckName: string, errors: string[]) {
  await expect(page.getByRole("heading", { name: deckName, exact: true })).toBeVisible();
  const sections = await page.getByRole("navigation", { name: "Deck sections" }).getByRole("button").allInnerTexts();
  for (const name of sections.map(s => s.trim()).filter(Boolean)) {
    await page.getByRole("navigation", { name: "Deck sections" }).getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(300);
    const crashed = await page.getByText(/something went wrong|unexpected error|cannot read prop/i).count();
    if (crashed) errors.push(`${deckName} / ${name}: crash text visible`);
    await expect(page.getByRole("heading", { name: deckName, exact: true })).toBeVisible();
  }
  return sections;
}

test("unresolved lines do not crash deck viewing, allocation, analysis, recommendations or export", async ({ page }, info) => {
  const errors: string[] = [];
  const sectionsSeen: Record<string, string[]> = {};
  page.on("pageerror", e => errors.push(`pageerror: ${e.message}`));
  await seed(page, state(), "Unresolved Mixed Deck");
  sectionsSeen["Unresolved Mixed Deck"] = await visitEverything(page, "Unresolved Mixed Deck", errors);
  await page.screenshot({ path: info.outputPath("mixed-deck.png") });

  // Allocation and editing surfaces on the deck with the unresolved line.
  await page.getByRole("navigation", { name: "Deck sections" }).getByRole("button", { name: "Cards", exact: true }).click();
  await expect(page.getByText("Unlinked Test Line", { exact: false }).first()).toBeVisible();
  // Editing: opening Add Card and searching must work with an unresolved line in the deck.
  await page.getByRole("button", { name: "Add Card", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search owned cards" }).fill("Synthetic");
  await expect(page.getByRole("searchbox", { name: "Search owned cards" })).toHaveValue("Synthetic");
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 5000 });

  // Export with unresolved lines present: export must not be blocked.
  await page.getByRole("navigation").filter({ visible: true }).getByRole("button", { name: "Collection", exact: true }).click();
  await page.getByRole("button", { name: "Manage Collection", exact: true }).click();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup", exact: true }).click();
  await dl;
  await expect(page.getByText(/structurally valid but incomplete/)).toBeVisible();
  await page.keyboard.press("Escape");

  // The deck with an unresolved commander also opens and each section works.
  await page.getByRole("navigation").filter({ visible: true }).getByRole("button", { name: "Decks", exact: true }).click();
  await page.getByText("All Decks", { exact: true }).click();
  await page.locator(".deck-card").filter({ hasText: "Unresolved Commander Deck" }).click();
  sectionsSeen["Unresolved Commander Deck"] = await visitEverything(page, "Unresolved Commander Deck", errors);
  await page.screenshot({ path: info.outputPath("commander-deck.png") });

  expect(errors, JSON.stringify({ errors, sectionsSeen })).toEqual([]);
});
