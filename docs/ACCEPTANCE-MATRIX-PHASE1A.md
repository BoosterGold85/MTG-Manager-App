# Phase 1A restoration acceptance matrix

Criteria from Management Directive 007 §5. Dispositions: **passed**, **failed**, **untested**, or **environmentally blocked**. Evidence is cited by test or artifact. Commit under review: `af055f0` (with `1afc7fc` and `9f0dd7f` beneath it).

| # | Criterion | Disposition | Evidence and caveats |
|---|---|---|---|
| 1 | Historical valid backups remain supported | **passed** | A real backup from the original build at `2a665f0` (`applicationVersion: "0.6.14"`, no `formatVersion`) is restored by the Phase 1A build with strict equality. Evidence: `docs/evidence/phase1a/backup-from-original-v0.6.26-2a665f0.json`, `same-origin-results.json` (check `historical-restore-strict-equality`). Unit `collectionRestore.test.ts` also covers the 0.6.x envelope. |
| 2 | Correct application version metadata is exported | **passed** | Unit "backup envelope" test; browser `restore.spec.ts` and `decks.spec.ts` assert `applicationVersion === package.json version`. |
| 3 | Empty and populated installations can be restored | **passed** | Empty-store restore: unit (`seedEmpty` then restore). Populated-store restore: unit "replaces existing data with an empty backup" and browser restore from a populated store after loss simulation. Caveat: the browser loss scenario is an empty store without decks. |
| 4 | Existing storage keys and schema remain unchanged | **passed** | Database `mtg-manager-collection` v1, store `state`, key `collection`, `schemaVersion: 1`. `collectionRepository.ts`, `deckRepository.ts`, `models/collection.ts` are byte-identical to the baseline (`docs/PROTECTION-HASH-PROPOSAL-PHASE1A.md` §4). Same-origin driver check `update-stored-state-identical`. |
| 5 | Decks, quantities, assignments, corrections, candidates and intent survive round-trip | **passed** | Unit round-trip (strict equality except revision). Browser restore asserts items, decks, assignments, candidates, intent. Same-origin historical restore asserts strict equality of the whole authoritative state. |
| 6 | Invalid files and broken references write nothing | **passed** | Unit `collectionRestoreFailures.test.ts`: 6 mutated-backup cases (negative and fractional quantities, assigned over owned, unassigned mismatch, missing collection metadata, missing deck-entry metadata), each rejected with "failed integrity checks". Browser: invalid file leaves stored items and decks unchanged. |
| 7 | Unsupported schemas write nothing | **passed** | Unit: state schema 2, schema as string, format version 99. Each refused before any write. |
| 8 | Canceling a preview writes nothing | **passed** | Browser `cancelling a preview before committing writes nothing`: stored state equal before and after. Unit `parsing and previewing never write` (`save` spy not called). |
| 9 | Stale previews cannot overwrite intervening changes | **passed** | Unit: a newer stored revision is preserved when a restore is attempted at the previewed revision. Browser: a collection change after preview disables Replace and prompts reselection. Caveat: the browser test exercises the UI lock; the write refusal itself is proven at the repository level. |
| 10 | Duplicate confirmation cannot produce multiple restoration transactions | **passed, with a caveat** | UI: single-flight guard plus browser double-click test (revision steps exactly once). Repository: two concurrent restores produce one fulfilled and one rejected. Caveat: the second call reaches the repository and is rejected by revision; it is not prevented before the write. The UI guard prevents the second call in the browser path. |
| 11 | Failed transactions preserve existing authoritative data | **passed** | Unit "a failed write leaves the existing authoritative data untouched" (`IDBObjectStore.put` forced to throw; stored state equals the pre-restore state). |
| 12 | A successful restore increments the revision exactly once | **passed** | Unit (`rev + 1`); browser (`revisionBefore + 1`); same-origin (`1 -> 2`). |
| 13 | Restored data survives application reload | **passed** | Browser: after the explicit reload, stored state is compared with the backup. Same-origin: after rollback to the original build, the restored state is read unchanged. |
| 14 | Restoration requires no network service | **passed** | Browser `offline restore succeeds…` runs with `context.setOffline(true)` during replacement. |
| 15 | Existing import, ownership and scoring behaviour unchanged | **passed, with a caveat** | No file under `src/upgrades`, `src/synergy`, `src/dna`, `src/standard`, `src/legacy`, `src/experimental`, `src/intelligence`, `src/import` or `src/decks` changed (`git diff --name-only 2a665f0 HEAD`). Full suites: the only failures are the pre-existing environmental and contrast set and the protection checks (see criteria 16 and §6 of the Phase 1A report). Caveat: import flows are tested by the existing suite, not re-audited. |
| 16 | Same-origin update and rollback preservation demonstrated | **passed** | Driver `tests/evidence/sameOriginUpdate.mjs`: 14/14 checks (`docs/evidence/phase1a/same-origin-results.json`). Covers stored record identity, decks, assignments, candidates, corrections, unrelated localStorage and IndexedDB sentinels, app open after update and after rollback. Caveat: the synthetic collection has 2 records and 1 deck. A larger collection has not been tested. |

## Environmentally blocked or untested

- **Physical iPhone validation:** environmentally blocked (no device). Emulation is not device evidence.
- **WebKit iPhone project (`webkit-iphone`):** untested (opt-in, `TEST_WEBKIT`).
- **Live deployment:** environmentally blocked (network policy). No deployment is authorized.
- **Protection checks:** blocked on management approval of the five-entry hash refresh (`docs/PROTECTION-HASH-PROPOSAL-PHASE1A.md`). Not a test failure in the restore code.

## Summary

- Passed: 16 of 16 criteria, with caveats on 10, 15 and 16 as stated above.
- Failed: none in the restore acceptance criteria.
- Untested: none in the directive's list. WebKit and physical devices are outside the list.

## Directive 008 corrections (commit 3dfaf04 and later)

| Item | Disposition | Evidence |
|---|---|---|
| **A. Format allow-list** (missing, 1, 2 only; zero, negative, fractional, string, null, boolean, array rejected; integers above 2 reported as newer) | **passed** | Unit `restoreHardening.test.ts`: 3 accepted, 7 rejected, 1 newer-version case. |
| **A. Shape validation beyond validateState** (malformed metadata, invalid field types, mismatched deck references) | **passed** | Unit: 8 type cases, 1 mismatched assignment, 1 decklist entry type. `validateState` alone accepts a numeric card name, demonstrated by a test (`validateState gap evidence`). |
| **A. Preserves legitimate historical states and allocation conflicts** | **passed** | Unit: assigned-above-owned with decks accepted; historical record missing optional fields accepted; the historical `0.6.14` backup from the original build restores (`same-origin-results.json`). |
| **B. Post-restore state (no stale dialog)** | **passed** | Browser `after a committed restore the dialog cannot be dismissed`: Escape, backdrop, close button and Clear/Export disabled; reload is the only action. |
| **C. Operation lifecycle** (closeDisabled while busy and after commit; acknowledgment reset on each safeguard; single-flight; uncertain outcome read back) | **passed** | Browser `a new safeguard download resets the saved-file acknowledgment`; unit `restoreOutcome` (committed, not-committed, unknown); single-flight test from Phase 1A. |
| **D. Size policy** (one limit for export and restore; UTF-8 bytes; export refuses when it cannot restore) | **passed, with limitation** | Unit: byte-measured limit, export refusal with no file, compact export accepted by restore. Measurements: `docs/BACKUP-SIZE-EVIDENCE.md`; largest supported tested 24,500 records (24.87 MiB). iPhone memory not measured. |
| **E. Preview completeness** (file name, format and schema, quantities, empty-backup warning) | **passed** | Browser `an empty backup over a populated collection shows a prominent warning`; unit `preview completeness`. |
| **E. Materially different populated replacement previewed accurately** | **passed** | Browser `a populated backup replacing a materially different populated collection is previewed accurately and restored`: preview record changes and deck changes asserted against the real state; post-restore state equals the exported file. |

## Directive 009 final acceptance (after commits 23d0bf2 to ea63cad)

| Item | Disposition | Evidence |
|---|---|---|
| Lifecycle: uncertain outcome locks the binder (no Replace, safeguard, export, clear, recalculation, file selection; dialog not dismissible) | **passed** | Browser `an unknown restore outcome locks the binder and never claims the data is intact` (forced write and read-back failure), 5 viewports. |
| Lifecycle: no claim that data is intact unless established | **passed** | Same test asserts the dialog text contains neither "Nothing was changed" nor "intact". |
| Lifecycle: missing record after populated preview is unknown, not unchanged | **passed** | Unit `a missing record after a populated preview is unknown`; empty preview remains not-committed. |
| Size: 25 MiB retained; limitation communicated; replacement refused without a safeguard | **passed** | Restore UI text; `safeguard()` keeps replacement locked when the export is refused; unit export refusal. |
| Size: owner-operated local check | **not performed by the assistant (owner action)** | `docs/OWNER-COLLECTION-SIZE-CHECK.md`. Release decision waits for the recorded result. |
| ENG-017 created; large-backup memory in iPhone checklist | **passed** | `docs/ENG-017-LARGE-COLLECTION-BACKUP.md`; `docs/IPHONE-SMOKE-CHECKLIST.md`. |
| Protection manifests pass (entries 1, 2, 4, 5 and 3) | **passed** | Unit and prototype: 1252 of 1252 (commits e601a23, ea63cad). |
| Affected unit tests | **passed** | Unit suite 1252 of 1252 across unit and prototype. |
| Affected browser tests (restore, management, storage recovery) | **passed** | 95 of 95 across five viewports. |
| Lint, typecheck, production build | **passed** | Lint 0, tsc 0, build 0. |
| Same-origin and historical-backup evidence | **reused** | Persistence and the backup format are unchanged in this increment (14 of 14, previous run). |
| Physical iPhone and WebKit | **environmentally blocked** | Not run. Required before release. |

Phase 1A is ready for final review, subject to the owner's size check and the iPhone checklist.
