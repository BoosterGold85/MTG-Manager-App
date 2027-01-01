import { validateState } from "./collectionRepository";
import { BACKUP_FORMAT_VERSION, BACKUP_SIZE_LIMIT_BYTES, utf8ByteLength } from "./collectionManagement";
import type { CollectionRepository, CollectionState } from "../models/collection";

// Restore reuses the authoritative IndexedDB record and its validation. It never changes the schema:
// a backup is a full CollectionState, accepted only when validateState accepts it and the shape checks below pass.
export const BACKUP_APPLICATION = "MTG Manager";

export { BACKUP_SIZE_LIMIT_BYTES, utf8ByteLength };
export const MAX_BACKUP_BYTES = BACKUP_SIZE_LIMIT_BYTES;

// Format versions this build can read. A missing formatVersion is the historical 0.6.x envelope (format 1).
export const SUPPORTED_FORMAT_VERSIONS: readonly number[] = [1, BACKUP_FORMAT_VERSION];


// Structural integrity (accepted or refused) is separate from completeness: an accepted backup may still contain
// unresolved decklist lines, decks without a linked commander, or other gaps that the user should know about.
export interface BackupCompleteness {
  unresolvedLines: { deck: string; line: string }[];
  unresolvedCommanderDecks: string[];
}

export function backupCompleteness(state: CollectionState): BackupCompleteness {
  const unresolvedLines: BackupCompleteness["unresolvedLines"] = [];
  const unresolvedCommanderDecks: string[] = [];
  for (const deck of state.decks || []) {
    for (const entry of deck.entries || []) if (entry.unresolved === true) unresolvedLines.push({ deck: deck.name, line: entry.name });
    if ((deck.format === undefined || deck.format === "commander") && !deck.commanders.length && (deck.entries || []).some(e => e.board === "commander" && e.unresolved === true))
      unresolvedCommanderDecks.push(deck.name);
  }
  return { unresolvedLines, unresolvedCommanderDecks };
}

export interface ParsedBackup {
  state: CollectionState;
  completeness: BackupCompleteness;
  applicationVersion: string;
  exportedAt: string;
  formatVersion: number;
  schemaVersion: number;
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

export interface RecordChanges {
  added: number;
  removed: number;
  quantityChanged: number;
  unchanged: number;
}

export interface RestorePreview {
  fileName: string;
  currentRevision: number;
  current: BackupSummary;
  incoming: BackupSummary;
  deckChanges: DeckChange[];
  records: RecordChanges;
  exportedAt: string;
  applicationVersion: string;
  formatVersion: number;
  schemaVersion: number;
  // True when the backup contains nothing but would replace data that is present now.
  replacesPopulated: boolean;
  sizeBytes: number;
}

const COLORS = ["W", "U", "B", "R", "G"];
const FINISHES = ["nonfoil", "foil", "etched"];

const fail = (message: string): never => {
  throw new Error(message);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

// Field-type checks that validateState does not perform. Only fields whose types are known from the data model
// are checked. Optional historical fields are type-checked only when present, so older saved states still restore.
// Allocation relationships (assigned versus owned, deck references) are NOT checked here: validateState owns them,
// and intentionally supported allocation conflicts remain valid.
export function validateBackupShape(state: CollectionState): void {
  const bad = (where: string): never => fail(`This backup failed integrity checks: ${where} has an invalid field. Nothing was restored.`);
  if (!isObject(state.metadata)) bad("card metadata");
  for (const [key, card] of Object.entries(state.metadata)) {
    if (!isObject(card)) bad(`card metadata ${key}`);
    const c = card as Record<string, unknown>;
    if (typeof c.name !== "string" || !c.name.trim()) bad(`card metadata ${key} name`);
    if (typeof c.typeLine !== "string") bad(`card metadata ${key} type line`);
    if (!Array.isArray(c.colorIdentity) || c.colorIdentity.some(color => !COLORS.includes(color as string)))
      bad(`card metadata ${key} colour identity`);
    if (c.oracleId !== undefined && typeof c.oracleId !== "string") bad(`card metadata ${key} oracle id`);
    if (c.aliases !== undefined && (!Array.isArray(c.aliases) || c.aliases.some(a => typeof a !== "string")))
      bad(`card metadata ${key} aliases`);
    if (c.layout !== undefined && typeof c.layout !== "string") bad(`card metadata ${key} layout`);
  }
  if (!isObject(state.nameMatches) || Object.values(state.nameMatches).some(v => typeof v !== "string")) bad("name matches");
  if (!Array.isArray(state.unresolved)) bad("unresolved rows");
  for (const item of state.items) {
    const record = item as unknown as Record<string, unknown>;
    if (typeof item.id !== "string" || !item.id) bad("collection record identifier");
    if (typeof item.scryfallId !== "string" || !item.scryfallId) bad("collection record card reference");
    if (typeof item.setCode !== "string") bad(`collection record ${item.id} set code`);
    if (typeof item.collectorNumber !== "string") bad(`collection record ${item.id} collector number`);
    if (!FINISHES.includes(item.finish)) bad(`collection record ${item.id} finish`);
    for (const field of ["language", "condition", "binderName", "binderType"]) {
      if (record[field] !== undefined && typeof record[field] !== "string") bad(`collection record ${item.id} ${field}`);
    }
    if (!item.sourceRows.every(row => isObject(row) && Object.values(row).every(v => typeof v === "string")))
      bad(`collection record ${item.id} source rows`);
  }
  for (const deck of state.decks || []) {
    if (typeof deck.name !== "string") bad(`deck ${deck.id} name`);
    for (const commander of deck.commanders) {
      if (typeof commander.cardIdentity !== "string" || typeof commander.scryfallId !== "string" || typeof commander.name !== "string")
        bad(`deck ${deck.id} commander`);
    }
    for (const assignment of deck.assignments) {
      if (typeof assignment.itemId !== "string") bad(`deck ${deck.id} assignment reference`);
    }
    for (const entry of deck.entries || []) {
      const unresolved = entry.unresolved === true;
      const printingOk = unresolved ? entry.scryfallId === undefined : typeof entry.scryfallId === "string";
      if (typeof entry.name !== "string" || typeof entry.cardIdentity !== "string" || !printingOk)
        bad(`deck ${deck.id} decklist entry ${entry.id}`);
    }
  }
}

// Finds the first deck or decklist line that breaks the rules validateState enforces for decklist entries, so the
// error can say where the problem is. Read-only; it never changes the backup or the stored data.
export function locateBackupProblem(collection: unknown): string | null {
  if (!isObject(collection) || !Array.isArray(collection.decks)) return null;
  const metadata = isObject(collection.metadata) ? collection.metadata : {};
  for (const [deckIndex, deck] of (collection.decks as unknown[]).entries()) {
    if (!isObject(deck)) continue;
    const deckLabel = `Deck ${deckIndex + 1} ("${String(deck.name ?? "unnamed")}")`;
    if (!Array.isArray(deck.entries)) continue;
    const seen = new Set<unknown>();
    for (const [lineIndex, entry] of (deck.entries as unknown[]).entries()) {
      const where = `${deckLabel}, decklist line ${lineIndex + 1} ("${isObject(entry) ? String(entry.name ?? "unnamed") : "unreadable"}")`;
      if (!isObject(entry)) return `${where} is not a decklist entry.`;
      if (!entry.id || seen.has(entry.id)) return `${where} has a missing or duplicate id.`;
      seen.add(entry.id);
      if (!["commander", "main", "sideboard"].includes(entry.board as string)) return `${where} has an unknown board "${String(entry.board)}".`;
      if (!Number.isSafeInteger(entry.quantity) || (entry.quantity as number) < 1) return `${where} has a quantity that is not a positive whole number.`;
      if (!entry.name || !entry.cardIdentity) return `${where} is missing its card name or identity.`;
      if (entry.unresolved === true) continue;
      if (typeof entry.scryfallId !== "string" || !entry.scryfallId)
        return `${where} has no linked printing and is not marked unresolved, so the restore check cannot accept it.`;
      if (!metadata[entry.scryfallId])
        return `${where} links to printing ${entry.scryfallId}, which has no card details in the backup.`;
    }
  }
  return null;
}

// Parses and validates a backup file. Nothing is written here; any failure leaves stored data untouched.
export function parseBackup(text: string): ParsedBackup {
  if (utf8ByteLength(text) > BACKUP_SIZE_LIMIT_BYTES)
    throw new Error("This backup is larger than the 25 MB limit, so it cannot be restored. Nothing was changed.");
  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new Error("This file is not a valid MTG Manager backup. Choose the .json file from Export Backup.");
  }
  if (!isObject(envelope) || envelope.application !== BACKUP_APPLICATION)
    throw new Error("This file is not an MTG Manager backup. Nothing was restored.");
  // Historical envelopes have no formatVersion. Otherwise only the exact supported integers are accepted.
  const formatVersion = envelope.formatVersion === undefined ? 1 : envelope.formatVersion;
  if (typeof formatVersion === "number" && Number.isInteger(formatVersion) && formatVersion > BACKUP_FORMAT_VERSION)
    throw new Error("This backup was made by a newer version of MTG Manager. Update the app, then restore it. Nothing was restored.");
  if (typeof formatVersion !== "number" || !SUPPORTED_FORMAT_VERSIONS.includes(formatVersion))
    throw new Error("This backup has an unsupported format version. Nothing was restored.");
  if (envelope.schemaVersion !== 1)
    throw new Error("This backup uses a data format this version cannot read. Nothing was restored.");
  if (!isObject(envelope.collection)) throw new Error("This backup has no collection data. Nothing was restored.");
  let state: CollectionState;
  try {
    state = validateState(envelope.collection);
    validateBackupShape(state);
  } catch (error) {
    // validateState reports only the rule, so name the deck and line that broke it when we can find them.
    const rule = error instanceof Error ? error.message : "";
    const where = locateBackupProblem(envelope.collection);
    throw new Error(
      `This backup failed integrity checks and was not restored. ${where ?? rule} Nothing was changed.`.trim(),
    );
  }
  return {
    state,
    completeness: backupCompleteness(state),
    applicationVersion: typeof envelope.applicationVersion === "string" ? envelope.applicationVersion : "unknown",
    exportedAt: typeof envelope.exportedAt === "string" ? envelope.exportedAt : "",
    formatVersion,
    schemaVersion: 1,
  };
}

export function summarizeState(state: CollectionState | null): BackupSummary {
  const summary: BackupSummary = {
    revision: 0, records: 0, physicalCards: 0, assigned: 0, unassigned: 0, metadataCards: 0, decks: 0,
    deckEntries: 0, commanders: 0, deckAssignments: 0, savedCandidates: 0, deckIntents: 0,
    tagCorrections: 0, autoAnalyses: 0,
  };
  if (!state) return summary;
  const decks = state.decks || [];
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

// Record-level differences, matched by identity of the collection record (set, number, finish, language,
// condition and binder). Quantities are compared for records present on both sides.
export function recordChanges(current: CollectionState | null, incoming: CollectionState): RecordChanges {
  const key = (item: CollectionState["items"][number]) => [item.scryfallId, item.setCode, item.collectorNumber, item.finish, item.language, item.condition, item.binderName, item.binderType].join("|");
  const now = new Map((current?.items || []).map(item => [key(item), item.quantityOwned]));
  const next = new Map(incoming.items.map(item => [key(item), item.quantityOwned]));
  const changes: RecordChanges = { added: 0, removed: 0, quantityChanged: 0, unchanged: 0 };
  for (const [k, quantity] of next) {
    if (!now.has(k)) changes.added += 1;
    else if (now.get(k) !== quantity) changes.quantityChanged += 1;
    else changes.unchanged += 1;
  }
  for (const k of now.keys()) if (!next.has(k)) changes.removed += 1;
  return changes;
}

// Compares what is stored now with what the backup would replace. Decks are matched by stable id.
export function restorePreview(current: CollectionState | null, incoming: ParsedBackup, fileName = "", sizeBytes = 0): RestorePreview {
  const currentDecks = new Map((current?.decks || []).map(deck => [deck.id, deck]));
  const incomingDecks = new Map((incoming.state.decks || []).map(deck => [deck.id, deck]));
  const deckChanges: DeckChange[] = [];
  for (const [id, deck] of incomingDecks) {
    deckChanges.push({ id, name: deck.name, status: currentDecks.has(id) ? "replaced" : "added" });
  }
  for (const [id, deck] of currentDecks) {
    if (!incomingDecks.has(id)) deckChanges.push({ id, name: deck.name, status: "removed" });
  }
  const currentSummary = summarizeState(current);
  const incomingSummary = summarizeState(incoming.state);
  return {
    fileName,
    currentRevision: current?.revision ?? 0,
    current: currentSummary,
    incoming: incomingSummary,
    deckChanges,
    records: recordChanges(current, incoming.state),
    exportedAt: incoming.exportedAt,
    applicationVersion: incoming.applicationVersion,
    formatVersion: incoming.formatVersion,
    schemaVersion: incoming.schemaVersion,
    replacesPopulated: currentSummary.records > 0 || currentSummary.decks > 0,
    sizeBytes,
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

// After a restore request fails, the outcome may be uncertain (the write could have committed before the error
// surfaced). Reads the store back to decide what the user can be told.
export async function restoreOutcome(
  repository: CollectionRepository,
  expectedRevision: number,
  restored: CollectionState,
): Promise<"committed" | "not-committed" | "unknown"> {
  try {
    const stored = await repository.load();
    // A missing record is only "nothing stored" when the previewed store was empty. If the preview showed
    // populated data, a missing record cannot be read as "unchanged".
    if (!stored) return expectedRevision === 0 ? "not-committed" : "unknown";
    if (stored.revision === expectedRevision + 1 && JSON.stringify({ ...stored, revision: 0 }) === JSON.stringify({ ...restored, revision: 0 }))
      return "committed";
    if (stored.revision === expectedRevision) return "not-committed";
    return "unknown";
  } catch {
    return "unknown";
  }
}


// Export never depends on this check: a backup is always written. The result tells the user whether this build can
// read the file back, and what the file still contains that needs attention (structural problems, unresolved lines).
export function roundTripBackup(text: string): { restorable: true; completeness: BackupCompleteness } | { restorable: false; reason: string } {
  try {
    const parsed = parseBackup(text);
    return { restorable: true, completeness: parsed.completeness };
  } catch (error) {
    return { restorable: false, reason: error instanceof Error ? error.message : "The backup could not be read back." };
  }
}
