# ENG-016: Corrupted Storage Recovery — revised design (Directive 008 §3)

**Priority:** P0. **Status:** design, **not implemented**. Implementation follows Phase 1A acceptance, on a separate branch or PR.

This revision replaces the earlier "raw byte" comparison. IndexedDB stores **structured-clone values**, not a guaranteed JSON byte representation, so byte equality is not a meaningful guarantee. The mechanism below defines what is preserved and compared, and refuses destructive recovery when that cannot be established.

## 1. Architectural direction (approved)

- Three-option recovery panel: **preserve damaged data**, **restore from a validated backup**, **try again**.
- Atomic replacement inside the existing store. **The database is never deleted or recreated.**
- Recovery does not weaken normal validation. `validateState`, `save()` and the existing storage tests remain unchanged.
- No schema change: database `mtg-manager-collection` v1, store `state`, key `collection`.

## 2. Error classification (new, required)

Before any recovery is offered, the failure is classified. Only the third class offers recovery.

| Class | Detection | Behaviour |
|---|---|---|
| **Temporary storage access failure** | Database open blocked, `QuotaExceededError`, `InvalidStateError`, transaction abort, `storage unavailable`, the record read throws before any content is seen | **Not corruption.** Show "Storage is temporarily unavailable. Nothing was changed. Try again." No recovery panel. No write. |
| **Unsupported future version** | `schemaVersion` is a number greater than 1, or `formatVersion` of a backup is newer | **Not corruption.** Show "This data was saved by a newer version of MTG Manager. Update the app." No destructive recovery. |
| **Corruption** | The record is present, readable as a value, and fails `validateState` or the shape layer (the same checks as Phase 1A) | Recovery panel offered. |
| **Missing record** | No `collection` record | Normal empty state. Not an error. |

## 3. Preservation mechanism (defined)

### 3.1 Canonical encoding

A recovery is destructive only after the damaged record is preserved in a defined encoding. The encoder accepts **only** these structured values:

- plain objects (own enumerable string keys), arrays, strings, booleans, `null`;
- finite numbers.

It **refuses** (preservation impossible) on: `undefined` at any position in an object that must round-trip, `NaN` or `±Infinity`, `BigInt`, functions, symbols, `Date`, `Map`, `Set`, `RegExp`, `ArrayBuffer` or typed arrays, `Blob`, class instances with non-plain prototypes, sparse arrays, and **circular references** (detected with a `WeakSet` on the active path). Serialization errors are caught and reported as "cannot preserve".

The encoding is canonical JSON: object keys sorted, no whitespace. The encoder then checks **round-trip determinism**: `canonical(JSON.parse(canonical(v))) === canonical(v)`. If that check fails, preservation is refused.

### 3.2 Fingerprint

The fingerprint is SHA-256 (`crypto.subtle.digest`) of the canonical string. The preserved file contains `{ format: "mtg-manager-damaged-record", fingerprint, canonical }`. `crypto.subtle` requires a secure context; if it is unavailable, preservation is refused rather than falling back to a weaker comparison.

### 3.3 What is and is not guaranteed

- **Guaranteed:** the preserved value equals the stored value under the canonical encoding, and the fingerprint identifies it.
- **Not guaranteed:** that the on-disk IndexedDB representation is byte-identical. IndexedDB does not expose bytes. This is stated in the UI and the documentation.

## 4. Comparison and concurrency

1. The preview step reads the record, classifies it, canonicalizes it, and stores the fingerprint `F1` in memory.
2. The owner downloads the preserved file. The download is recorded only after the file is generated successfully.
3. The owner acknowledges the preserved file is saved (§5).
4. At confirmation, a **single readwrite transaction** reads the record again, canonicalizes it, and compares the fingerprint with `F1`. Any difference, canonicalization failure, or read error **aborts the transaction and writes nothing**.
5. Only then is the incoming validated state written, with revision `r + 1` where `r` is the damaged record's numeric `revision` if it is a safe non-negative integer, otherwise `1`.

Because the comparison and the write share one transaction, another tab cannot change the record between the comparison and the write.

## 5. Explicit authorization

Overwriting damaged data requires **all** of:

- the preserved file downloaded successfully;
- the owner ticks "I have saved the preserved damaged-record file";
- a valid backup is loaded, previewed, and passes the Phase 1A checks;
- the owner types the confirmation phrase `REPLACE DAMAGED DATA`;
- the fingerprint still matches at write time (§4).

Recovery is **never automatic**. Recovery without a valid backup is **not offered in version 1**. A blank-collection option, if ever wanted, would be a separate decision with its own confirmation.

## 6. Refusal and instructions

If preservation cannot be established (§3.1), the panel:

- does not offer replacement;
- explains which value could not be preserved, without showing personal data;
- instructs the owner to keep the most recent backup file and original ManaBox exports, not to clear site data, and to report the message.

Refusal is the safe outcome. It never deletes or alters the record.

## 7. Failure handling after a write

If the write fails after a possible commit, the app reads the store back (as in Phase 1A's `restoreOutcome`) before reporting anything. A committed recovery is reported as committed; a failed one as not changed; an unknown state tells the owner to reload and check before taking any other action.

## 8. Test plan (for the implementation branch)

- **Unit:** canonical encoder accepts plain data and refuses each unsupported type listed in §3.1 (including `undefined`, `NaN`, `BigInt`, `Date`, cycles); round-trip determinism; fingerprint stability; classification of quota, blocked-open and transaction-abort errors as temporary, not corruption; future `schemaVersion` as not corruption; comparison aborts on a changed record; no write when preservation is refused.
- **Browser (five viewports):** inject a damaged record (for example, a negative allocation total); recovery panel shown; preserved file downloads; acknowledgment and typed phrase required; valid backup replaces the damaged record; binder reloads and shows the restored data; a damaged record containing a `Date` shows the refusal path.
- **Same-origin:** Phase 1A driver, starting from a damaged record, with sentinels outside the collection store unchanged.
- **Regression:** existing storage recovery tests and `validateState` tests pass unchanged.

## 9. Risks

- The preserved file contains personal collection data. It is generated only on the owner's device and is not uploaded.
- Recovery replaces data the app cannot read. The preserved file is the only copy of that data unless the owner has a backup. The UI states this plainly.
- The fingerprint proves equality of the canonical value, not of the storage bytes (§3.3).

## 10. Decisions requested

1. Approve the classification in §2 (temporary, future-version and missing are not corruption).
2. Approve refusal of destructive recovery when preservation cannot be established (§3.1, §6).
3. Approve the confirmation phrase and the two acknowledgments (§5).
4. Confirm that recovery without a valid backup is not offered in version 1.
