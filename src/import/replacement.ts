import type {
  CollectionItem,
  CollectionState,
  CollectionRepository,
  ImportEntry,
  ImportPlan,
  ImportSummary,
  ParsedImport,
} from "../models/collection";
import { prepareImport } from "./prepare";

// Full inventory replacement, built on top of the merge planner.
//
// A replacement treats the file as the complete inventory: any saved record it does not list is no
// longer owned. Deck allocations are never dropped silently. A record a deck still holds is kept at
// zero owned, so the deck keeps its list and the copies show as missing. Decks, commanders, deck
// IDs, intent and saved candidates pass through untouched, because the merge planner passes them
// through and this module never edits them.
//
// This module deliberately lives outside the protected import files: the merge planner, the preview
// and the storage layer are unchanged, and the same revision-checked atomic save writes the result.

export type ImportMode = "merge" | "replace";

export interface InventoryShortfall {
  itemId: string;
  name: string;
  owned: number;
  assigned: number;
  short: number;
}

// Replacement adds "removed" entries and records how many records were removed or kept as missing.
export interface ReplacementEntry extends Omit<ImportEntry, "status"> {
  status: ImportEntry["status"] | "removed";
}

export type ReplacementSummary = ImportSummary & {
  mode: ImportMode;
  removed: number;
  missing: number;
};

export interface ReplacementPlan extends Omit<ImportPlan, "entries" | "summary"> {
  entries: ReplacementEntry[];
  summary: ReplacementSummary;
  shortfalls: InventoryShortfall[];
}

const shortfallsOf = (state: CollectionState, name: (scryfallId: string) => string): InventoryShortfall[] =>
  state.items
    .filter((item) => item.quantityAssigned > item.quantityOwned)
    .map((item) => ({
      itemId: item.id,
      name: name(item.scryfallId),
      owned: item.quantityOwned,
      assigned: item.quantityAssigned,
      short: item.quantityAssigned - item.quantityOwned,
    }));

// Gives a merge preview the same shape as a replacement preview, so the import screen has one path.
export function mergePreview(plan: ImportPlan): ReplacementPlan {
  return {
    ...plan,
    entries: plan.entries,
    summary: { ...plan.summary, mode: "merge", removed: 0, missing: 0 },
    shortfalls: shortfallsOf(plan.next, (id) => plan.next.metadata[id]?.name ?? id),
  };
}

// Applies replacement rules to a merge plan built against `previous`.
export function replaceCollectionPlan(
  plan: ImportPlan,
  previous: CollectionState | null,
): ReplacementPlan {
  // An unmatched row could be a saved card. Replacing with unknown rows would remove it by mistake,
  // so the whole replacement is refused and nothing is saved.
  if (plan.problems.length)
    throw new Error(
      `${plan.problems.length.toLocaleString()} row(s) in this file could not be matched, so a saved card could be removed by mistake. Fix them or use Merge. No changes were saved.`,
    );

  // Every recognised row produces an entry, so a previous record without an entry is absent from the file.
  const listed = new Set(plan.entries.map((entry) => entry.item.id));
  const items = new Map(plan.next.items.map((item) => [item.id, item]));
  const entries: ReplacementEntry[] = [...plan.entries];
  let removed = 0;
  let missing = 0;
  for (const old of previous?.items ?? []) {
    if (listed.has(old.id)) continue;
    const name = plan.next.metadata[old.scryfallId]?.name ?? old.scryfallId;
    if (old.quantityAssigned > 0) {
      const kept: CollectionItem = { ...old, quantityOwned: 0, quantityUnassigned: 0 };
      items.set(old.id, kept);
      missing++;
      entries.push({ item: kept, name, status: "removed", previousQuantity: old.quantityOwned });
    } else {
      items.delete(old.id);
      removed++;
      entries.push({ item: old, name, status: "removed", previousQuantity: old.quantityOwned });
    }
  }

  const next: CollectionState = { ...plan.next, items: [...items.values()] };
  const summary: ReplacementSummary = { ...plan.summary, mode: "replace", removed, missing };
  // Stored as the last import so the record explains what was done; the type stays ImportSummary.
  next.lastImport = summary;
  return {
    baseRevision: plan.baseRevision,
    next,
    entries,
    problems: plan.problems,
    warnings: plan.warnings,
    summary,
    shortfalls: shortfallsOf(next, (id) => next.metadata[id]?.name ?? id),
  };
}

// Same preview as the merge import, with replacement rules applied. Saving still goes through the
// repository's revision-checked atomic write.
export async function prepareReplacementImport(
  parsed: ParsedImport,
  filename: string,
  repository: CollectionRepository,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<ReplacementPlan> {
  const plan = await prepareImport(parsed, filename, repository, signal, progress);
  signal.throwIfAborted();
  const previous = await repository.load();
  if ((previous?.revision ?? 0) !== plan.baseRevision)
    throw new Error(
      "The collection changed while this preview was prepared. Prepare a fresh preview.",
    );
  return replaceCollectionPlan(plan, previous);
}
