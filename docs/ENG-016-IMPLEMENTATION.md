# ENG-016 implementation: corrupted-storage recovery

Branch `claude/eng016-corrupted-storage-recovery`, based on the Phase 1B branch (integration order: Phase 1A, Phase 1B, ENG-016). Design: `docs/ENG-016-CORRUPTED-STORAGE-RECOVERY.md` (revised, approved by Directive 009).

## What it does

- Recovery is reachable only from the existing "binder couldn't open" state, and it classifies the stored record first.
- Destructive recovery is offered only for **readable but invalid** stored data. A newer schema version, a temporary storage failure, and a missing record never reach the replacement path.
- The damaged value is preserved in a defined canonical encoding before anything is replaced. Recovery is refused whenever preservation cannot be demonstrated.
- Replacement is a single readwrite transaction: read the current value, canonicalize it synchronously, compare it with the preserved canonical text, abort on any mismatch or unsupported value, then write the incoming state that already passed validation.
- The database is never deleted or recreated. Normal validation (`validateState`, the repository save) is unchanged.

## Requirement-by-requirement (Directive 009 §6)

| Requirement | Implementation | Evidence |
|---|---|---|
| Distinguish temporary access failure, future schema, readable invalid value, missing record | `classifyRecord`, `readRawRecord`, `RecoveryAccessError` | Unit: missing, future schema (not corruption), corrupt, valid, non-object; access failures from `open` throwing and from a blocked open. Browser: future schema shows the newer-version message with no preservation; a simulated blocked database shows "Browser storage is unavailable" with retry only; an empty collection is not corruption. |
| Only confirmed readable corruption is eligible | The panel offers preservation only for the `corrupt` class | Browser tests above; the replacement path is unreachable for other classes. |
| Canonical structured-value encoding without silently discarding meaning | `canonicalize`: tagged nodes; exact `undefined`, `NaN`, `±Infinity`, `-0`, shared references and cycles; refusals for sparse arrays, extra array properties, accessors, non-enumerable and symbol-keyed properties, BigInt, symbols, functions and non-plain objects | Unit: 16 refusal cases; distinctness cases (undefined vs null, NaN vs null, -Infinity vs Infinity, -0 vs 0, shared vs copied); round-trip stability. |
| Refuse recovery if preservation cannot be demonstrated | `PreservationRefused`; the panel shows the refusal and no replacement is offered | Browser: a value with a `Date` shows "cannot be preserved exactly" with no acknowledgment and Replace disabled. |
| Serialization failures and oversized records handled safely | Errors other than refusal propagate; the panel refuses generically; records above 25 MB are refused | Unit: an error thrown while reading a value aborts preservation; an oversized record is refused with a clear reason. |
| Not described as byte-identical IndexedDB storage | Stated in the panel and this document; the guarantee is value equality under the canonical encoding | §Limits below. |
| Comparison inside the transaction; fingerprint outside it | Fingerprint computed in `preserveDamagedRecord` (SHA-256, asynchronous, outside any transaction); the transaction compares the canonical text synchronously | Unit: `replaceDamagedRecord` refuses a changed value and writes nothing; concurrent recoveries from the same preserved value: exactly one commits. |
| Abort on mismatch or unsupported value before any write | Synchronous canonicalization failure or mismatch calls `tx.abort()` before `put` | Unit: changed value; unsupported value (a `Date` in the stored record) aborts with no write. |
| Write the independently validated incoming state | `validateState` and the shape layer run on the incoming state before the transaction opens | Unit: an invalid incoming state throws before any transaction. |
| Replacement revision a valid safe integer | `nextRevision`: damaged numeric revision + 1 when safe, otherwise 1 | Unit: safe, unsafe, negative, fractional, missing and non-numeric cases. |
| Preservation download, saved-file acknowledgment, explicit replacement acknowledgment, typed phrase `REPLACE DAMAGED DATA`, valid incoming backup | `RecoveryPanel` | Browser: the wrong phrase keeps Replace disabled; the full sequence replaces the record and reload shows the restored binder. |
| Never automatic; not supported without a valid backup | No automatic path; Replace requires a parsed backup | Browser: Replace is disabled until every step is complete. |
| Failed replacement transaction preserves the damaged record | A failing `put` aborts the transaction; the panel reads back before reporting | Unit: a forced `put` failure leaves the damaged record unchanged. Browser: read-back path tested through the same rules as Phase 1A (uncertain outcome locks). |
| Successful recovery and reload | Replacement, then reload to the normal startup path | Browser: "confirmed corruption" test ends with the restored binder and the stored data equal to the backup (revision = damaged + 1). |
| Unrelated storage sentinels preserved | Only the `state` store of `mtg-manager-collection` is touched | Unit: a separate database is unchanged after replacement. Browser: a localStorage sentinel is unchanged after recovery. |
| Keep normal repository validation intact | No change to `validateState`, `IndexedDbCollectionRepository`, or existing storage tests | Full unit suite, including existing storage tests, passes. |
| No general unvalidated storage-write API | Only `replaceDamagedRecord`, which validates first; `readRawRecord` is read-only | Code review; no exported generic write function. |

## Browser and environment coverage

- Browser (Chromium, production build, five viewports): recovery spec 30 of 30.
- Full browser suite on this branch: see the Directive 009 handoff.
- **WebKit: not run.** The requirement to verify the atomic comparison on WebKit is environmentally blocked. Run `TEST_WEBKIT=1` (the iPhone project) before release.
- **Physical iPhone Safari: not run.** Required before release.

## Limits

- The guarantee is equality of the canonical value, not of IndexedDB's on-disk representation, which the API does not expose. The preservation file records the canonical text and its SHA-256 fingerprint so a later comparison can verify it.
- A damaged record containing a `Date`, `Map`, `Set`, typed array or class instance cannot be preserved in version 1 and is refused. Recovery then requires the owner's backup and a manual decision outside the app.
- Shared references and cycles are preserved; a future format change must keep the id order deterministic.
- Recovery without a valid backup is not supported in version 1.
