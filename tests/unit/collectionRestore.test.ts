import { describe, it, expect } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { version as packageVersion } from '../../package.json';
import { IndexedDbCollectionRepository, validateState } from '../../src/storage/collectionRepository';
import { collectionBackup } from '../../src/storage/collectionManagement';
import {
  parseBackup, restoreBackup, restorePreview, summarizeState, MAX_BACKUP_BYTES,
} from '../../src/storage/collectionRestore';
import { emptyCollection } from '../../src/models/collection';
import type { CollectionState } from '../../src/models/collection';
import { standardFixture } from '../standardFixture';

const repo = (name: string) => new IndexedDbCollectionRepository(name, new IDBFactory());

// A realistic saved state: decklist entries, physical-copy assignments, a commander, tag corrections,
// auto analyses, saved upgrade candidates and a deck intent.
function richState(): CollectionState {
  const f = standardFixture();
  const state = structuredClone(f.state);
  state.revision = 7;
  const deck = state.decks![0];
  deck.savedCandidates = [{
    id: 'candidate-1', intent: 'improve', candidateIdentity: 'candidate-identity', candidateName: 'Saved Candidate',
    createdAt: '2026-11-01T00:00:00.000Z',
  }];
  deck.intelligenceIntent = { plan: 'Blink value with a stable mana base', target: 'casual' };
  const identity = Object.keys(state.intelligence!.auto)[0];
  state.intelligence!.overrides[identity] = { added: ['manual-tag'], suppressed: [] };
  return state;
}

// Stores a state in a fresh repository through a valid revision step (0 -> 1).
async function stored(state: CollectionState, name = 'source') {
  const repository = repo(name);
  await repository.save({ ...state, revision: 1 }, 0);
  return repository;
}

// Seeds an empty store at revision 1 and returns that revision.
async function seedEmpty(repository: IndexedDbCollectionRepository) {
  await repository.save({ ...emptyCollection(), revision: 1 }, 0);
  return 1;
}

describe('backup envelope', () => {
  it('stamps the real application version and the format version', async () => {
    const json = JSON.parse(await collectionBackup(await stored(richState())));
    expect(json.application).toBe('MTG Manager');
    expect(json.applicationVersion).toBe(packageVersion);
    expect(json.applicationVersion).not.toBe('0.6.14');
    expect(json.formatVersion).toBe(2);
    expect(json.schemaVersion).toBe(1);
  });

  it('writes an empty collection when nothing is stored', async () => {
    const json = JSON.parse(await collectionBackup(repo('empty')));
    expect(json.collection).toEqual(emptyCollection());
  });
});

describe('lossless restore', () => {
  it('round-trips decks, assignments, candidates, intent, tag corrections and records unchanged', async () => {
    const original = richState();
    const source = await stored(original);
    const backup = parseBackup(await collectionBackup(source));

    const target = repo('target');
    const rev = await seedEmpty(target);
    const restored = await restoreBackup(target, {
      backup, expectedRevision: rev, safeguardRevision: rev, confirmed: true,
    });

    const loaded = await target.load();
    expect(loaded).toEqual(restored);
    // Everything except the revision is identical to the backed-up snapshot.
    const restoredRest: Partial<CollectionState> = { ...restored };
    const originalRest: Partial<CollectionState> = { ...original };
    delete restoredRest.revision;
    delete originalRest.revision;
    expect(restoredRest).toEqual(originalRest);
    expect(loaded!.decks![0].savedCandidates).toEqual(original.decks![0].savedCandidates);
    expect(loaded!.decks![0].intelligenceIntent).toEqual(original.decks![0].intelligenceIntent);
    expect(loaded!.intelligence).toEqual(original.intelligence);
    expect(loaded!.decks![0].assignments).toEqual(original.decks![0].assignments);
    expect(loaded!.items).toEqual(original.items);
    expect(loaded!.metadata).toEqual(original.metadata);
  });

  it('bumps the revision exactly once after the current one, ignoring the backup revision', async () => {
    const backup = parseBackup(await collectionBackup(await stored(richState())));
    const target = repo('revision');
    const rev = await seedEmpty(target); // Stored at revision 1; preview taken at 1.
    const restored = await restoreBackup(target, {
      backup, expectedRevision: rev, safeguardRevision: rev, confirmed: true,
    });
    expect(restored.revision).toBe(rev + 1);
    expect((await target.load())!.revision).toBe(rev + 1);
  });

  it('restores an older 0.6.x backup without a format version', async () => {
    const json = JSON.parse(await collectionBackup(await stored(richState())));
    delete json.formatVersion;
    json.applicationVersion = '0.6.14';
    const backup = parseBackup(JSON.stringify(json));
    expect(backup.formatVersion).toBe(1);
    expect(backup.applicationVersion).toBe('0.6.14');
    expect(backup.state.items.length).toBeGreaterThan(0);
  });

  it('replaces existing data with an empty backup, so a cleared collection restores as cleared', async () => {
    const backup = parseBackup(await collectionBackup(repo('blank')));
    const target = await stored(richState(), 'replace');
    const current = (await target.load())!;
    await restoreBackup(target, { backup, expectedRevision: current.revision, safeguardRevision: current.revision, confirmed: true });
    const loaded = (await target.load())!;
    expect(loaded.items).toEqual([]);
    expect(loaded.decks ?? []).toEqual([]);
  });
});

describe('rejection never changes stored data', () => {
  async function expectUnchanged(text: string, message: RegExp) {
    expect(() => parseBackup(text)).toThrow(message);
  }

  it('rejects non-JSON, foreign files and unsupported formats', async () => {
    await expectUnchanged('not json', /not a valid MTG Manager backup/);
    await expectUnchanged(JSON.stringify({ application: 'Other' }), /not an MTG Manager backup/);
    await expectUnchanged(JSON.stringify({ application: 'MTG Manager', formatVersion: 3, schemaVersion: 1, collection: emptyCollection() }), /newer version/);
    await expectUnchanged(JSON.stringify({ application: 'MTG Manager', formatVersion: 2, schemaVersion: 2, collection: emptyCollection() }), /data format this version cannot read/);
    await expectUnchanged(JSON.stringify({ application: 'MTG Manager', formatVersion: 2, schemaVersion: 1 }), /no collection data/);
    await expectUnchanged(JSON.stringify(null), /not an MTG Manager backup/);
  });

  it('rejects a backup whose allocation totals are inconsistent, without writing', async () => {
    const json = JSON.parse(await collectionBackup(await stored(richState())));
    json.collection.items[0].quantityAssigned = 99; // Breaks the owned/assigned/unassigned invariant.
    await expectUnchanged(JSON.stringify(json), /failed integrity checks/);
  });

  it('rejects oversized files', () => {
    const oversized = 'x'.repeat(MAX_BACKUP_BYTES + 1);
    expect(() => parseBackup(oversized)).toThrow(/larger than the 25 MB limit/);
  });

  it('refuses without explicit confirmation', async () => {
    const backup = parseBackup(await collectionBackup(await stored(richState())));
    const target = repo('unconfirmed');
    const rev = await seedEmpty(target);
    await expect(restoreBackup(target, { backup, expectedRevision: rev, safeguardRevision: rev, confirmed: false }))
      .rejects.toThrow(/Confirm the replacement/);
    expect((await target.load())!.items).toEqual([]);
  });

  it('refuses without a pre-restore backup taken at the same revision', async () => {
    const backup = parseBackup(await collectionBackup(await stored(richState())));
    const target = repo('no-safeguard');
    const rev = await seedEmpty(target);
    await expect(restoreBackup(target, { backup, expectedRevision: rev, safeguardRevision: null, confirmed: true }))
      .rejects.toThrow(/pre-restore backup first/);
    await expect(restoreBackup(target, { backup, expectedRevision: rev, safeguardRevision: rev + 4, confirmed: true }))
      .rejects.toThrow(/pre-restore backup first/);
    expect((await target.load())!.items).toEqual([]);
  });

  it('rejects a stale write when the collection changed after the preview, leaving the newer data intact', async () => {
    const backup = parseBackup(await collectionBackup(await stored(richState())));
    const target = repo('stale');
    const previewed = await seedEmpty(target); // The user previewed at revision 1.
    const newer = { ...emptyCollection(), revision: previewed + 1 };
    await target.save(newer, previewed); // Another tab saved revision 2 before the restore.
    await expect(restoreBackup(target, { backup, expectedRevision: previewed, safeguardRevision: previewed, confirmed: true }))
      .rejects.toThrow();
    expect(await target.load()).toEqual(newer);
  });
});

describe('restore preview', () => {
  it('compares counts and matches decks by stable id', async () => {
    const incoming = parseBackup(await collectionBackup(await stored(richState())));
    const current = richState();
    current.revision = 4;
    const storedDeck = richState().decks![0];
    // Same id as a backup deck (replaced), plus one that only exists on this device (removed).
    current.decks = [storedDeck, { ...storedDeck, id: 'deck-only-here', name: 'Only here' }];
    const preview = restorePreview(current, incoming);

    expect(preview.currentRevision).toBe(4);
    expect(preview.incoming.decks).toBe(richState().decks!.length);
    expect(preview.incoming.savedCandidates).toBe(1);
    expect(preview.incoming.deckIntents).toBe(1);
    expect(preview.incoming.physicalCards).toBe(
      richState().items.reduce((total, item) => total + item.quantityOwned, 0),
    );
    expect(preview.deckChanges).toContainEqual({ id: 'deck-only-here', name: 'Only here', status: 'removed' });
    for (const deck of richState().decks!) {
      expect(preview.deckChanges).toContainEqual({ id: deck.id, name: deck.name, status: 'replaced' });
    }
  });

  it('summarizes an empty store as zero and reports added decks', async () => {
    const incoming = parseBackup(await collectionBackup(await stored(richState())));
    expect(summarizeState(null).records).toBe(0);
    const preview = restorePreview(null, incoming);
    expect(preview.current.records).toBe(0);
    expect(preview.deckChanges.every(change => change.status === 'added')).toBe(true);
  });
});

describe('restored state validity', () => {
  it('restored state passes the storage validator', async () => {
    const backup = parseBackup(await collectionBackup(await stored(richState())));
    expect(() => validateState(backup.state)).not.toThrow();
  });
});
