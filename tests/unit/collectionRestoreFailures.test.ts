import { describe, it, expect, vi, afterEach } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { IndexedDbCollectionRepository } from '../../src/storage/collectionRepository';
import { collectionBackup } from '../../src/storage/collectionManagement';
import { parseBackup, restoreBackup, restorePreview } from '../../src/storage/collectionRestore';
import { emptyCollection } from '../../src/models/collection';
import type { CollectionState } from '../../src/models/collection';
import { standardFixture } from '../standardFixture';

const repo = (name: string) => new IndexedDbCollectionRepository(name, new IDBFactory());

function populated(): CollectionState {
  const state = structuredClone(standardFixture().state);
  return { ...state, revision: 1 };
}

async function storeAt(state: CollectionState, name: string) {
  const repository = repo(name);
  await repository.save({ ...state, revision: 1 }, 0);
  return repository;
}

// Validates a mutated backup envelope through the real parser, returning the thrown message.
function parseMutated(mutate: (collection: Record<string, unknown>) => void, envelope: Record<string, unknown> = {}) {
  return storeAt(populated(), `mutate-${Math.random()}`).then(collectionBackup).then(async (text) => {
    const json = JSON.parse(text);
    mutate(json.collection);
    return () => parseBackup(JSON.stringify({ ...json, ...envelope }));
  });
}

afterEach(() => { vi.restoreAllMocks(); });

describe('duplicate confirmation', () => {
  it('two concurrent confirmations produce exactly one restoration transaction', async () => {
    const backup = parseBackup(await collectionBackup(await storeAt(populated(), 'source')));
    const target = repo('duplicate');
    await target.save({ ...emptyCollection(), revision: 1 }, 0);
    const save = vi.spyOn(target, 'save');
    const request = { backup, expectedRevision: 1, safeguardRevision: 1, confirmed: true };

    const results = await Promise.allSettled([restoreBackup(target, request), restoreBackup(target, request)]);

    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    expect(save).toHaveBeenCalledTimes(2); // Both attempt; the stale second is rejected by revision.
    expect((await target.load())!.revision).toBe(2); // Revision moved exactly once.
  });
});

describe('transaction failure', () => {
  it('a failed write leaves the existing authoritative data untouched', async () => {
    const before = populated();
    const target = await storeAt(before, 'failing');
    const backup = parseBackup(await collectionBackup(await storeAt(emptyCollection(), 'empty-backup')));
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('Simulated write failure', 'AbortError');
    });

    await expect(restoreBackup(target, { backup, expectedRevision: 1, safeguardRevision: 1, confirmed: true })).rejects.toThrow();
    vi.restoreAllMocks();
    expect(await target.load()).toEqual({ ...before, revision: 1 });
  });
});

describe('cancellation before commit', () => {
  it('parsing and previewing never write', async () => {
    const backup = parseBackup(await collectionBackup(await storeAt(populated(), 'source')));
    const target = await storeAt(emptyCollection(), 'cancel');
    const save = vi.spyOn(target, 'save');

    restorePreview(await target.load(), backup);
    // The user closes the dialog here: no restore request is ever made.
    expect(save).not.toHaveBeenCalled();
    expect((await target.load())!.items).toEqual([]);
  });
});

describe('invalid quantities and broken references write nothing', () => {
  const cases: Array<[string, (c: Record<string, unknown>) => void]> = [
    ['negative owned quantity', c => { (c.items as Array<Record<string, number>>)[0].quantityOwned = -1; }],
    ['fractional owned quantity', c => { (c.items as Array<Record<string, number>>)[0].quantityOwned = 1.5; }],
    ['assigned copies exceed owned without decks', c => {
      const item = (c.items as Array<Record<string, number>>)[0];
      delete c.decks; item.quantityAssigned = item.quantityOwned + 1; item.quantityUnassigned = 0;
    }],
    ['unassigned total disagrees with owned minus assigned', c => { (c.items as Array<Record<string, number>>)[0].quantityUnassigned = 99; }],
    ['collection record references missing card metadata', c => { (c.items as Array<Record<string, string>>)[0].scryfallId = 'no-such-card'; }],
    ['deck entry references missing card metadata', c => {
      (c.decks as Array<{ entries: Array<{ scryfallId: string }> }>)[0].entries[0].scryfallId = 'no-such-card';
    }],
  ];
  for (const [name, mutate] of cases) {
    it(`rejects ${name}`, async () => {
      const load = await parseMutated(mutate);
      expect(load).toThrow(/failed integrity checks/);
    });
  }
});

describe('unsupported envelope and state schema versions', () => {
  it('rejects a state schema other than 1 inside the collection payload', async () => {
    const load = await parseMutated(c => { c.schemaVersion = 2; });
    expect(load).toThrow();
  });
  it('rejects a schema version written as a string', async () => {
    const json = JSON.parse(await collectionBackup(repo('string-schema')));
    json.schemaVersion = '1';
    expect(() => parseBackup(JSON.stringify(json))).toThrow(/data format/);
  });
  it('rejects an envelope from a newer format', async () => {
    const json = JSON.parse(await collectionBackup(repo('newer')));
    json.formatVersion = 99;
    expect(() => parseBackup(JSON.stringify(json))).toThrow(/newer version/);
  });
});

describe('empty backups replacing populated collections', () => {
  it('replaces every record and deck with the empty backup, after a current-revision safeguard', async () => {
    const target = await storeAt(populated(), 'populated');
    const empty = parseBackup(await collectionBackup(repo('blank-source')));
    const current = (await target.load())!;
    await restoreBackup(target, { backup: empty, expectedRevision: current.revision, safeguardRevision: current.revision, confirmed: true });
    const loaded = (await target.load())!;
    expect(loaded.items).toEqual([]);
    expect(loaded.decks ?? []).toEqual([]);
    expect(loaded.revision).toBe(current.revision + 1);
  });
});
