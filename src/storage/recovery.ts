import { validateState } from "./collectionRepository";
import { validateBackupShape, utf8ByteLength } from "./collectionRestore";
import type { CollectionState } from "../models/collection";

// ENG-016 storage core. Reads the stored record WITHOUT validation, classifies it, preserves it in a defined
// canonical encoding, and replaces it atomically only when the damaged value is unchanged. It never deletes
// or recreates the database, and it never widens normal validation.

export const DB_NAME = "mtg-manager-collection";
export const DB_VERSION = 1;
export const STORE = "state";
export const KEY = "collection";
export const MAX_PRESERVED_BYTES = 25 * 1024 * 1024;
export const CONFIRMATION_PHRASE = "REPLACE DAMAGED DATA";

// A storage access failure. Never treated as corruption.
export class RecoveryAccessError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "RecoveryAccessError";
  }
}

// Canonicalization refused: preservation cannot be demonstrated for this value.
export class PreservationRefused extends Error {
  constructor(public readonly reason: string) {
    super(`The damaged data cannot be preserved exactly: ${reason}. Nothing was changed.`);
    this.name = "PreservationRefused";
  }
}

// The stored value changed between preservation and replacement. Nothing was written.
export class DamagedDataChanged extends Error {
  constructor() {
    super("The damaged data changed after it was preserved, so nothing was replaced. Start the recovery again.");
    this.name = "DamagedDataChanged";
  }
}

export type Classification =
  | { kind: "missing" }
  | { kind: "future-schema"; schemaVersion: unknown }
  | { kind: "corrupt"; reason: string }
  | { kind: "valid" };

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// Classifies a raw stored value. Only a readable value that fails validation is corruption. A newer schema
// version is not corruption. A missing record is not corruption.
export function classifyRecord(raw: unknown): Classification {
  if (raw === undefined) return { kind: "missing" };
  if (isPlainObject(raw) && typeof raw.schemaVersion === "number" && Number.isFinite(raw.schemaVersion) && raw.schemaVersion > 1)
    return { kind: "future-schema", schemaVersion: raw.schemaVersion };
  try {
    const state = validateState(raw);
    validateBackupShape(state);
    return { kind: "valid" };
  } catch (error) {
    return { kind: "corrupt", reason: error instanceof Error ? error.message : "unreadable value" };
  }
}

// Opens the database with the same name, version and store as the repository, but never validates content.
// Any failure here is an access failure, not corruption.
export function openRawDatabase(factory: IDBFactory = globalThis.indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(new RecoveryAccessError("Browser storage is unavailable. Nothing was changed. Try again.", { cause: error }));
      return;
    }
    request.onupgradeneeded = () => {
      // Matches IndexedDbCollectionRepository: a fresh database gets the same store.
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(new RecoveryAccessError("Browser storage could not be opened. Nothing was changed. Try again.", { cause: request.error }));
    request.onblocked = () => reject(new RecoveryAccessError("Another MTG Manager tab is blocking storage. Close other tabs and try again."));
    request.onsuccess = () => resolve(request.result);
  });
}

// Reads the raw stored value once, without validation.
export async function readRawRecord(factory: IDBFactory = globalThis.indexedDB): Promise<unknown> {
  const db = await openRawDatabase(factory);
  try {
    return await new Promise<unknown>((resolve, reject) => {
      let result: unknown;
      const tx = db.transaction(STORE, "readonly");
      tx.objectStore(STORE).get(KEY).onsuccess = event => { result = (event.target as IDBRequest).result; };
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(new RecoveryAccessError("Browser storage could not be read. Nothing was changed. Try again.", { cause: tx.error }));
    });
  } finally {
    db.close();
  }
}

// Canonical structured-value encoding. Every node is a one-key tagged object, so the text is unambiguous:
//   {"u":0} undefined · {"l":0} null · {"b":true|false} boolean · {"n":"<exact number>"} number
//   {"s":<JSON string>} string
//   {"o":[[<JSON key>,node],...],"i":<id>} plain object, keys sorted, id assigned on first encounter
//   {"a":[node,...],"i":<id>} array, id assigned on first encounter
//   {"r":<id>} a later occurrence of an object already encoded (shared reference or cycle), exactly as
//              structured clone preserves it; ids follow the deterministic traversal order.
// Preserved exactly: undefined (distinct from null and from a missing key), NaN, Infinity, -Infinity, negative
// zero (distinct from zero), shared references and cycles.
// Refused (preservation cannot be demonstrated): sparse arrays, arrays with extra properties, accessors,
// non-enumerable or symbol-keyed properties, BigInt, symbols, functions and non-plain objects (Date, Map, Set,
// typed arrays, class instances).
export function canonicalize(value: unknown): string {
  const ids = new Map<object, number>();
  const refuse = (reason: string): never => { throw new PreservationRefused(reason); };

  const encode = (v: unknown): string => {
    if (v === undefined) return '{"u":0}';
    if (v === null) return '{"l":0}';
    switch (typeof v) {
      case "boolean": return `{"b":${v ? "true" : "false"}}`;
      case "number": return `{"n":${JSON.stringify(Object.is(v, -0) ? "-0" : String(v))}}`;
      case "string": return `{"s":${JSON.stringify(v)}}`;
      case "bigint": return refuse("a BigInt value is present");
      case "symbol": return refuse("a symbol value is present");
      case "function": return refuse("a function value is present");
    }
    const object = v as object;
    const known = ids.get(object);
    if (known !== undefined) return `{"r":${known}}`;
    const id = ids.size + 1;
    ids.set(object, id);

    if (Array.isArray(object)) {
      if (Object.getPrototypeOf(object) !== Array.prototype) refuse("an array has an unsupported prototype");
      if (Object.getOwnPropertySymbols(object).length > 0) refuse("an array has a symbol property");
      const names = Object.getOwnPropertyNames(object);
      if (names.length !== object.length + 1) refuse("an array has extra or missing properties (sparse or annotated)");
      const items: string[] = [];
      for (let i = 0; i < object.length; i++) {
        if (!Object.prototype.hasOwnProperty.call(object, i)) refuse("a sparse array has a hole");
        const desc = Object.getOwnPropertyDescriptor(object, i)!;
        if (!("value" in desc)) refuse("an array element is an accessor");
        if (!desc.enumerable) refuse("an array element is not enumerable");
        items.push(encode(desc.value));
      }
      return `{"a":[${items.join(",")}],"i":${id}}`;
    }
    const proto = Object.getPrototypeOf(object);
    if (proto !== Object.prototype && proto !== null) refuse("an object has a non-plain prototype (for example a date, map, set or class instance)");
    if (Object.getOwnPropertySymbols(object).length > 0) refuse("an object has a symbol-keyed property");
    const descriptors = Object.getOwnPropertyDescriptors(object);
    for (const key of Object.getOwnPropertyNames(descriptors)) {
      const desc = descriptors[key];
      if (!("value" in desc)) refuse(`the property "${key}" is an accessor`);
      if (!desc.enumerable) refuse(`the property "${key}" is not enumerable`);
    }
    const entries = Object.keys(descriptors).sort().map(key => `[${JSON.stringify(key)},${encode(descriptors[key].value)}]`);
    return `{"o":[${entries.join(",")}],"i":${id}}`;
  };

  const text = encode(value);
  // The text must be stable under a JSON round trip, so it is safe to store and compare as a string.
  if (JSON.stringify(JSON.parse(text)) !== text) refuse("the encoding is not stable on a JSON round trip");
  if (utf8ByteLength(text) > MAX_PRESERVED_BYTES) refuse("the damaged record is larger than the 25 MB preservation limit");
  return text;
}

// SHA-256 of the canonical text. Computed OUTSIDE any transaction (crypto.subtle is asynchronous).
export async function fingerprintOf(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export interface Preserved {
  fingerprint: string;
  canonical: string;
  preservedAt: string;
  // The revision the replacement will carry. Fixed at preservation, so an uncertain outcome can be checked exactly.
  intendedRevision: number;
}

// The stored value no longer fails validation, so it is not eligible for destructive recovery.
export class NotEligibleForRecovery extends Error {
  constructor() {
    super("The stored data now reads as valid, so it is not eligible for recovery. Nothing was changed. Reload to open your binder.");
    this.name = "NotEligibleForRecovery";
  }
}

// Preserves the damaged value: refuses if exact preservation cannot be demonstrated.
export async function preserveDamagedRecord(raw: unknown, now = new Date().toISOString()): Promise<Preserved> {
  const canonical = canonicalize(raw);
  const fingerprint = await fingerprintOf(canonical);
  return { fingerprint, canonical, preservedAt: now, intendedRevision: nextRevision(raw) };
}

// The exact state the replacement intends to store: the validated incoming snapshot at the intended revision.
export function intendedState(incoming: CollectionState, preserved: Preserved): CollectionState {
  return { ...incoming, revision: preserved.intendedRevision };
}

// Uncertain-outcome check. Compares the stored value with the exact intended state, or with the preserved
// damaged value. Anything else (including an unreadable store) is unknown, never reported as intact.
export async function verifyOutcome(
  preserved: Preserved,
  incoming: CollectionState,
  factory: IDBFactory = globalThis.indexedDB,
): Promise<"recovered" | "unchanged" | "unknown"> {
  try {
    const raw = await readRawRecord(factory);
    if (raw === undefined) return "unknown";
    const stored = canonicalize(raw);
    if (stored === canonicalize(intendedState(incoming, preserved))) return "recovered";
    if (stored === preserved.canonical) return "unchanged";
    return "unknown";
  } catch {
    return "unknown";
  }
}

// The preservation file content. The canonical text is stored as a string, so it survives JSON exactly.
export function preservationFile(preserved: Preserved): string {
  return JSON.stringify({
    format: "mtg-manager-damaged-record",
    formatVersion: 1,
    preservedAt: preserved.preservedAt,
    fingerprint: preserved.fingerprint,
    canonical: preserved.canonical,
  }, null, 2);
}

// Next revision for the replacement: the damaged record's numeric revision + 1 when it is a safe integer,
// otherwise 1. Always a safe integer.
export function nextRevision(raw: unknown): number {
  const r = isPlainObject(raw) ? raw.revision : undefined;
  if (typeof r === "number" && Number.isSafeInteger(r) && r >= 0 && r < Number.MAX_SAFE_INTEGER) return r + 1;
  return 1;
}

// Atomic compare-and-replace in ONE readwrite transaction. The comparison is synchronous, inside the same
// transaction as the write. Any mismatch or unsupported value aborts before any write.
export function replaceDamagedRecord(
  preserved: Preserved,
  incoming: CollectionState,
  factory: IDBFactory = globalThis.indexedDB,
): Promise<CollectionState> {
  validateState(incoming);
  validateBackupShape(incoming);
  return openRawDatabase(factory).then(db => new Promise<CollectionState>((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown, value?: CollectionState) => {
      if (settled) return;
      settled = true;
      db.close();
      if (error) reject(error); else resolve(value!);
    };
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE, "readwrite");
    } catch (error) {
      finish(new RecoveryAccessError("Browser storage is unavailable. Nothing was changed. Try again.", { cause: error }));
      return;
    }
    tx.oncomplete = () => finish(undefined, next);
    tx.onabort = () => finish(new RecoveryAccessError("The replacement was aborted by the browser. Nothing was changed. Check the binder before trying again.", { cause: tx.error }));
    tx.onerror = () => finish(new RecoveryAccessError("The replacement failed. Nothing was changed. Check the binder before trying again.", { cause: tx.error }));
    let next: CollectionState;
    const store = tx.objectStore(STORE);
    store.get(KEY).onsuccess = event => {
      try {
        const raw = (event.target as IDBRequest).result as unknown;
        let current: string;
        try {
          current = canonicalize(raw);
        } catch {
          tx.abort();
          finish(new DamagedDataChanged());
          return;
        }
        if (current !== preserved.canonical) {
          tx.abort();
          finish(new DamagedDataChanged());
          return;
        }
        // Recheck inside the transaction: only a value that still fails validation may be replaced.
        if (classifyRecord(raw).kind !== "corrupt") {
          tx.abort();
          finish(new NotEligibleForRecovery());
          return;
        }
        next = intendedState(incoming, preserved);
        store.put(next, KEY);
      } catch (error) {
        try { tx.abort(); } catch { /* already finished */ }
        finish(new RecoveryAccessError("The replacement could not be written. Nothing was changed. Check the binder before trying again.", { cause: error }));
      }
    };
  }));
}
