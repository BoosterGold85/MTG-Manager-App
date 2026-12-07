import { it, expect } from 'vitest';
import { copyAvailability } from '../../src/experimental/universal/missingCopies';
import type { CardMetadata, CollectionState } from '../../src/models/collection';
import type { Deck } from '../../src/models/deck';
import { oracleCard } from '../upgradeCandidates';

// Synthetic colourless cards only; the ledger rule does not depend on any card name.
const deck = { id: 'd', name: 'D', format: 'commander', commanders: [], assignments: [], entries: [], createdAt: '', modifiedAt: '' } as unknown as Deck;
const card = (id: string, legalities?: Record<string, string>): CardMetadata =>
  ({ ...oracleCard('Test Marshal', '{3}', 3, 'Creature — Human', 'Flying', []), scryfallId: id, ...(legalities ? { legalities } : {}) }) as CardMetadata;
const item = (scryfallId: string, owned: number, unassigned: number) =>
  ({ id: `i:${scryfallId}`, scryfallId, quantityOwned: owned, quantityAssigned: owned - unassigned, quantityUnassigned: unassigned }) as unknown as CollectionState['items'][number];
const state = (cards: CardMetadata[], items: CollectionState['items']): CollectionState =>
  ({ metadata: Object.fromEntries(cards.map(c => [c.scryfallId, c])), items }) as unknown as CollectionState;

it('reports an unallocated copy, summed across printings of the same Oracle card', () => {
  const a = card('p1', { commander: 'legal' }), b = { ...a, scryfallId: 'p2' } as CardMetadata;
  const result = copyAvailability(state([a, b], [item('p1', 2, 0), item('p2', 1, 1)]), a, deck);
  expect(result).toEqual({ status: 'available', unallocated: 1, owned: 3, legality: 'legal' });
});

it('reports no unallocated copy when every owned copy is assigned to a deck', () => {
  const a = card('p1');
  expect(copyAvailability(state([a], [item('p1', 1, 0)]), a, deck)).toEqual({ status: 'none-unallocated', unallocated: 0, owned: 1, legality: 'unverified' });
});

it('reports availability as unknown when the ledger has no record, never as zero', () => {
  const a = card('p1');
  expect(copyAvailability(state([a], []), a, deck).status).toBe('unknown');
  const missingLedger = { ...item('p1', 1, 0), quantityUnassigned: undefined } as unknown as CollectionState['items'][number];
  expect(copyAvailability(state([a], [missingLedger]), a, deck)).toMatchObject({ status: 'unknown', unallocated: null });
});

it('does not change the collection it reads', () => {
  const a = card('p1');
  const s = state([a], [item('p1', 1, 1)]);
  const before = JSON.stringify(s);
  copyAvailability(s, a, deck);
  expect(JSON.stringify(s)).toBe(before);
});
