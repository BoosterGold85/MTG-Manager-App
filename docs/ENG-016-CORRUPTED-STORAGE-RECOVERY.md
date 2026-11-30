# ENG-016: Corrupted Storage Recovery — design proposal

**Priority:** P0. **Status:** design proposal, **not implemented**. Submitted for review before any implementation (Directive 007 §4).

## 1. Problem

When the stored collection record fails `validateState`, the app shows "The binder couldn't open" and disables Manage Collection. The restore workflow (Phase 1A) therefore cannot be reached, and the owner has no in-app path to recover. Two behaviours are correct and must be kept:

- `validateState` refuses to read invalid data as valid.
- `save()` refuses to overwrite a record it cannot validate. That protection is what prevents a damaged store from being silently replaced.

The design must make recovery possible without weakening either behaviour.

## 2. Non-goals

- No change to `validateState` requirements. Recovery never relaxes normal validation.
- No silent deletion of the IndexedDB database or record. No "clear site data" recommendation inside the app.
- No cloud or remote recovery (PD-004).
- No change to storage keys, database name or schema version (`mtg-manager-collection`, version 1, store `state`, key `collection`).

## 3. Proposed design

### 3.1 Recovery entry point

When `loadError` is set (storage opened, but the record cannot be validated), the error state shows a **Recovery** panel instead of only "Try again". The panel offers:

1. **Preserve the damaged record.** Download the raw stored record exactly as it is in IndexedDB, without validation, as `mtg-manager-damaged-record-<timestamp>.json`. This is forensic evidence and is kept for the owner or a developer.
2. **Restore from a backup.** Uses the same preview, safeguard and confirmation as Phase 1A, but the safeguard is the preserved raw record from step 1, not a validated export.
3. **Try again.** Unchanged.

### 3.2 Raw read

A new read-only function opens the same database and store and returns the stored value as-is, with its record type and revision if present. It does not call `validateState`. It performs no writes. It is used only by the recovery panel.

### 3.3 Independent validation of the incoming backup

The backup is validated exactly as in Phase 1A (`parseBackup`, which uses `validateState`). The stored damaged record is never validated into a usable state. The recovery write takes the incoming validated state only.

### 3.4 Explicit replacement authorization

A recovery replacement requires all of:

- the raw record download completed, with the user acknowledging it was saved (same gate as Phase 1A);
- the incoming backup validated and previewed;
- an explicit confirmation naming the damaged record as being replaced.

### 3.5 Atomic replacement, no silent deletion

The replacement is a single readwrite transaction on the existing store. It reads the current raw record inside the transaction and compares it with the **raw bytes that were previewed** (not with a validated revision, because the record may not be valid). It writes the incoming state with `revision = previewedRawRevision + 1`, or `1` if the raw record has no readable revision. If the raw bytes differ at write time, the transaction aborts and nothing changes. The database is never deleted or recreated.

### 3.6 Concurrency

- Another tab writing a valid record, or the damaged record changing, causes the comparison in §3.5 to fail. The panel then asks the user to reload and start again.
- The single-flight guard from Phase 1A applies to the recovery confirmation.

### 3.7 Edge cases to design for

- The raw record is not a plain object (for example, a string or missing). The download still works; the comparison uses the serialized bytes.
- The database cannot be opened at all (`indexedDB` unavailable, blocked, or version mismatch). The panel reports that and offers the backup download path only if the owner has a file; it does not attempt repair.
- A record with `schemaVersion !== 1`: the raw download is still offered; the replacement is allowed only through the same validated backup path.

## 4. Acceptance criteria (proposed)

- A damaged record (for example, a manually corrupted allocation total) shows the recovery panel, not only "Try again".
- The raw record download is byte-identical to the stored value.
- No write occurs until the raw download is acknowledged and a valid backup is previewed and confirmed.
- If the raw record changed between preview and confirmation, nothing is written.
- After a successful recovery, the stored record validates and the binder opens; the preserved damaged-record file remains available to the owner.
- Normal validation tests (`validateState`, `save`, existing storage recovery tests) pass unchanged.
- Same-origin preservation: sentinels outside the collection store are unchanged.

## 5. Test strategy

- Unit: raw read returns the exact stored value for valid and invalid records; comparison aborts on a changed raw record; transaction failure preserves the damaged record; validation is not weakened (existing storage tests unchanged).
- Browser: inject a damaged record via `writeState` with a broken allocation total; verify the recovery panel, raw download, acknowledgment gate, recovery from a backup, reload and binder display. Run on all five viewports.
- Evidence: same-origin old-to-new check using the Phase 1A driver with a damaged starting state.

## 6. Risks

- A raw download of a damaged record may contain personal collection data. It is offered only on the owner's device and is not uploaded anywhere.
- Recovery replaces data the app cannot read. The preserved raw file is the only copy of that data unless the owner has a backup. The UI must say this plainly.

## 7. Decisions requested

1. Approve the three-option recovery panel (preserve, restore, try again).
2. Approve the byte-comparison concurrency rule in §3.5.
3. Confirm that recovery from a damaged store without a backup remains an explicit owner choice and is not automatic.
