// Read-only ledger check for the "What you might be missing" prototype. It reads the saved collection's
// unassigned quantity; it never writes, assigns or moves a copy. Missing ledger data is Unknown, not zero.
import type { CardMetadata, CollectionState } from '../../models/collection';
import type { Deck } from '../../models/deck';
import { formatOf } from '../../decks/formats';

export type CopyAvailability =
  | { status: 'available'; unallocated: number; owned: number; legality: string }
  | { status: 'none-unallocated'; unallocated: 0; owned: number; legality: string }
  | { status: 'unknown'; unallocated: null; owned: number; legality: string };

export function copyAvailability(state: CollectionState, card: CardMetadata, deck: Deck): CopyAvailability {
  const oracle = card.oracleId || card.name.toLowerCase();
  const items = state.items.filter(item => {
    const held = state.metadata[item.scryfallId];
    return !!held && (held.oracleId || held.name.toLowerCase()) === oracle;
  });
  const owned = items.reduce((total, item) => total + Math.max(0, item.quantityOwned || 0), 0);
  const legality = card.legalities?.[formatOf(deck)] || 'unverified';
  const ledgered = items.filter(item => Number.isFinite(item.quantityUnassigned));
  if (!items.length || !ledgered.length) return { status: 'unknown', unallocated: null, owned, legality };
  const unallocated = ledgered.reduce((total, item) => total + Math.max(0, item.quantityUnassigned), 0);
  return unallocated > 0
    ? { status: 'available', unallocated, owned, legality }
    : { status: 'none-unallocated', unallocated: 0, owned, legality };
}
