# Phase 1A — Backup and restore (evidence report)

Assignment: Management Directive 006, Phase 1A. Branch `claude/phase1a-backup-restore`, created from the audited baseline `2a665f0fe81d067d4e175ffd5e519d2f86efd25b`. Not pushed. No pull request. Not merged, not deployed.

## 1. Summary

- Backup files now carry the real application version (read from `package.json`) and `formatVersion: 2`. The hardcoded `0.6.14` is removed.
- Full JSON restore exists for the first time. The backup is validated with the existing `validateState` and written through the existing revision-checked IndexedDB `save`. The storage schema is unchanged.
- Manage Collection gains a restore section: file chooser, preview table of current vs backup data, deck-by-deck changes, a required pre-restore safeguard download, and an explicit confirmation before replacement.
- The restored snapshot takes the next revision after the current one. The revision in the backup file is ignored.
- Restore refuses to run without confirmation, without a safeguard taken at the same revision, or when the stored collection changed after the preview.

## 2. Acceptance criteria (from Phase 0 report §9)

Directive 005 text was not available in the repository; these are the criteria I defined in the Phase 0 report.

| Criterion | Disposition | Evidence |
|---|---|---|
| Backup version equals the package version | **Met** | Unit `backup envelope` test; browser restore test asserts equality |
| Restore is lossless for decks, quantities, assignments, tag corrections, saved candidates, deck intent | **Met** | Unit round-trip test (strict equality except revision); browser restore asserts stored items, decks, assignments, candidates and intent equal the backup |
| Invalid or foreign-schema files are rejected with no write | **Met** | Unit rejection tests (non-JSON, foreign application, newer format, schema 2, missing collection, allocation mismatch, oversize); browser invalid-file test verifies stored items and decks unchanged |
| Restore is atomic and bumps the revision once | **Met** | Unit tests check revision = current + 1 and a single save; repository save is one readwrite transaction |
| Preview is shown before any write | **Met** | Browser restore test: preview visible before the replace button is enabled |
| Stale preview is refused | **Met** | Unit stale-write test (newer data intact); browser stale-preview test (locked, alert shown) |
| Pre-restore safeguard required | **Met** | Unit refuses without a matching safeguard revision; browser requires the download before enabling replace |
| Explicit confirmation required | **Met** | Unit refuses without confirmation; browser requires the checkbox |
| Same-origin old-build-to-new-build storage check | **Not performed** | See §7 |
| Mobile screenshots | **Provided**, at device scale 1, not 2 (see §6) | `test-results/.../restore-preview.png` |

## 3. Files changed

Implementation:
- `src/storage/collectionManagement.ts`: version from `package.json`, `formatVersion: 2`, `BACKUP_FORMAT_VERSION`. **Protected file.**
- `src/storage/collectionRestore.ts` (new): parse, summarize, preview, restore.
- `src/components/ManageCollection.tsx`: restore section, safeguard, confirmation, reload after success. **Protected file.**

Tests:
- `tests/unit/collectionRestore.test.ts` (new): 15 tests.
- `tests/browser/restore.spec.ts` (new): 3 tests across 5 viewports.
- `tests/unit/decks.test.ts`, `tests/browser/decks.spec.ts`: one assertion each changed from `"0.6.14"` to the package version, plus one import. **Frozen test files; see §5.**

Documentation:
- `docs/MANAGEMENT-RECORD.md` (new): durable management record.
- `docs/RESTORE-RECOVERY.md` (new): owner recovery procedure.
- `docs/PHASE1A-BACKUP-RESTORE.md` (this file).
- `PROJECT_MEMORY.md`: checkpoint added.

Not changed: `src/app/App.tsx` (reverted to baseline; restore reloads the page instead), `src/storage/collectionRepository.ts`, scoring, recommendation, upgrade and synergy code, and all stored-schema code.

## 4. Design

- **Format.** Same envelope as 0.6.x (`application`, `applicationVersion`, `exportedAt`, `schemaVersion`, `collection`) plus `formatVersion`. Files without `formatVersion` are treated as format 1 and remain restorable.
- **Validation.** `parseBackup` checks the application name, format version (rejects newer), schema version (must be 1), and then runs `validateState` on the collection payload. Nothing is written during parsing.
- **Preview.** Counts for both sides, plus deck changes matched by stable deck id: `added`, `replaced`, `removed`.
- **Write.** `restoreBackup` requires `confirmed`, and a safeguard revision equal to the preview's expected revision. It then calls `repository.save(next, expectedRevision)` with `next.revision = expectedRevision + 1`. The repository re-validates and rejects stale writes.
- **UI.** Replace stays disabled until: the safeguard is downloaded at the preview's revision, and the checkbox is ticked. A change in the stored revision after the preview is detected at safeguard time and disables replace.
- **After success.** The app reloads after 1.5 seconds so the binder reads the restored store through its normal startup path.

## 5. Test results

Commands: `npx eslint .`, `npx tsc -b`, `npm run build`, `npx vitest run tests/unit`, `npx vitest run tests/prototype`, `TEST_PRODUCTION=1 CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --trace off`.

| Check | Result |
|---|---|
| Lint (`eslint .`) | **Pass**, exit 0 |
| Typecheck (`tsc -b`) | **Pass**, exit 0 |
| Build | **Pass**, exit 0 |
| Unit (`tests/unit`) | **1015 passed / 1 failed**, 1016 total, 57 files. Failure: protection baseline (§6). |
| Prototype (`tests/prototype`) | **186 passed / 2 failed**, 188 total, 6 files. Failures: protection baseline (§6). |
| Browser, restore spec | **15 / 15 passed** (3 tests × 5 viewports) |
| Browser, full suite | **582 passed / 23 failed / 15 skipped**, 620 total, 16.9 min, no retries |

Full browser failures (23), classified:
- 10: `PRE_ANALYZER_DIST` not provided. Environmental (Phase 0 E1).
- 5: Brew Lab button not rendered on the production build. Test-target mismatch (Phase 0 D4).
- 8: axe `color-contrast` violations on deck, import and upgrade screens. Application defect (Phase 0 D2). Phase 0 recorded 13. The 8 are a subset of the Phase 0 set after accounting for one line renumbering in `decks.spec.ts`. The count varies between runs, and no styles changed. Not yet explained.
- 0: restore tests.

Protection-baseline failures (unit and prototype), exact:
- `tests/unit/experimentalAnalyzer.test.ts`: `src/storage/collectionManagement.ts` hash differs from `tests/data/analyzer-protected-baseline.json`.
- `tests/prototype/*Remediated.test.ts` (2 files): `src/components/ManageCollection.tsx`, `src/storage/collectionManagement.ts`, `tests/unit/decks.test.ts`, `tests/browser/decks.spec.ts` differ from `research/universal/data/protected-sha256.json`.

The protection hashes were **not** refreshed. The permission system denied the refresh, and the charter forbids silent refresh. Management decision required, see §6.

Count change: unit + prototype is now 1,204 tests (1,016 + 188), with 1,201 passing and 3 failing (protection checks only). Phase 0 reported 1,189 (1,001 + 188). Browser is 620 (605 + 15 restore tests).

## 6. Data preservation evidence

- **Restore round-trip (unit).** A realistic synthetic state (decks, entries, assignments, commander, saved candidate, deck intent, tag correction, auto analyses) is saved, backed up, restored into an empty store, and loaded back. Everything except the revision is deep-equal.
- **Restore round-trip (browser).** Synthetic collection with decks is written, exported, the store is emptied, the backup is restored through the UI, and the stored record is read back and compared with the backup contents (excluding revision). Items, decks, assignments, candidates and intent all match.
- **Refusal leaves data intact.** Invalid file (browser): stored items and decks unchanged. Stale preview (unit): newer stored data unchanged. Unconfirmed or un-safeguarded restore (unit): store unchanged.
- **Owner's collection.** Not touched. All tests run in isolated browser contexts and fake IndexedDB, with synthetic fixtures.

## 7. Known limitations and risks

1. **Protection hashes are not refreshed.** Two protection guards fail until management approves an explicit refresh of five entries (§5). Merge should not happen before that decision.
2. **Corrupted stored data cannot be restored from the app.** If stored data fails validation, the binder shows "couldn't open" and Manage Collection is disabled. `save()` refuses to overwrite data it cannot read, and a safeguard would need raw bytes. Escalated as Phase 1E.
3. **Same-origin old-build-to-new-build check not performed.** The browser restore test runs on the new build only. Its backup is produced by the new build, and its format compatibility with 0.6.x files is covered by a unit test built from the 0.6.x envelope rather than a real 0.6.26 file.
4. **Clearing is blocked while copies are assigned (PD-002).** This means the browser test simulates loss with an empty store and no decks. That is correct behaviour, not a gap, but a user cannot clear an assigned collection in-app; they must remove assignments first.
5. **Preview cannot be generated for a damaged store.** Covered by item 2.
6. **Screenshots at device scale 1.** The custom viewports do not set `deviceScaleFactor`. Mobile screenshots are not physical-device evidence.
7. **Restore is replace-only.** Merge is not implemented, per Directive 006.
8. **Browser test count changed.** The restore spec adds 15 tests on top of 605.
9. **Contrast failures vary between runs.** Phase 0 recorded 13; this run recorded 8, all within the Phase 0 set. No styles changed. Not explained.
10. **Not pushed, no pull request.** The branch exists locally only.

## 8. Recovery

See `docs/RESTORE-RECOVERY.md`.

## 9. Management Directive 007 addendum (2026-11-30)

Changes since the original Phase 1A report:

- **Backup safeguard acknowledgment.** Replacement now also requires ticking "I have saved the downloaded file." A download alone is not proof of retention, so the UI no longer implies one.
- **Explicit completion.** Success shows a "Backup restored" summary with record and deck counts. The reload happens only when the user chooses "Show my restored binder". The earlier automatic reload is removed.
- **Single-flight confirmation.** A second confirmation click cannot start another transaction in the UI.
- **Failure-handling tests** added: unit `collectionRestoreFailures.test.ts` (13) and browser cancel, acknowledgment gate, offline restore and double confirmation (×5 viewports).
- **Same-origin and historical evidence.** Driver `tests/evidence/sameOriginUpdate.mjs`, 14/14 checks, archived in `docs/evidence/phase1a/`. Includes restoring a real backup from the original `2a665f0` build with strict equality, and rollback preservation.
- **Protection hashes.** Proposal only, not applied: `docs/PROTECTION-HASH-PROPOSAL-PHASE1A.md`. Original manifests archived in `docs/protection-baseline/2a665f0/`.
- **Other Directive 007 deliverables:** `docs/ACCEPTANCE-MATRIX-PHASE1A.md`, `docs/ENG-016-CORRUPTED-STORAGE-RECOVERY.md` (design proposal), `docs/AUDIT-REGISTER.md`, `docs/PHASE1B-ACCESSIBILITY-PREP.md`, `docs/MANAGEMENT-RECORD.md` (updated).

Final validation on the settled tree (commit `af055f0` plus the lint-only evidence-script fix):

| Check | Result |
|---|---|
| Lint (`eslint .`) | Pass |
| Typecheck (`tsc -b`) | Pass |
| Build | Pass |
| Unit | 1028 passed / 1 failed (1029). The failure is the protection check (experimentalAnalyzer baseline). |
| Prototype | 186 passed / 2 failed (188). Both failures are protection checks. |
| Browser full suite | 597 passed / 23 failed / 15 skipped (635). The 23: 10 environmental (`PRE_ANALYZER_DIST`), 5 Brew Lab target mismatch, 8 contrast (a subset of the Phase 0 set). Restore tests: 30 of 30 passing. |

Protection checks fail until management approves the five-entry refresh. The refresh was not applied.
