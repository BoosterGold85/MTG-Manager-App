import { validateState } from "./collectionRepository";
import { BACKUP_FORMAT_VERSION } from "./collectionManagement";
import type { CollectionRepository, CollectionState } from "../models/collection";

// Restore reuses the authoritative IndexedDB record and its validation. It never changes the schema:
// a backup is a full CollectionState, and it is accepted only when validateState accepts it unchanged.
export const BACKUP_APPLICATION = "MTG Manager";
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

export interface ParsedBackup {
  state: CollectionState;
  applicationVersion: string;
  exportedAt: string;
  formatVersion: number;
}

export interface BackupSummary {
  revision: number;
  records: number;
  physicalCards: number;
  assigned: number;
  unassigned: number;
  metadataCards: number;
  decks: number;
  deckEntries: number;
  commanders: number;
  deckAssignments: number;
  savedCandidates: number;
  deckIntents: number;
  tagCorrections: number;
  autoAnalyses: number;
}

export interface DeckChange {
  id: string;
  name: string;
  status: "added" | "replaced" | "removed";
}

export interface RestorePreview {
  currentRevision: number;
  current: BackupSummary;
  incoming: BackupSummary;
  deckChanges: DeckChange[];
  exportedAt: string;
  applicationVersion: string;
}

const emptySummary = (): BackupSummary => ({
  revision: 0, records: 0, physicalCards: 0, assigned: 0, unassigned: 0, metadataCards: 0, decks: 0,
  deckEntries: 0, commanders: 0, deckAssignments: 0, savedCandidates: 0, deckIntents: 0,
  tagCorrections: 0, autoAnalyses: 0,
});

const fail = (message: string): never => {
  throw new Error(message);
};

// Parses and validates a backup file. Nothing is written here; any failure leaves stored data untouched.
export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) throw new Error("This backup is larger than 25 MB and cannot be restored.");
  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new Error("This file is not a valid MTG Manager backup. Choose the .json file from Export Backup.");
  }
  const data = envelope as Record<string, unknown> | null;
  if (!data || typeof data !== "object" || Array.isArray(data) || data.application !== BACKUP_APPLICATION)
    throw new Error("This file is not an MTG Manager backup. Nothing was restored.");
  const formatVersion = data.formatVersion === undefined ? 1 : data.formatVersion;
  if (typeof formatVersion !== "number" || formatVersion > BACKUP_FORMAT_VERSION)
    throw new Error("This backup was made by a newer version of MTG Manager. Update the app, then restore it. Nothing was restored.");
  if (data.schemaVersion !== 1)
    throw new Error("This backup uses a data format this version cannot read. Nothing was restored.");
  if (!data.collection || typeof data.collection !== "object" || Array.isArray(data.collection))
    throw new Error("This backup has no collection data. Nothing was restored.");
  let state: CollectionState;
  try {
    state = validateState(data.collection);
  } catch (error) {
    throw new Error(
      `This backup failed integrity checks and was not restored. ${error instanceof Error ? error.message : ""}`.trim(),
    );
  }
  return {
    state,
    applicationVersion: typeof data.applicationVersion === "string" ? data.applicationVersion : "unknown",
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : "",
    formatVersion: formatVersion as number,
  };
}

export function summarizeState(state: CollectionState | null): BackupSummary {
  if (!state) return emptySummary();
  const decks = state.decks || [];
  const summary = emptySummary();
  summary.revision = state.revision;
  summary.records = state.items.length;
  for (const item of state.items) {
    summary.physicalCards += item.quantityOwned;
    summary.assigned += item.quantityAssigned;
    summary.unassigned += item.quantityUnassigned;
  }
  summary.metadataCards = Object.keys(state.metadata).length;
  summary.decks = decks.length;
  for (const deck of decks) {
    summary.deckEntries += (deck.entries || []).length;
    summary.commanders += deck.commanders.length;
    summary.deckAssignments += deck.assignments.length;
    summary.savedCandidates += (deck.savedCandidates || []).length;
    if (deck.intelligenceIntent) summary.deckIntents += 1;
  }
  summary.tagCorrections = Object.values(state.intelligence?.overrides || {}).filter(o => o.added.length || o.suppressed.length).length;
  summary.autoAnalyses = Object.keys(state.intelligence?.auto || {}).length;
  return summary;
}

// Compares what is stored now with what the backup would replace. Decks are matched by stable id.
export function restorePreview(current: CollectionState | null, incoming: ParsedBackup): RestorePreview {
  const currentDecks = new Map((current?.decks || []).map(deck => [deck.id, deck]));
  const incomingDecks = new Map((incoming.state.decks || []).map(deck => [deck.id, deck]));
  const deckChanges: DeckChange[] = [];
  for (const [id, deck] of incomingDecks) {
    deckChanges.push({ id, name: deck.name, status: currentDecks.has(id) ? "replaced" : "added" });
  }
  for (const [id, deck] of currentDecks) {
    if (!incomingDecks.has(id)) deckChanges.push({ id, name: deck.name, status: "removed" });
  }
  return {
    currentRevision: current?.revision ?? 0,
    current: summarizeState(current),
    incoming: summarizeState(incoming.state),
    deckChanges,
    exportedAt: incoming.exportedAt,
    applicationVersion: incoming.applicationVersion,
  };
}

export interface RestoreRequest {
  backup: ParsedBackup;
  // Revision that the preview was computed against. The write is rejected if anything saved since.
  expectedRevision: number;
  // Revision of the pre-restore safeguard backup the user downloaded. It must match the expected revision.
  safeguardRevision: number | null;
  // Explicit replacement confirmation from the user.
  confirmed: boolean;
}

// Replaces the stored collection with the backup in one revision-checked atomic write.
// The incoming revision is discarded: the restored snapshot takes the next revision after the current one.
export async function restoreBackup(repository: CollectionRepository, request: RestoreRequest): Promise<CollectionState> {
  if (!request.confirmed) fail("Confirm the replacement before restoring. Nothing was restored.");
  if (request.safeguardRevision === null || request.safeguardRevision !== request.expectedRevision)
    fail("Download a fresh pre-restore backup first. Nothing was restored.");
  const next: CollectionState = { ...request.backup.state, revision: request.expectedRevision + 1 };
  await repository.save(next, request.expectedRevision);
  return next;
}
