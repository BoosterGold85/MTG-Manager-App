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
