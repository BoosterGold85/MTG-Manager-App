import { describe, it, expect, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { parseManaBox } from "../../src/import/csv";
import { buildImportPlan } from "../../src/import/plan";
import {
  mergePreview,
  prepareReplacementImport,
  replaceCollectionPlan,
} from "../../src/import/replacement";
import type { ImportMode, ReplacementPlan } from "../../src/import/replacement";
import { ScryfallClient } from "../../src/import/scryfall";
import type { CollectionState } from "../../src/models/collection";
import { emptyCollection } from "../../src/models/collection";
import type { Deck } from "../../src/models/deck";
import {
  IndexedDbCollectionRepository,
  validateState,
} from "../../src/storage/collectionRepository";
import { collectionBackup } from "../../src/storage/collectionManagement";
import {
  exportCsv,
  fixtureRow,
  solRow,
  sol,
  forest,
  metadata,
} from "../importFixtures";

const signal = () => new AbortController().signal;
const quiet = () => {};
const NOW = "2026-01-01T00:00:00Z";

// Plans an import the same way the app does: parse, resolve (cached metadata only), then build.
async function planFor(
  csv: string,
  previous: CollectionState | null,
  mode?: ImportMode,
): Promise<ReplacementPlan> {
  const parsed = parseManaBox(csv);
  const resolved = await new ScryfallClient(vi.fn(), 0).resolve(
    parsed.rows,
    { ...metadata, ...previous?.metadata },
    previous?.nameMatches || {},
    signal(),
    quiet,
  );
  const merged = buildImportPlan(parsed, resolved, previous, "ManaBox.csv", NOW);
  // Merge plans carry no replacement fields; only the replace branch is typed as a replacement plan.
  return mode === "replace"
    ? replaceCollectionPlan(merged, previous)
    : (merged as unknown as ReplacementPlan);
}

const forestItem = (state: CollectionState, finish = "nonfoil") =>
  state.items.find(
    (i) => i.scryfallId === forest.scryfallId && i.finish === finish,
  )!;

// A saved state with one deck holding `held` Forests, plus Sol Ring x2 and Forest x5 in the collection.
async function savedWithDeck(held = 3): Promise<CollectionState> {
  const base = (
    await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)
  ).next;
  const next = structuredClone(base);
  const f = forestItem(next);
  f.quantityAssigned = held;
  f.quantityUnassigned = Math.max(0, f.quantityOwned - held);
  const deck: Deck = {
    id: "deck-1",
    name: "Forest deck",
    format: "commander",
    commanders: [
      {
        cardIdentity: "sol-ring-commander",
        scryfallId: sol.scryfallId,
        name: sol.name,
        colorIdentity: [],
      },
    ],
    assignments: [{ itemId: f.id, quantity: held }],
    entries: [
      {
        id: "entry-forest",
        board: "main",
        quantity: held,
        name: "Forest",
        cardIdentity: "forest",
        scryfallId: forest.scryfallId,
      },
    ],
    savedCandidates: [
      {
        id: "cand-1",
        intent: "improve",
        candidateIdentity: "candidate",
        candidateName: "Candidate",
        createdAt: NOW,
      },
    ],
    intelligenceIntent: { plan: "Ramp into big threats", target: "casual" },
    createdAt: NOW,
    modifiedAt: NOW,
  };
  next.decks = [deck];
  return next;
}

describe("merge stays the default", () => {
  it("the merge planner still keeps cards the file omits", async () => {
    const previous = (
      await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)
    ).next;
    const merged = await planFor(exportCsv([fixtureRow(forest, 1)]), previous);
    expect(merged.summary.removed).toBeUndefined();
    expect(merged.next.items.map((i) => i.scryfallId)).toContain(sol.scryfallId);
    expect(merged.next.items.find((i) => i.scryfallId === sol.scryfallId)?.quantityOwned).toBe(2);
  });
});

describe("preview shape", () => {
  it("a merge preview keeps merge semantics and reports allocation shortfalls", async () => {
    const previous = await savedWithDeck(3);
    const parsed = parseManaBox(exportCsv([fixtureRow(forest, 2)]));
    const resolved = await new ScryfallClient(vi.fn(), 0).resolve(
      parsed.rows,
      { ...metadata, ...previous.metadata },
      previous.nameMatches,
      signal(),
      quiet,
    );
    const merged = mergePreview(buildImportPlan(parsed, resolved, previous, "ManaBox.csv", NOW));
    expect(merged.summary).toMatchObject({ mode: "merge", removed: 0, missing: 0 });
    expect(merged.next.items.find((i) => i.scryfallId === sol.scryfallId)).toBeDefined();
    expect(merged.shortfalls).toEqual([expect.objectContaining({ owned: 2, assigned: 3, short: 1 })]);
  });
});

describe("full inventory replacement", () => {
  it("removes a saved card that is absent and not held by any deck", async () => {
    const previous = (
      await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)
    ).next;
    const plan = await planFor(exportCsv([fixtureRow(forest, 5)]), previous, "replace");
    expect(plan.next.items.map((i) => i.scryfallId)).toEqual([forest.scryfallId]);
    expect(plan.summary).toMatchObject({ mode: "replace", removed: 1, missing: 0 });
    expect(plan.shortfalls).toEqual([]);
    expect(plan.entries.find((e) => e.name === sol.name)?.status).toBe("removed");
    expect(validateState(plan.next)).toBe(plan.next);
  });

  it("keeps a card a deck still holds at zero owned and reports it missing", async () => {
    const previous = await savedWithDeck(3);
    const plan = await planFor(exportCsv([solRow(1)]), previous, "replace");
    const held = forestItem(plan.next);
    expect(held).toMatchObject({ quantityOwned: 0, quantityAssigned: 3, quantityUnassigned: 0 });
    expect(plan.summary).toMatchObject({ removed: 0, missing: 1 });
    expect(plan.shortfalls).toEqual([
      expect.objectContaining({ itemId: held.id, owned: 0, assigned: 3, short: 3 }),
    ]);
    expect(validateState(plan.next)).toBe(plan.next);
  });

  it("preserves decks, commanders, deck IDs, intent and saved candidates exactly", async () => {
    const previous = await savedWithDeck(3);
    const plan = await planFor(exportCsv([solRow(1)]), previous, "replace");
    expect(plan.next.decks).toEqual(previous.decks);
    expect(plan.next.decks?.[0].id).toBe("deck-1");
    expect(plan.next.decks?.[0].intelligenceIntent).toEqual(previous.decks?.[0].intelligenceIntent);
    expect(plan.next.decks?.[0].savedCandidates).toEqual(previous.decks?.[0].savedCandidates);
  });

  it("updates a changed quantity and never silently drops below an allocation", async () => {
    const previous = await savedWithDeck(3);
    const plan = await planFor(exportCsv([fixtureRow(forest, 2)]), previous, "replace");
    const f = forestItem(plan.next);
    expect(f).toMatchObject({ quantityOwned: 2, quantityAssigned: 3, quantityUnassigned: 0 });
    expect(plan.shortfalls).toEqual([
      expect.objectContaining({ owned: 2, assigned: 3, short: 1 }),
    ]);
    expect(plan.warnings.some((w) => w.includes("allocation conflict"))).toBe(true);
    expect(plan.entries.find((e) => e.name === "Forest")?.status).toBe("updated");
    expect(plan.next.decks?.[0].assignments).toEqual(previous.decks?.[0].assignments);
    expect(validateState(plan.next)).toBe(plan.next);
  });

  it("never reassigns a deck's copies to a different variant of the same card", async () => {
    const previous = await savedWithDeck(3);
    // Same card, foil instead of nonfoil: a different inventory record.
    const plan = await planFor(exportCsv([fixtureRow(forest, 5, { Foil: "foil" })]), previous, "replace");
    const nonfoil = forestItem(plan.next, "nonfoil");
    const foil = forestItem(plan.next, "foil");
    expect(nonfoil).toMatchObject({ quantityOwned: 0, quantityAssigned: 3 });
    expect(foil).toMatchObject({ quantityOwned: 5, quantityAssigned: 0, quantityUnassigned: 5 });
    expect(plan.next.decks?.[0].assignments).toEqual([{ itemId: nonfoil.id, quantity: 3 }]);
    expect(validateState(plan.next)).toBe(plan.next);
  });

  it("is idempotent when the same file is replaced twice", async () => {
    const file = exportCsv([fixtureRow(forest, 5)]);
    const first = await planFor(file, (await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)).next, "replace");
    const second = await planFor(file, first.next, "replace");
    expect(second.summary).toMatchObject({ removed: 0, missing: 0, updated: 0, newRecords: 0 });
    expect(second.summary.unchanged).toBe(1);
    expect(second.next.items).toEqual(first.next.items);
    expect(second.next.metadata).toEqual(first.next.metadata);
  });

  it("blocks replacement when a row cannot be matched, so no card is removed by mistake", async () => {
    const previous = (
      await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)
    ).next;
    const file = exportCsv([fixtureRow(forest, 5), solRow(1, { Quantity: "not-a-number" })]);
    await expect(planFor(file, previous, "replace")).rejects.toThrow(
      /could not be matched.*No changes were saved/,
    );
    // Merge with the same file still works and keeps Sol Ring.
    const merged = await planFor(file, previous);
    expect(merged.next.items.map((i) => i.scryfallId)).toContain(sol.scryfallId);
  });
});

describe("storage: atomic save, rollback and backups", () => {
  it("saves a replacement atomically and rejects a stale plan without changing storage", async () => {
    const factory = new IDBFactory();
    const repo = new IndexedDbCollectionRepository("replace-test", factory);
    const first = (await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)).next;
    await repo.save(first, 0);
    const replaced = await planFor(exportCsv([fixtureRow(forest, 5)]), first, "replace");
    await repo.save(replaced.next, first.revision);
    expect(await repo.load()).toEqual(replaced.next);

    // A second plan built from the old revision must be refused, leaving the saved data as it was.
    const stale = await planFor(exportCsv([solRow(9)]), first, "replace");
    await expect(repo.save(stale.next, first.revision)).rejects.toThrow(/changed in another tab/);
    expect(await repo.load()).toEqual(replaced.next);
  });

  it("interrupted preparation saves nothing", async () => {
    const factory = new IDBFactory();
    const repo = new IndexedDbCollectionRepository("interrupt-test", factory);
    const saved = (await planFor(exportCsv([solRow(2), fixtureRow(forest, 5)]), null)).next;
    await repo.save(saved, 0);
    const aborted = new AbortController();
    aborted.abort();
    await expect(
      prepareReplacementImport(parseManaBox(exportCsv([fixtureRow(forest, 1)])), "f.csv", repo, aborted.signal, quiet),
    ).rejects.toThrow();
    expect(await repo.load()).toEqual(saved);
  });

  it("a pre-replacement backup restores the previous state exactly", async () => {
    const factory = new IDBFactory();
    const repo = new IndexedDbCollectionRepository("backup-test", factory);
    const previous = await savedWithDeck(3);
    await repo.save(previous, 0);
    const json = await collectionBackup(repo);
    const replaced = await planFor(exportCsv([solRow(1)]), previous, "replace");
    await repo.save(replaced.next, previous.revision);
    const restored = validateState(JSON.parse(json).collection as CollectionState);
    expect(restored).toEqual(previous);
    expect(emptyCollection().items).toEqual([]);
  });
});
