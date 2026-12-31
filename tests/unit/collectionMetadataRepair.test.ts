import { describe, expect, it } from 'vitest';
import { repairCardMetadata, type RepairRequest } from '../../src/experimental/collection/metadataRepair';
import type { CollectionState } from '../../src/models/collection';

const ZUL_ID = '5c963d97-c948-45d9-84cc-58e246d35970';
// Public card data for the exact BFZ 126 printing (fields the normalizer reads).
const fresh = {
  id: ZUL_ID, oracle_id: '76b003e0-15af-4f22-bdf2-1ade5430964a', name: 'Zulaport Cutthroat', set: 'bfz', collector_number: '126',
  type_line: 'Creature — Human Rogue Ally', oracle_text: 'Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.',
  color_identity: ['B'], colors: ['B'], mana_cost: '{1}{B}', cmc: 2, power: '1', toughness: '1', rarity: 'uncommon',
  legalities: { commander: 'legal', standard: 'not_legal' }, lang: 'en', layout: 'normal', prices: {},
  image_uris: {}, set_name: 'Battle for Zendikar', released_at: '2015-10-02', games: ['paper'],
} as unknown as RepairRequest['fresh'];

function state(): CollectionState {
  return {
    schemaVersion: 1, revision: 7,
    items: [
      { id: 'i1', scryfallId: ZUL_ID, setCode: 'bfz', collectorNumber: '126', finish: 'nonfoil', language: 'en', condition: 'NM', binderName: 'Binder A', binderType: 'binder', quantityOwned: 2, quantityAssigned: 1, quantityUnassigned: 1, sourceRows: [{ 'Card Name': 'Zulaport Cutthroat' }] },
    ],
    metadata: { [ZUL_ID]: { scryfallId: ZUL_ID, name: 'Zulaport Cutthroat', setCode: 'bfz', collectorNumber: '126', typeLine: 'Creature — Human Rogue Ally', oracleText: 'Whenever…', colorIdentity: ['B'] } as never },
    nameMatches: {}, unresolved: [], lastImport: null,
    decks: [{ id: 'deck-1', name: 'Test', format: 'commander', entries: [{ id: 'e1', scryfallId: ZUL_ID, name: 'Zulaport Cutthroat', quantity: 1, board: 'main' }] }] as never,
    intelligence: { marker: 'keep' } as never,
  } as CollectionState;
}
const req = (over: Partial<RepairRequest> = {}): RepairRequest => ({ scryfallId: ZUL_ID, expectedSet: 'bfz', expectedCollectorNumber: '126', fresh, expectedRevision: 7, checkedAt: '2026-12-31T00:00:00.000Z', ...over });

describe('metadata-only repair', () => {
  it('adds the Oracle ID and legality and bumps the revision', () => {
    const before = state();
    const next = repairCardMetadata(before, req());
    expect(next.revision).toBe(8);
    expect(next.metadata[ZUL_ID].oracleId).toBe('76b003e0-15af-4f22-bdf2-1ade5430964a');
    expect(next.metadata[ZUL_ID].legalities?.commander).toBe('legal');
    expect(next.metadata[ZUL_ID].colorIdentity).toEqual(['B']);
  });

  it('cannot change inventory: items, quantities, binders and deck allocations are identical', () => {
    const before = state();
    const snapshot = JSON.stringify({ items: before.items, decks: before.decks, intelligence: before.intelligence, unresolved: before.unresolved, lastImport: before.lastImport });
    const next = repairCardMetadata(before, req());
    expect(JSON.stringify({ items: next.items, decks: next.decks, intelligence: next.intelligence, unresolved: next.unresolved, lastImport: next.lastImport })).toBe(snapshot);
    expect(next.items[0].quantityOwned).toBe(2);
    expect(next.items[0].quantityAssigned).toBe(1);
    expect(next.items[0].binderName).toBe('Binder A');
  });

  it('does not mutate the input state', () => {
    const before = state();
    const frozen = JSON.stringify(before);
    repairCardMetadata(before, req());
    expect(JSON.stringify(before)).toBe(frozen);
  });

  it('negative control: refuses a different printing and writes nothing', () => {
    expect(() => repairCardMetadata(state(), req({ expectedCollectorNumber: '127' }))).toThrow(/not the requested printing/);
    expect(() => repairCardMetadata(state(), req({ fresh: { ...fresh, collector_number: '127' } as never }))).toThrow(/not the requested printing/);
  });

  it('negative control: refuses a stale revision (the atomic save would also reject it)', () => {
    expect(() => repairCardMetadata(state(), req({ expectedRevision: 6 }))).toThrow(/changed/);
  });

  it('refuses an authoritative record without an Oracle ID', () => {
    expect(() => repairCardMetadata(state(), req({ fresh: { ...fresh, oracle_id: undefined } as never }))).toThrow(/Oracle ID/);
  });
});
