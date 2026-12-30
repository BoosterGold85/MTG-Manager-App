import { describe, it, expect, vi } from "vitest";
import { parseManaBox } from "../../src/import/csv";
import { buildImportPlan } from "../../src/import/plan";
import { ScryfallClient } from "../../src/import/scryfall";
import {
  replaceCollectionPlan,
  type ReplacementPlan,
} from "../../src/import/replacement";
import type { CollectionState } from "../../src/models/collection";
import { collectionCards } from "../../src/models/collection";
import type { Deck } from "../../src/models/deck";
import { validateState } from "../../src/storage/collectionRepository";
import {
  exportCsv,
  fixtureRow,
  solRow,
  sol,
  forest,
  meren,
  metadata,
} from "../importFixtures";

// Acceptance scenarios from the team's translator specification. Each test states the requirement it covers.

const signal = () => new AbortController().signal;
const quiet = () => {};
const NOW = "2026-01-01T00:00:00Z";

async function importFile(
  csv: string,
  previous: CollectionState | null,
  replace: boolean,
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
  // The merge branch is used only to build the starting collection; it is not a replacement plan.
  if (!replace) return merged as unknown as ReplacementPlan;
  return replaceCollectionPlan(merged, previous);
}

const solItemOf = (state: CollectionState) =>
  state.items.find((i) => i.scryfallId === sol.scryfallId)!;

// Six Commander decks, each holding one Sol Ring copy, as in the translator's specification.
function sixDecks(solItemId: string, withCommanderLink = false): Deck[] {
  return Array.from({ length: 6 }, (_, n) => ({
    id: `deck-${n + 1}`,
    name: `Commander deck ${n + 1}`,
    format: "commander" as const,
    // A commander linked to a copy counts as that copy's allocation, so such a deck must not also assign it.
    commanders: [
      withCommanderLink
        ? {
            itemId: solItemId,
            cardIdentity: `commander-${n + 1}`,
            scryfallId: sol.scryfallId,
            name: sol.name,
            colorIdentity: [],
          }
        : {
            cardIdentity: `commander-${n + 1}`,
            scryfallId: meren.scryfallId,
            name: meren.name,
            colorIdentity: [],
          },
    ],
    assignments: withCommanderLink ? [] : [{ itemId: solItemId, quantity: 1 }],
    entries: [
      {
        id: `entry-${n + 1}`,
        board: "main" as const,
        quantity: 1,
        name: sol.name,
        cardIdentity: "sol-ring",
        scryfallId: sol.scryfallId,
      },
    ],
    intelligenceIntent: { plan: `Plan ${n + 1}`, target: "casual" as const },
    createdAt: NOW,
    modifiedAt: NOW,
  }));
}

async function baseWithSixDecks(withCommanderLink = false): Promise<CollectionState> {
  const first = (await importFile(exportCsv([solRow(8)]), null, false)).next;
  const next = structuredClone(first);
  const item = solItemOf(next);
  item.quantityAssigned = 6;
  item.quantityUnassigned = 2;
  next.decks = sixDecks(item.id, withCommanderLink);
  // Unlinked commanders still need their card metadata, exactly as a saved decklist would have it.
  next.metadata[meren.scryfallId] = metadata[meren.scryfallId];
  return next;
}

describe("Sol Ring acceptance sequence: six decks, weekly inventory", () => {
  // Requirement: reserved copies stay reserved, shortages are reported, and decks never change.
  const steps: [number, number, number, number][] = [
    // [new inventory, available, missing, reserved]
    [8, 2, 0, 6],
    [10, 4, 0, 6],
    [3, 0, 3, 6],
    [0, 0, 6, 6],
    [8, 2, 0, 6],
  ];

  it("matches the translator's table at every step and leaves all six decks unchanged", async () => {
    let state = await baseWithSixDecks();
    const originalDecks = structuredClone(state.decks);
    for (const [owned, available, missing, reserved] of steps) {
      // Remove the Sol Ring row entirely at zero; a file that lists no Sol Ring is the zero-owned case.
      const csv = owned === 0 ? exportCsv([fixtureRow(forest, 1)]) : exportCsv([solRow(owned)]);
      const plan = await importFile(csv, state, true);
      const item = solItemOf(plan.next);
      expect(item.quantityAssigned).toBe(reserved);
      expect(item.quantityOwned).toBe(owned);
      expect(item.quantityUnassigned).toBe(available);
      const short = plan.shortfalls.find((s) => s.itemId === item.id)?.short ?? 0;
      expect(short).toBe(missing);
      expect(plan.next.decks).toEqual(originalDecks);
      expect(validateState(plan.next)).toBe(plan.next);
      state = plan.next;
    }
  });

  it("zero-owned Sol Ring never appears among owned collection cards", async () => {
    const state = await baseWithSixDecks();
    const plan = await importFile(exportCsv([fixtureRow(forest, 1)]), state, true);
    expect(collectionCards(plan.next).map((c) => c.scryfallId)).not.toContain(sol.scryfallId);
  });

  it("a zero-owned Sol Ring keeps its six deck copies reserved and reports the full shortage", async () => {
    const state = await baseWithSixDecks();
    const plan = await importFile(exportCsv([fixtureRow(forest, 1)]), state, true);
    const item = solItemOf(plan.next);
    expect(item).toMatchObject({ quantityOwned: 0, quantityAssigned: 6, quantityUnassigned: 0 });
    expect(plan.shortfalls).toEqual([expect.objectContaining({ owned: 0, assigned: 6, short: 6 })]);
  });
});

describe("Commanders and deck links survive a shortage", () => {
  it("a commander linked to a missing copy stays in its decklist", async () => {
    const state = await baseWithSixDecks(true);
    const plan = await importFile(exportCsv([fixtureRow(forest, 1)]), state, true);
    const deck = plan.next.decks?.find((d) => d.id === "deck-1");
    expect(deck?.commanders).toEqual(state.decks?.find((d) => d.id === "deck-1")?.commanders);
    expect(deck?.commanders[0].itemId).toBe(solItemOf(plan.next).id);
    expect(validateState(plan.next)).toBe(plan.next);
  });
});

describe("Different printings and binder changes never transfer allocations", () => {
  it("a binder change leaves the deck on its original record and does not assign the new one", async () => {
    const state = await baseWithSixDecks();
    // Same card, different binder: a different physical record.
    const plan = await importFile(
      exportCsv([solRow(8, { "Binder Name": "Trade binder" })]),
      state,
      true,
    );
    const original = plan.next.items.find((i) => i.id === solItemOf(state).id)!;
    const moved = plan.next.items.find((i) => i.id !== original.id && i.scryfallId === sol.scryfallId)!;
    expect(original).toMatchObject({ quantityOwned: 0, quantityAssigned: 6 });
    expect(moved).toMatchObject({ quantityOwned: 8, quantityAssigned: 0, quantityUnassigned: 8 });
    expect(plan.next.decks?.every((d) => d.assignments[0].itemId === original.id)).toBe(true);
    expect(validateState(plan.next)).toBe(plan.next);
  });
});
