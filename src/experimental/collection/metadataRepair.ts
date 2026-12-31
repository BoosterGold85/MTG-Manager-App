// Metadata-only repair for one saved card record. It changes `metadata[scryfallId]` and the revision, and nothing else.
// The caller persists the result with the existing atomic `collectionRepository.save(next, expectedRevision)`, which
// rejects the write if the revision moved. No item, quantity, binder, deck or intelligence field is read for writing.
import type { CollectionState } from '../../models/collection';
import { normalizeCard } from '../../import/scryfall';

/** The Scryfall record shape accepted by the existing normalizer (its type is not exported). */
export type ScryfallRecord = Parameters<typeof normalizeCard>[0];

export interface RepairRequest {
  scryfallId: string;
  /** The printing the owned item must be: printing identity is checked before anything is written. */
  expectedSet: string;
  expectedCollectorNumber: string;
  /** Authoritative record fetched for this exact printing. */
  fresh: ScryfallRecord;
  expectedRevision: number;
  checkedAt: string;
}

export function repairCardMetadata(state: CollectionState, req: RepairRequest): CollectionState {
  if (state.revision !== req.expectedRevision) throw new Error('The collection changed. Reload before repairing metadata.');
  const current = state.metadata[req.scryfallId];
  if (!current) throw new Error('This card is not in the saved collection; nothing to repair.');
  const owned = state.items.filter((i) => i.scryfallId === req.scryfallId);
  if (owned.length === 0) throw new Error('No owned copies reference this card.');
  for (const i of owned) {
    if (i.setCode.toLowerCase() !== req.expectedSet || i.collectorNumber !== req.expectedCollectorNumber)
      throw new Error(`Owned copy is ${i.setCode} ${i.collectorNumber}, not the requested printing. Repair refused.`);
  }
  if (req.fresh.id !== req.scryfallId) throw new Error('Authoritative record is a different printing. Repair refused.');
  if (req.fresh.set !== req.expectedSet || req.fresh.collector_number !== req.expectedCollectorNumber)
    throw new Error('Authoritative record is not the requested printing. Repair refused.');
  const normalized = normalizeCard(req.fresh);
  if (!normalized.oracleId) throw new Error('Authoritative record has no Oracle ID. Repair refused.');
  return {
    ...state,
    revision: state.revision + 1,
    metadata: {
      ...state.metadata,
      [req.scryfallId]: {
        ...current,
        ...normalized,
        scryfallId: current.scryfallId,
        legalityCheckedAt: req.checkedAt,
      },
    },
  };
}
