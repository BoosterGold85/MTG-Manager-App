import { describe, it, expect, vi, afterEach } from "vitest";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { standardFixture } from "../standardFixture";
import {
  classifyRecord, canonicalize, fingerprintOf, preserveDamagedRecord, preservationFile, nextRevision,
  replaceDamagedRecord, readRawRecord, openRawDatabase, PreservationRefused, DamagedDataChanged,
  RecoveryAccessError, MAX_PRESERVED_BYTES, DB_NAME, DB_VERSION, STORE, KEY,
} from "../../src/storage/recovery";
import type { CollectionState } from "../../src/models/collection";
import { emptyCollection } from "../../src/models/collection";

afterEach(() => { vi.restoreAllMocks(); });

// A genuinely sparse array (a hole at index 1), built without a literal hole that lint forbids.
const sparse = (): unknown[] => { const a: unknown[] = [1, 2, 3]; delete a[1]; return a; };

// Real corruption: a negative owned quantity fails validateState (an extra property does not).
const corrupt = <T extends object>(v: T): T => { (v as unknown as { items: Array<Record<string, unknown>> }).items[0].quantityOwned = -1; return v; };

const valid = (): CollectionState => ({ ...structuredClone(standardFixture().state), revision: 4 });

// Writes a raw value into a fresh database exactly as the app's store layout, bypassing validation.
async function seedRaw(value: unknown, factory = new IDBFactory()): Promise<IDBFactory> {
  const db = await openRawDatabase(factory);
  db.close();
  await new Promise<void>((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => {
      const database = request.result;
      const tx = database.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  });
  return factory;
}

async function rawOf(factory: IDBFactory): Promise<unknown> {
  return readRawRecord(factory);
}

describe("classification (ENG-016 §2)", () => {
  it("a missing record is missing, not corruption", () => {
    expect(classifyRecord(undefined)).toEqual({ kind: "missing" });
  });
  it("a valid state is valid", () => {
    expect(classifyRecord(valid()).kind).toBe("valid");
  });
  it("a readable value that fails validation is corruption", () => {
    const damaged = valid();
    damaged.items[0].quantityOwned = -1;
    expect(classifyRecord(damaged).kind).toBe("corrupt");
  });
  it("a newer schema version is not corruption", () => {
    expect(classifyRecord({ ...valid(), schemaVersion: 2 }).kind).toBe("future-schema");
  });
  it("a non-object value is corruption", () => {
    expect(classifyRecord("garbage").kind).toBe("corrupt");
    expect(classifyRecord(null).kind).toBe("corrupt");
  });
});

describe("raw read and access failures (ENG-016 §2)", () => {
  it("reads the exact stored value without validating it", async () => {
    const damaged = { ...valid(), revision: 9 } as Record<string, unknown>;
    (damaged.items as Array<Record<string, number>>)[0].quantityOwned = -5;
    const factory = await seedRaw(damaged);
    expect(await rawOf(factory)).toEqual(damaged);
  });
  it("a failure to open the database is an access failure, never corruption", async () => {
    const broken = new IDBFactory();
    vi.spyOn(broken, "open").mockImplementation(() => { throw new Error("storage unavailable"); });
    await expect(readRawRecord(broken)).rejects.toBeInstanceOf(RecoveryAccessError);
  });
  it("a blocked open is an access failure", async () => {
    const factory = new IDBFactory();
    const request = { onerror: null as null | (() => void), onsuccess: null as null | (() => void), onupgradeneeded: null, onblocked: null as null | (() => void), error: null };
    vi.spyOn(factory, "open").mockImplementation(() => {
      queueMicrotask(() => request.onblocked?.());
      return request as unknown as IDBOpenDBRequest;
    });
    await expect(openRawDatabase(factory)).rejects.toBeInstanceOf(RecoveryAccessError);
  });
});

describe("canonical structured-value encoding (ENG-016 §3)", () => {
  it("is independent of key order and stable across repeated calls", () => {
    const a = canonicalize({ b: 1, a: { y: [1, 2], x: "ü" } });
    const b = canonicalize({ a: { x: "ü", y: [1, 2] }, b: 1 });
    expect(a).toBe(b);
    expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ b: 1, a: 2 }));
  });

  const refusals: Array<[string, unknown]> = [
    ["a BigInt", { a: BigInt(1) }],
    ["a symbol", { a: Symbol("x") }],
    ["a function", { a: () => 1 }],
    ["a Date", { a: new Date(0) }],
    ["a Map", { a: new Map([["k", 1]]) }],
    ["a Set", { a: new Set([1]) }],
    ["a typed array", { a: new Uint8Array([1, 2]) }],
    ["a class instance", { a: new (class Thing { x = 1; })() }],
    ["a sparse array", { a: sparse() }],
    ["an array with an extra property", Object.assign([1, 2], { note: "x" })],
    ["an accessor property", { get a() { return 1; } }],
    ["a non-enumerable property", Object.defineProperty({}, "hidden", { value: 1, enumerable: false })],
    ["a symbol-keyed property", { [Symbol("k")]: 1 }],
  ];
  for (const [name, value] of refusals) {
    it(`refuses ${name}`, () => {
      expect(() => canonicalize(value)).toThrow(PreservationRefused);
    });
  }

  it("preserves undefined, NaN, Infinity and negative zero as distinct values", () => {
    expect(canonicalize({ a: undefined })).not.toBe(canonicalize({}));
    expect(canonicalize({ a: undefined })).not.toBe(canonicalize({ a: null }));
    expect(canonicalize({ a: NaN })).not.toBe(canonicalize({ a: null }));
    expect(canonicalize({ a: Infinity })).not.toBe(canonicalize({ a: -Infinity }));
    expect(canonicalize({ a: -0 })).not.toBe(canonicalize({ a: 0 }));
    expect(canonicalize({ a: undefined })).toBe(canonicalize({ a: undefined }));
  });

  it("preserves shared references and cycles exactly: sharing is distinct from equal copies", () => {
    const shared = { v: 1 };
    const sharedText = canonicalize({ a: shared, b: shared });
    const copiesText = canonicalize({ a: { v: 1 }, b: { v: 1 } });
    expect(sharedText).not.toBe(copiesText);
    const cycle: Record<string, unknown> = { name: "c" };
    cycle.self = cycle;
    expect(() => canonicalize(cycle)).not.toThrow();
    expect(canonicalize(cycle)).toBe(canonicalize(cycle));
  });

  it("accepts plain nested data, unicode, null, empty arrays and null-prototype objects", () => {
    const nullProto = Object.assign(Object.create(null), { k: "v" });
    expect(() => canonicalize({ n: null, e: [], s: "漢字 ✓", nested: { deep: [{ x: 1.5 }] }, np: nullProto })).not.toThrow();
  });

  it("refuses a damaged record above the preservation limit, with a clear reason", () => {
    const huge = { blob: "x".repeat(MAX_PRESERVED_BYTES + 1) };
    expect(() => canonicalize(huge)).toThrow(/25 MB preservation limit/);
  });
});

describe("preservation and fingerprint (ENG-016 §3)", () => {
  it("the preserved canonical text round-trips to the same canonical text", async () => {
    const damaged = { ...valid(), revision: 2 } as Record<string, unknown>;
    const preserved = await preserveDamagedRecord(damaged, "2026-12-01T00:00:00.000Z");
    const file = JSON.parse(preservationFile(preserved));
    expect(file.format).toBe("mtg-manager-damaged-record");
    // The stored text is exactly the text that was fingerprinted, and the fingerprint verifies it.
    expect(file.canonical).toBe(preserved.canonical);
    expect(file.fingerprint).toBe(await fingerprintOf(file.canonical));
    expect(JSON.stringify(JSON.parse(file.canonical))).toBe(file.canonical);
  });
  it("fingerprints differ for different values", async () => {
    expect(await fingerprintOf(canonicalize({ a: 1 }))).not.toBe(await fingerprintOf(canonicalize({ a: 2 })));
  });
  it("a value that cannot be preserved is refused before any file is offered", async () => {
    await expect(preserveDamagedRecord({ ...valid(), when: new Date(0) })).rejects.toBeInstanceOf(PreservationRefused);
  });
});

describe("replacement revision (ENG-016 §4)", () => {
  it("uses the damaged record's safe revision plus one", () => {
    expect(nextRevision({ revision: 7 })).toBe(8);
  });
  it("falls back to 1 for a missing, unsafe, negative or non-integer revision", () => {
    expect(nextRevision({})).toBe(1);
    expect(nextRevision({ revision: Number.MAX_SAFE_INTEGER })).toBe(1);
    expect(nextRevision({ revision: -3 })).toBe(1);
    expect(nextRevision({ revision: 2.5 })).toBe(1);
    expect(nextRevision("damaged")).toBe(1);
  });
});

describe("atomic compare-and-replace (ENG-016 §4)", () => {
  it("replaces an unchanged damaged record with the validated incoming state and reloads cleanly", async () => {
    const damaged = { ...valid(), revision: 6 } as Record<string, unknown>;
    (damaged.items as Array<Record<string, number>>)[0].quantityOwned = -2;
    const factory = await seedRaw(damaged);
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    const incoming = { ...valid(), revision: 1 } as CollectionState;
    const result = await replaceDamagedRecord(preserved, incoming, factory);
    expect(result.revision).toBe(7);
    expect(await rawOf(factory)).toEqual({ ...incoming, revision: 7 });
  });

  it("refuses when the damaged value changed after preservation, and writes nothing", async () => {
    const factory = await seedRaw(corrupt({ ...valid(), revision: 3 }));
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    const changed = corrupt({ ...valid(), revision: 3 });
    const db = await openRawDatabase(factory);
    await new Promise<void>(resolve => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(changed, KEY);
      tx.oncomplete = () => resolve();
    });
    db.close();
    await expect(replaceDamagedRecord(preserved, valid(), factory)).rejects.toBeInstanceOf(DamagedDataChanged);
    expect(await rawOf(factory)).toEqual(changed);
  });

  it("concurrent recoveries from the same preserved value: exactly one commits", async () => {
    const factory = await seedRaw(corrupt({ ...valid(), revision: 5 }));
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    const results = await Promise.allSettled([
      replaceDamagedRecord(preserved, { ...valid(), revision: 1 }, factory),
      replaceDamagedRecord(preserved, { ...valid(), revision: 1 }, factory),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find(r => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(DamagedDataChanged);
    expect((await rawOf(factory) as { revision: number }).revision).toBe(6);
  });

  it("a failed write leaves the damaged record in place and reports nothing changed", async () => {
    const damaged = corrupt({ ...valid(), revision: 2 });
    const factory = await seedRaw(damaged);
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("Simulated write failure", "AbortError"); });
    await expect(replaceDamagedRecord(preserved, valid(), factory)).rejects.toBeInstanceOf(RecoveryAccessError);
    vi.restoreAllMocks();
    expect(await rawOf(factory)).toEqual(damaged);
  });

  it("an unsupported value in the stored record makes the comparison abort with no write", async () => {
    const preserved = await preserveDamagedRecord(corrupt({ ...valid(), revision: 2 }));
    const factory = await seedRaw(Object.assign(corrupt({ ...valid(), revision: 2 }), { when: new Date(0) }));
    await expect(replaceDamagedRecord(preserved, valid(), factory)).rejects.toBeInstanceOf(DamagedDataChanged);
    expect((await rawOf(factory) as { when: unknown }).when).toBeInstanceOf(Date);
  });

  it("refuses an incoming state that fails validation, before opening a transaction", async () => {
    const preserved = await preserveDamagedRecord(corrupt({ ...valid() }));
    const factory = await seedRaw(corrupt({ ...valid() }));
    const bad = { ...valid() };
    bad.items[0].quantityOwned = -1;
    await expect(Promise.resolve().then(() => replaceDamagedRecord(preserved, bad, factory))).rejects.toThrow();
  });

  it("does not touch unrelated databases (sentinels)", async () => {
    const sentinelFactory = new IDBFactory();
    const other = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = sentinelFactory.open("mtg-evidence-sentinel-db", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("s");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise<void>(resolve => { const tx = other.transaction("s", "readwrite"); tx.objectStore("s").put("keep", "k"); tx.oncomplete = () => resolve(); });
    other.close();
    const factory = await seedRaw(corrupt({ ...valid() }), sentinelFactory);
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    await replaceDamagedRecord(preserved, valid(), factory);
    const again = await new Promise<unknown>((resolve, reject) => {
      const r = sentinelFactory.open("mtg-evidence-sentinel-db", 1);
      r.onsuccess = () => { const tx = r.result.transaction("s", "readonly"); const g = tx.objectStore("s").get("k"); tx.oncomplete = () => resolve(g.result); };
      r.onerror = () => reject(r.error);
    });
    expect(again).toBe("keep");
  });
});

describe("empty store is not corruption", () => {
  it("an empty incoming collection classifies as valid", () => {
    expect(classifyRecord(emptyCollection()).kind).toBe("valid");
  });
});

describe("serialization failures (ENG-016 §3)", () => {
  it("an error thrown while reading the damaged value aborts preservation (no file is offered)", async () => {
    const hostile = new Proxy({}, { ownKeys() { throw new Error("serialization boom"); } });
    await expect(preserveDamagedRecord(hostile)).rejects.toThrow("serialization boom");
  });
});

import { NotEligibleForRecovery, verifyOutcome, intendedState } from "../../src/storage/recovery";

describe("transaction recheck, exact outcome and intended revision (Directive 010 §3)", () => {
  it("never replaces a value that still reads as valid, even when it matches the preserved value", async () => {
    const good = { ...valid(), revision: 3 };
    const factory = await seedRaw(good);
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    await expect(replaceDamagedRecord(preserved, valid(), factory)).rejects.toBeInstanceOf(NotEligibleForRecovery);
    expect(await rawOf(factory)).toEqual(good);
  });

  it("records the intended revision at preservation so the outcome can be checked exactly", async () => {
    const preserved = await preserveDamagedRecord(corrupt({ ...valid(), revision: 6 }));
    expect(preserved.intendedRevision).toBe(7);
  });

  it("verifies success only against the exact intended state", async () => {
    const damaged = corrupt({ ...valid(), revision: 2 });
    const factory = await seedRaw(damaged);
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    const incoming = { ...valid(), revision: 1 } as CollectionState;
    expect(await verifyOutcome(preserved, incoming, factory)).toBe("unchanged");
    await replaceDamagedRecord(preserved, incoming, factory);
    expect(await verifyOutcome(preserved, incoming, factory)).toBe("recovered");
    expect(await rawOf(factory)).toEqual(intendedState(incoming, preserved));
  });

  it("an unrelated valid state is unknown, never reported as recovered", async () => {
    const damaged = corrupt({ ...valid(), revision: 2 });
    const factory = await seedRaw(damaged);
    const preserved = await preserveDamagedRecord(await rawOf(factory));
    const other = { ...valid(), revision: 5, items: [] } as CollectionState;
    await seedRaw(other, factory);
    expect(await verifyOutcome(preserved, valid(), factory)).toBe("unknown");
  });
});
