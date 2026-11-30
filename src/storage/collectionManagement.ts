import { version as applicationVersion } from '../../package.json';
import { emptyCollection } from '../models/collection';
import type { CollectionRepository, CollectionState } from '../models/collection';

export function collectionStats(state: CollectionState | null) {
  return (state?.items || []).reduce((total, item) => ({
    records: total.records + 1,
    owned: total.owned + item.quantityOwned,
    assigned: total.assigned + item.quantityAssigned,
    unassigned: total.unassigned + item.quantityUnassigned,
  }), { records: 0, owned: 0, assigned: 0, unassigned: 0 });
}

// Decklist entries and unowned commanders keep their canonical card references through a clear.
function deckMetadata(state: CollectionState) {
  const ids = new Set((state.decks || []).flatMap(d => [...(d.entries || []).map(e => e.scryfallId), ...d.commanders.map(c => c.scryfallId)]));
  return Object.fromEntries(Object.entries(state.metadata).filter(([id]) => ids.has(id)));
}

// Use the same revision-checked atomic snapshot write as the importer.
export async function changeCollection(repository: CollectionRepository, base: CollectionState,
  action: { type: 'remove'; ids: string[] } | { type: 'clear' }) {
  const affected = action.type === 'clear' ? base.items : base.items.filter(i=>action.ids.includes(i.id));
  if (affected.some(i=>i.quantityAssigned>0)) throw new Error('Copies are assigned to decks. Remove those assignments or delete the decks before removing collection records.');
  const removed = new Set(action.type === 'remove' ? action.ids : []);
  const next: CollectionState = action.type === 'clear'
    ? { ...emptyCollection(), ...(base.decks ? {decks: base.decks, metadata: deckMetadata(base)} : {}), revision: base.revision + 1 }
    : { ...base, revision: base.revision + 1,
        items: base.items.filter(item => !removed.has(item.id)) };
  await repository.save(next, base.revision);
  return next;
}

// formatVersion 2 marks backups written with the restore-capable envelope. Older 0.6.x backups
// have the same `collection` payload without it and remain restorable.
export const BACKUP_FORMAT_VERSION = 2;

// One size policy for export AND restore: a file larger than this is never produced, so every exported
// backup can be restored by this implementation. Measured as UTF-8 bytes (see docs/BACKUP-SIZE-EVIDENCE.md).
export const BACKUP_SIZE_LIMIT_BYTES = 25 * 1024 * 1024;

export const utf8ByteLength = (text: string) => new TextEncoder().encode(text).byteLength;

export class BackupTooLargeError extends Error {
  constructor(public readonly bytes: number) {
    super(`This collection is too large to export as a restorable backup (${(bytes / 1048576).toFixed(1)} MB; the limit is 25 MB). Nothing was exported, and your collection has not been changed.`);
    this.name = 'BackupTooLargeError';
  }
}

// Compact encoding: same JSON, without indentation, which is about a third smaller at realistic sizes.
export async function collectionBackup(repository: CollectionRepository) {
  const state = await repository.load() || emptyCollection();
  const json = JSON.stringify({ application: 'MTG Manager', applicationVersion,
    formatVersion: BACKUP_FORMAT_VERSION, exportedAt: new Date().toISOString(),
    schemaVersion: state.schemaVersion, collection: state });
  const bytes = utf8ByteLength(json);
  if (bytes > BACKUP_SIZE_LIMIT_BYTES) throw new BackupTooLargeError(bytes);
  return json;
}
