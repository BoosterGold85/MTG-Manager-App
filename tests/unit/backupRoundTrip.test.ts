import { describe, it, expect } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbCollectionRepository, validateState } from '../../src/storage/collectionRepository';
import { collectionBackup } from '../../src/storage/collectionManagement';
import { parseBackup, roundTripBackup, backupCompleteness } from '../../src/storage/collectionRestore';
import { emptyCollection } from '../../src/models/collection';
import type { CollectionState } from '../../src/models/collection';

// Synthetic fixtures only. Every card and deck here is invented for the test.
const card = (id: string, name: string, oracleId: string) => ({
  scryfallId: id, name, oracleId, typeLine: 'Creature — Test', colorIdentity: ['G'], manaValue: 2, oracleText: '',
  setCode: 'tst', collectorNumber: '1', legalities: { commander: 'legal' }, aliases: [],
} as unknown as CollectionState['metadata'][string]);

function base(): CollectionState {
  const state = emptyCollection() as unknown as CollectionState;
  state.revision = 1;
  state.metadata = { 'sc-commander': card('sc-commander', 'Test Commander', 'oid-cmd'), 'sc-card': card('sc-card', 'Test Card', 'oid-card') };
  state.items = [{
    id: 'item-1', scryfallId: 'sc-card', setCode: 'tst', collectorNumber: '1', finish: 'nonfoil', language: 'en', condition: 'nm',
    binderName: 'bulk', binderType: '', quantityOwned: 2, quantityAssigned: 1, quantityUnassigned: 1, sourceRows: [{ name: 'Test Card' }],
  }] as unknown as CollectionState['items'];
  state.decks = [{
    id: 'deck-1', name: 'Synthetic Deck', format: 'commander',
    commanders: [{ scryfallId: 'sc-commander', name: 'Test Commander', cardIdentity: 'oid-cmd', colorIdentity: ['G'], entryId: 'deck-1:1' }],
    assignments: [{ itemId: 'item-1', quantity: 1, entryId: 'deck-1:2' }],
    entries: [
      { id: 'deck-1:1', board: 'commander', quantity: 1, name: 'Test Commander', cardIdentity: 'oid-cmd', scryfallId: 'sc-commander' },
      { id: 'deck-1:2', board: 'main', quantity: 1, name: 'Test Card', cardIdentity: 'oid-card', scryfallId: 'sc-card' },
    ],
    importIssues: [], source: { kind: 'manabox-text', importedAt: '2027-01-01T00:00:00.000Z' },
    createdAt: '2027-01-01T00:00:00.000Z', modifiedAt: '2027-01-01T00:00:00.000Z',
  }] as unknown as CollectionState['decks'];
  return state;
}

// Build the backup text through the app's own export function, using the app's own repository.
async function exportText(state: CollectionState, name: string) {
  const repo = new IndexedDbCollectionRepository(name, new IDBFactory());
  await repo.save(state, 0);
  return collectionBackup(repo);
}

describe('backup export to restore round trip (synthetic)', () => {
  it('a valid collection exports and restores', async () => {
    const text = await exportText(base(), 'rt-valid');
    const parsed = parseBackup(text);
    expect(parsed.state.decks).toHaveLength(1);
    expect(parsed.completeness.unresolvedLines).toEqual([]);
    expect(roundTripBackup(text).restorable).toBe(true);
  });

  it('an unresolved decklist line is kept through export and restore, and reported as incomplete', async () => {
    const state = base();
    state.decks![0].entries!.push({ id: 'deck-1:3', board: 'main', quantity: 1, name: 'Unknown Card', cardIdentity: 'name:unknown card', unresolved: true } as never);
    const text = await exportText(state, 'rt-unresolved');
    const parsed = parseBackup(text);
    const entry = parsed.state.decks![0].entries!.find(e => e.id === 'deck-1:3')!;
    expect(entry.name).toBe('Unknown Card');
    expect(entry.scryfallId).toBeUndefined();
    expect(parsed.completeness.unresolvedLines).toEqual([{ deck: 'Synthetic Deck', line: 'Unknown Card' }]);
  });

  it('an unresolved commander keeps its deck restorable and is reported, not dropped', async () => {
    const state = base();
    state.decks![0].commanders = [];
    state.decks![0].entries![0] = { id: 'deck-1:1', board: 'commander', quantity: 1, name: 'Unknown Commander', cardIdentity: 'name:unknown commander', unresolved: true } as never;
    state.decks![0].assignments = [{ itemId: 'item-1', quantity: 1, entryId: 'deck-1:2' }];
    const text = await exportText(state, 'rt-commander');
    const parsed = parseBackup(text);
    expect(parsed.state.decks![0].entries![0].name).toBe('Unknown Commander');
    expect(parsed.completeness.unresolvedCommanderDecks).toEqual(['Synthetic Deck']);
  });

  it('owned copies can never be allocated to an unresolved line', () => {
    const state = base();
    state.decks![0].entries![1] = { ...state.decks![0].entries![1], unresolved: true, scryfallId: undefined } as never;
    expect(() => validateState(JSON.parse(JSON.stringify(state)))).toThrow(/inconsistent/);
  });

  it('an unresolved line that still names a printing is refused', () => {
    const state = base();
    state.decks![0].entries!.push({ id: 'deck-1:3', board: 'main', quantity: 1, name: 'Bad', cardIdentity: 'name:bad', scryfallId: 'sc-card', unresolved: true } as never);
    expect(() => validateState(JSON.parse(JSON.stringify(state)))).toThrow(/inconsistent/);
  });

  it('a resolved line without a printing is still refused (structural integrity stays strict)', () => {
    const state = base();
    state.decks![0].entries!.push({ id: 'deck-1:3', board: 'main', quantity: 1, name: 'Missing', cardIdentity: 'name:missing' } as never);
    expect(() => validateState(JSON.parse(JSON.stringify(state)))).toThrow(/inconsistent/);
  });

  it('allocation totals are still checked strictly', async () => {
    const state = base();
    state.items[0].quantityAssigned = 2;
    state.items[0].quantityUnassigned = 0;
    const text = JSON.stringify({ application: 'MTG Manager', applicationVersion: '0', formatVersion: 2, exportedAt: '2027-01-01T00:00:00.000Z', schemaVersion: 1, collection: state });
    expect(roundTripBackup(text).restorable).toBe(false);
  });

  it('export still succeeds for a collection with unresolved lines, and its round trip is reported', async () => {
    const state = base();
    state.decks![0].entries!.push({ id: 'deck-1:3', board: 'main', quantity: 1, name: 'Unknown Card', cardIdentity: 'name:unknown card', unresolved: true } as never);
    const text = await exportText(state, 'rt-export-ok');
    expect(typeof text).toBe('string');
    const check = roundTripBackup(text);
    expect(check.restorable).toBe(true);
    if (check.restorable) expect(backupCompleteness(parseBackup(text).state).unresolvedLines).toHaveLength(1);
  });

  it('a file that is not a backup is reported, not silently accepted', () => {
    const check = roundTripBackup('{"application":"Other"}');
    expect(check.restorable).toBe(false);
  });
});
