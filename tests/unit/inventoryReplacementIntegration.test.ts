import { describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { parseManaBox } from "../../src/import/csv";
import { buildImportPlan } from "../../src/import/plan";
import { ScryfallClient } from "../../src/import/scryfall";
import { inventoryReplacement } from "../../src/import/replacement";
import { IndexedDbCollectionRepository, validateState } from "../../src/storage/collectionRepository";
import type { CollectionState } from "../../src/models/collection";
import { exportCsv, fixtureRow, forest, meren, metadata, sol, solRow } from "../importFixtures";

const stamp = "2026-01-01T00:00:00Z";
async function preview(csv: string, previous: CollectionState | null = null) {
  const parsed = parseManaBox(csv);
  const resolver = new ScryfallClient(vi.fn(), 0);
  const resolved = await resolver.resolve(parsed.rows, { ...metadata, ...previous?.metadata },
    previous?.nameMatches || {}, new AbortController().signal, () => {});
  return buildImportPlan(parsed, resolved, previous, "ManaBox.csv", stamp);
}
describe("inventory replacement planner and actual persistence contract", () => {
  it("preserves a deck through the existing planner and rejects a stale replacement atomically", async () => {
    const repo = new IndexedDbCollectionRepository("replace-integration", new IDBFactory());
    const first = await preview(exportCsv([solRow(2), fixtureRow(meren), fixtureRow(forest, 3)]));
    const base = first.next;
    const ring = base.items.find((i) => i.scryfallId === sol.scryfallId)!;
    const commander = base.items.find((i) => i.scryfallId === meren.scryfallId)!;
    base.decks = [{
      id: "meren-deck", name: "Meren", format: "commander", createdAt: stamp, modifiedAt: stamp,
      commanders: [{ itemId: commander.id, entryId: "cmd", name: meren.name, cardIdentity: "meren",
        scryfallId: meren.scryfallId, colorIdentity: meren.colorIdentity }],
      assignments: [{ itemId: ring.id, entryId: "ring", quantity: 1 }],
      entries: [
        { id: "cmd", board: "commander", quantity: 1, name: meren.name, cardIdentity: "meren", scryfallId: meren.scryfallId },
        { id: "ring", board: "main", quantity: 1, name: sol.name, cardIdentity: "ring", scryfallId: sol.scryfallId },
      ],
    }];
    ring.quantityAssigned = 1; ring.quantityUnassigned = 1;
    commander.quantityAssigned = 1; commander.quantityUnassigned = 0;
    await repo.save(validateState(base), 0);
    const merged = await preview(exportCsv([fixtureRow(forest, 4)]), base);
    const replacement = inventoryReplacement(await repo.load(), merged);
    if (replacement.blocked !== null) throw new Error(replacement.blocked);
    expect(replacement.shortfalls.map((s) => s.missing)).toEqual([1, 1]);
    expect(replacement.plan.next.decks).toEqual(base.decks);
    await repo.save(validateState(replacement.plan.next), replacement.plan.baseRevision);
    const saved = await repo.load();
    expect(saved?.items.find((i) => i.id === ring.id)).toMatchObject({
      quantityOwned: 0, quantityAssigned: 1, quantityUnassigned: 0,
    });
    await expect(repo.save(replacement.plan.next, replacement.plan.baseRevision)).rejects.toThrow(/changed/);
    expect(await repo.load()).toEqual(saved);
    const returned = inventoryReplacement(saved, await preview(exportCsv([solRow(2), fixtureRow(meren)]), saved));
    if (returned.blocked !== null) throw new Error(returned.blocked);
    expect(returned.shortfalls).toHaveLength(0);
    expect(validateState(returned.plan.next).decks).toEqual(base.decks);
  });
});
