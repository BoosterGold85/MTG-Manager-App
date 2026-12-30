import type { CollectionItem, CollectionState, ImportPlan } from "../models/collection";

export interface InventoryShortfall {
  item: CollectionItem;
  name: string;
  missing: number;
  affectedDecks: { id: string; name: string; reserved: number }[];
}
export type ReplacementPreview =
  | { blocked: string }
  | { blocked: null; plan: ImportPlan; removed: number; retainedZero: number; shortfalls: InventoryShortfall[] };

/**
 * Convert a validated merge preview to an authoritative inventory snapshot.
 * Existing deck records, metadata and exact printing reservations are retained.
 * Pure: no writes and no new schema. The caller still uses the revision-checked save.
 */
export function inventoryReplacement(
  base: CollectionState | null,
  merged: ImportPlan,
): ReplacementPreview {
  if ((base?.revision ?? 0) !== merged.baseRevision)
    return { blocked: "Your collection changed during preview. Choose the CSV again." };
  if (merged.problems.length || merged.summary.problematic)
    return { blocked: "Replacement blocked: some rows could not be matched. Fix these rows or retry; your collection and decks have not changed." };
  if (merged.warnings.some((warning) => warning.startsWith("No Quantity column:")))
    return { blocked: "Replacement requires an explicit Quantity column so owned totals are not guessed. Nothing has changed." };
  if (!merged.summary.recognized || !merged.entries.length)
    return { blocked: "Replacement needs a complete, nonempty collection export. Nothing has changed." };

  const incoming = new Set(merged.entries.map((entry) => entry.item.id));
  const items = merged.next.items.filter((item) => incoming.has(item.id));
  let removed = 0;
  let retainedZero = 0;
  for (const item of base?.items || []) {
    if (incoming.has(item.id)) continue;
    if (item.quantityAssigned > 0) {
      if (!base?.decks)
        return { blocked: "Replacement cannot safely reconcile older inventory reservations without their decks. Nothing has changed." };
      items.push({ ...item, quantityOwned: 0, quantityUnassigned: 0, sourceRows: [] });
      if (item.quantityOwned > 0) retainedZero++;
    } else if (item.quantityOwned > 0) removed++;
  }
  const shortfalls = items
    .filter((item) => item.quantityAssigned > item.quantityOwned)
    .map((item): InventoryShortfall => ({
      item,
      name: merged.next.metadata[item.scryfallId].name,
      missing: item.quantityAssigned - item.quantityOwned,
      // No arbitrary deck priority: list everyone's reservation and the aggregate deficit.
      affectedDecks: (base?.decks || []).map((deck) => ({
        id: deck.id, name: deck.name,
        reserved: deck.commanders.filter((c) => c.itemId === item.id).length
          + deck.assignments.filter((a) => a.itemId === item.id).reduce((sum, a) => sum + a.quantity, 0),
      })).filter((deck) => deck.reserved > 0),
    }));
  return {
    blocked: null, removed, retainedZero, shortfalls,
    plan: { ...merged, next: { ...merged.next, items, unresolved: [] } },
  };
}
