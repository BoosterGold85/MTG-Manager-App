import { describe, it, expect } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbCollectionRepository } from '../../src/storage/collectionRepository';
import { collectionBackup, BackupTooLargeError, BACKUP_SIZE_LIMIT_BYTES } from '../../src/storage/collectionManagement';
import { parseBackup, restorePreview, recordChanges, restoreOutcome, validateBackupShape } from '../../src/storage/collectionRestore';
import { emptyCollection } from '../../src/models/collection';
import type { CollectionState } from '../../src/models/collection';
import { standardFixture } from '../standardFixture';

const repo = (name: string) => new IndexedDbCollectionRepository(name, new IDBFactory());
const populated = (): CollectionState => {
  const state: CollectionState = { ...structuredClone(standardFixture().state), revision: 1 };
  for (const item of state.items) if (item.sourceRows.length === 0) item.sourceRows = [{ Name: 'Synthetic' }];
  return state;
};

async function exportOf(state: CollectionState) {
  const r = repo(`export-${Math.random()}`);
  await r.save({ ...state, revision: 1 }, 0);
  return collectionBackup(r);
}

function envelope(mutate: (json: Record<string, unknown>) => void, state = populated()) {
  return exportOf(state).then(text => {
    const json = JSON.parse(text) as Record<string, unknown>;
    mutate(json);
    return JSON.stringify(json);
  });
}

describe('format version allow-list (Directive 008 §A)', () => {
  it('accepts a historical envelope with no formatVersion', async () => {
    const text = await envelope(json => { delete json.formatVersion; json.applicationVersion = '0.6.14'; });
    expect(parseBackup(text).formatVersion).toBe(1);
  });
  it('accepts explicit formatVersion 1', async () => {
    expect(parseBackup(await envelope(json => { json.formatVersion = 1; })).formatVersion).toBe(1);
  });
  it('accepts explicit formatVersion 2', async () => {
    expect(parseBackup(await envelope(json => { json.formatVersion = 2; })).formatVersion).toBe(2);
  });
  for (const [label, value] of [['zero', 0], ['negative', -1], ['fractional', 1.5], ['string', '2'], ['null', null], ['boolean', true], ['array', [2]]] as const) {
    it(`rejects formatVersion ${label}`, async () => {
      const text = await envelope(json => { json.formatVersion = value; });
      expect(() => parseBackup(text)).toThrow(/unsupported format version/);
    });
  }
  it('reports a newer integer format as newer, not unsupported', async () => {
    const text = await envelope(json => { json.formatVersion = 3; });
    expect(() => parseBackup(text)).toThrow(/newer version/);
  });
});

describe('shape validation beyond validateState (Directive 008 §A)', () => {
  // These mutations pass validateState (which checks only some fields) but violate the data model's types.
  const shapeCases: Array<[string, (s: CollectionState) => void]> = [
    ['card name is a number', s => { (Object.values(s.metadata)[0] as unknown as { name: unknown }).name = 5; }],
    ['card type line missing', s => { delete (Object.values(s.metadata)[0] as unknown as { typeLine?: string }).typeLine; }],
    ['colour identity contains an invalid colour', s => { (Object.values(s.metadata)[0] as unknown as { colorIdentity: string[] }).colorIdentity = ['X']; }],
    ['collection record finish is invalid', s => { (s.items[0] as unknown as { finish: string }).finish = 'shiny'; }],
    ['collection record set code is a number', s => { (s.items[0] as unknown as { setCode: unknown }).setCode = 123; }],
    ['source row contains a non-string value', s => { (s.items[0].sourceRows[0] as Record<string, unknown>).Quantity = 2; }],
    ['binder name is a number when present', s => { (s.items[0] as unknown as { binderName: unknown }).binderName = 7; }],
    ['deck decklist entry name is a number', s => { (s.decks![0].entries![0] as unknown as { name: unknown }).name = 42; }],
  ];
  for (const [name, mutate] of shapeCases) {
    it(`rejects: ${name}`, async () => {
      const state = populated();
      mutate(state);
      const text = JSON.stringify({ application: 'MTG Manager', formatVersion: 2, schemaVersion: 1, collection: state });
      expect(() => parseBackup(text)).toThrow(/failed integrity checks/);
    });
  }

  it('rejects a deck assignment that references a missing collection record', async () => {
    const state = populated();
    state.decks![0].assignments[0] = { ...state.decks![0].assignments[0], itemId: 'no-such-record' };
    const text = JSON.stringify({ application: 'MTG Manager', formatVersion: 2, schemaVersion: 1, collection: state });
    expect(() => parseBackup(text)).toThrow(/failed integrity checks/);
  });

  it('preserves an intentionally supported allocation conflict (assigned above owned while decks exist)', () => {
    const state = populated();
    state.items[0].quantityAssigned = state.items[0].quantityOwned + 1;
    state.items[0].quantityUnassigned = 0;
    expect(() => validateBackupShape(state)).not.toThrow();
  });

  it('still restores a legitimate historical state that lacks optional record fields', () => {
    const state = populated();
    for (const item of state.items) {
      delete (item as unknown as Record<string, unknown>).language;
      delete (item as unknown as Record<string, unknown>).binderType;
    }
    expect(() => validateBackupShape(state)).not.toThrow();
  });

  it('a legitimate populated state round-trips through the shape layer', async () => {
    const text = await exportOf(populated());
    expect(() => parseBackup(text)).not.toThrow();
  });
});

describe('byte-based size policy (Directive 008 §D)', () => {
  it('measures UTF-8 bytes, not JavaScript string length', async () => {
    // A string of 3-byte characters: length is 1/3 of its UTF-8 byte size.
    const padded = '漢'.repeat(Math.floor(BACKUP_SIZE_LIMIT_BYTES / 3) + 10);
    expect(padded.length * 3).toBeGreaterThan(BACKUP_SIZE_LIMIT_BYTES);
    expect(() => parseBackup(padded)).toThrow(/larger than the 25 MB limit/);
  });

  it('refuses to export a backup above the limit, with an explicit message and no file', async () => {
    const state = populated();
    state.items[0].sourceRows[0].Padding = 'x'.repeat(BACKUP_SIZE_LIMIT_BYTES + 1024);
    const fakeRepository = { load: async () => state, save: async () => {} };
    const attempt = collectionBackup(fakeRepository);
    await expect(attempt).rejects.toBeInstanceOf(BackupTooLargeError);
    await expect(attempt).rejects.toThrow(/Nothing was exported/);
  });

  it('exports compact JSON that the restore parser accepts', async () => {
    const text = await exportOf(populated());
    expect(text).not.toContain('\n  ');
    expect(() => parseBackup(text)).not.toThrow();
  });
});

describe('preview completeness (Directive 008 §E)', () => {
  it('reports record-level changes between two populated collections', () => {
    const current = populated();
    const incoming = populated();
    incoming.items = incoming.items.slice(0, 1);
    incoming.items[0].quantityOwned += 3;
    incoming.items[0].quantityUnassigned = incoming.items[0].quantityOwned - incoming.items[0].quantityAssigned;
    const changes = recordChanges(current, incoming);
    expect(changes.removed).toBe(current.items.length - 1);
    expect(changes.quantityChanged).toBe(1);
    expect(changes.added).toBe(0);
  });

  it('flags replacement of populated data with an empty backup', async () => {
    const backup = parseBackup(await exportOf(emptyCollection()));
    const preview = restorePreview(populated(), backup, 'empty.json', 123);
    expect(preview.incoming.records).toBe(0);
    expect(preview.replacesPopulated).toBe(true);
    expect(preview.fileName).toBe('empty.json');
    expect(preview.formatVersion).toBe(2);
    expect(preview.schemaVersion).toBe(1);
    expect(preview.sizeBytes).toBe(123);
  });

  it('does not flag an empty replacement of an empty store', async () => {
    const backup = parseBackup(await exportOf(emptyCollection()));
    expect(restorePreview(emptyCollection(), backup).replacesPopulated).toBe(false);
  });
});

describe('uncertain outcome read-back (Directive 008 §C)', () => {
  it('reports committed when the store holds the restored snapshot at the next revision', async () => {
    const r = repo('outcome-committed');
    const restored = { ...populated(), revision: 2 };
    await r.save({ ...emptyCollection(), revision: 1 }, 0);
    await r.save({ ...restored, revision: 2 }, 1);
    expect(await restoreOutcome(r, 1, restored)).toBe('committed');
  });
  it('reports not-committed when the store still holds the previewed revision', async () => {
    const r = repo('outcome-not');
    await r.save({ ...emptyCollection(), revision: 1 }, 0);
    expect(await restoreOutcome(r, 1, { ...populated(), revision: 2 })).toBe('not-committed');
  });
  it('reports unknown when the store cannot be read', async () => {
    const broken = { load: async () => { throw new Error('storage unavailable'); }, save: async () => {} };
    expect(await restoreOutcome(broken, 1, populated())).toBe('unknown');
  });
});

describe('validateState gap evidence (Directive 008 §A)', () => {
  it('validateState alone accepts a numeric card name; the shape layer is required to reject it', async () => {
    const { validateState } = await import('../../src/storage/collectionRepository');
    const state = populated();
    (Object.values(state.metadata)[0] as unknown as { name: unknown }).name = 5;
    expect(() => validateState(state)).not.toThrow();
    expect(() => validateBackupShape(state)).toThrow(/card metadata .* name/);
  });
});

describe('uncertain outcome classification (Directive 009 §2)', () => {
  it('a missing record after a populated preview is unknown, never reported as unchanged', async () => {
    const r = repo('missing-after-populated');
    // Nothing is stored now, but the preview represented a populated store at revision 3.
    expect(await restoreOutcome(r, 3, populated())).toBe('unknown');
  });
  it('a missing record after an empty preview is still not-committed', async () => {
    const r = repo('missing-after-empty');
    expect(await restoreOutcome(r, 0, populated())).toBe('not-committed');
  });
});
