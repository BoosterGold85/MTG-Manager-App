import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { inventoryReplacement } from "../../src/import/replacement";
import type { CollectionItem, CollectionState, ImportPlan } from "../../src/models/collection";
import type { Deck } from "../../src/models/deck";

const stamp = "2026-01-01T00:00:00Z";
function item(id: string, owned: number, assigned = 0): CollectionItem {
  return {
    id, scryfallId: "printing-" + id, setCode: "set", collectorNumber: id,
    finish: "nonfoil", language: "en", condition: "nm", binderName: "Main binder", binderType: "binder",
    quantityOwned: owned, quantityAssigned: assigned, quantityUnassigned: Math.max(0, owned - assigned),
    sourceRows: [{ Quantity: String(owned) }],
  };
}
function deck(id: string): Deck {
  return {
    id, name: id, format: "legacy", createdAt: stamp, modifiedAt: stamp,
    commanders: [], assignments: [{ itemId: "a", quantity: 3, entryId: "bolt" }],
    entries: [{ id: "bolt", board: "main", name: "Lightning Bolt", cardIdentity: "bolt", scryfallId: "printing-a", quantity: 3 }],
    intelligenceIntent: { plan: "Repeatable spells", target: "casual" },
    savedCandidates: [{ id: "candidate", intent: "improve", candidateIdentity: "id", candidateName: "Candidate", createdAt: stamp }],
  };
}
function state(items = [item("a", 8, 6), item("b", 4), item("commander", 1, 1)]): CollectionState {
  const commanderDeck: Deck = {
    id: "c", name: "Commander deck", createdAt: stamp, modifiedAt: stamp,
    commanders: [{ itemId: "commander", name: "Commander", cardIdentity: "cmd", scryfallId: "printing-commander", colorIdentity: [], entryId: "cmd" }],
    assignments: [], entries: [{ id: "cmd", board: "commander", quantity: 1, name: "Commander", cardIdentity: "cmd", scryfallId: "printing-commander" }],
  };
  return {
    schemaVersion: 1, revision: 3, items, decks: [deck("Deck A"), deck("Deck B"), commanderDeck],
    metadata: Object.fromEntries(items.map((i) => [i.scryfallId, { scryfallId: i.scryfallId, name: i.id === "a" ? "Lightning Bolt" : i.id }])),
    nameMatches: {}, unresolved: [{ line: 1, name: "Old problem", sourceKey: "old", message: "Old problem", raw: {} }], lastImport: null,
  } as CollectionState;
}
// Represents the existing merge planner's contract (only incoming variant entries; omitted items remain).
function merged(base: CollectionState, imported: CollectionItem[]): ImportPlan {
  const items = new Map(base.items.map((i) => [i.id, i]));
  for (const i of imported) items.set(i.id, i);
  const summary = {
    filename: "collection.csv", importedAt: stamp, totalRows: imported.length, recognized: imported.length,
    newRecords: 0, updated: 0, unchanged: 0, duplicates: 0, problematic: 0,
    copies: imported.reduce((sum, i) => sum + i.quantityOwned, 0),
  };
  return {
    baseRevision: base.revision, next: { ...base, revision: base.revision + 1, items: [...items.values()], lastImport: summary },
    entries: imported.map((i) => ({ item: i, name: i.id, status: "updated" })), problems: [], warnings: [], summary,
  };
}
function ready(base: CollectionState, plan: ImportPlan) {
  const result = inventoryReplacement(base, plan);
  if (result.blocked !== null) throw new Error(result.blocked);
  return result;
}
describe("authoritative inventory replacement", () => {
  it("decreases ownership without changing multiple deck reservations", () => {
    const base = state();
    const before = JSON.stringify(base);
    const result = ready(base, merged(base, [item("a", 3, 6), item("commander", 1, 1)]));
    assert.equal(result.removed, 1);
    assert.equal(result.retainedZero, 0);
    assert.equal(result.plan.next.items.length, 2);
    assert.equal(result.plan.next.items[0].quantityUnassigned, 0);
    assert.equal(result.shortfalls[0].missing, 3);
    assert.deepEqual(result.shortfalls[0].affectedDecks, [
      { id: "Deck A", name: "Deck A", reserved: 3 }, { id: "Deck B", name: "Deck B", reserved: 3 },
    ]);
    assert.deepEqual(result.plan.next.decks, base.decks);
    assert.equal(result.plan.next.revision, base.revision + 1);
    assert.equal(JSON.stringify(base), before);
  });
  it("retains an omitted deck card and commander at zero owned, not available", () => {
    const base = state();
    const result = ready(base, merged(base, [item("b", 4)]));
    assert.equal(result.retainedZero, 2);
    assert.equal(result.plan.next.items.length, 3);
    const held = result.plan.next.items.find((i) => i.id === "a")!;
    assert.deepEqual([held.quantityOwned, held.quantityAssigned, held.quantityUnassigned], [0, 6, 0]);
    assert.deepEqual(held.sourceRows, []);
    assert.equal(result.shortfalls.find((i) => i.item.id === "commander")?.missing, 1);
    assert.deepEqual(result.shortfalls.find((i) => i.item.id === "commander")?.affectedDecks,
      [{ id: "c", name: "Commander deck", reserved: 1 }]);
    assert.deepEqual(result.plan.next.decks, base.decks);
    assert.deepEqual(result.plan.next.unresolved, []);
  });
  it("repeated replacements never double quantities; exact returned printing satisfies reservations", () => {
    const base = state();
    const first = ready(base, merged(base, [item("b", 4)]));
    const second = ready(first.plan.next, merged(first.plan.next, [item("b", 4)]));
    assert.equal(second.retainedZero, 0);
    assert.deepEqual(second.plan.next.items, first.plan.next.items);
    const returned = ready(second.plan.next, merged(second.plan.next, [item("a", 10, 6), item("commander", 1, 1)]));
    assert.equal(returned.shortfalls.length, 0);
    assert.equal(returned.plan.next.items.find((i) => i.id === "a")?.quantityUnassigned, 4);
    assert.deepEqual(returned.plan.next.decks, base.decks);
  });
  it("keeps distinct foil/binder variant reservations unresolved", () => {
    const base = state();
    const variant = { ...item("foil", 10), scryfallId: "printing-a", finish: "foil" as const, binderName: "Other binder" };
    const result = ready(base, merged(base, [variant]));
    assert.equal(result.plan.next.items.find((i) => i.id === "a")?.quantityOwned, 0);
    assert.equal(result.plan.next.items.find((i) => i.id === "foil")?.quantityUnassigned, 10);
    assert.equal(result.shortfalls.find((i) => i.item.id === "a")?.missing, 6);
    assert.deepEqual(result.plan.next.decks, base.decks);
  });
  it("ordinary merge preview remains intact and unmutated", () => {
    const base = state();
    const plan = merged(base, [item("a", 10, 6)]);
    const before = JSON.stringify(plan);
    const result = ready(base, plan);
    assert.equal(JSON.stringify(plan), before);
    assert.equal(plan.next.items.length, 3);
    assert.notEqual(result.plan.next, plan.next);
    assert.equal(result.plan.next.items.find((i) => i.id === "b"), undefined);
  });
  it("blocks an unresolved row without mutating base or merged plan", () => {
    const base = state();
    const plan = merged(base, [item("b", 4)]);
    plan.problems = [{ line: 2, name: "Unknown", message: "No match", raw: {}, sourceKey: "u" }];
    plan.summary.problematic = 1;
    const before = JSON.stringify([base, plan]);
    assert.match(inventoryReplacement(base, plan).blocked || "", /rows could not be matched/);
    assert.equal(JSON.stringify([base, plan]), before);
  });
  it("blocks stale revision, empty file, and unresolvable old reservations", () => {
    const base = state();
    assert.match(inventoryReplacement({ ...base, revision: base.revision + 1 }, merged(base, [item("b", 4)])).blocked || "", /changed/);
    assert.match(inventoryReplacement(base, merged(base, [])).blocked || "", /nonempty/);
    const legacy = { ...base, decks: undefined };
    assert.match(inventoryReplacement(legacy, merged(legacy, [item("b", 4)])).blocked || "", /older inventory reservations/);
  });
  it("refuses to guess owned quantity from a file missing its Quantity column", () => {
    const base = state();
    const plan = merged(base, [item("b", 1)]);
    plan.warnings = ["No Quantity column: each row is treated as one copy."];
    assert.match(inventoryReplacement(base, plan).blocked || "", /explicit Quantity/);
  });
  it("prunes a no-longer-reserved zero record", () => {
    const base = state([...state().items, item("old-zero", 0)]);
    const result = ready(base, merged(base, [item("b", 4)]));
    assert.equal(result.plan.next.items.find((i) => i.id === "old-zero"), undefined);
  });
});
