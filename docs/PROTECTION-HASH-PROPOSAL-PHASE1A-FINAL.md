# Final protection-hash proposal: Phase 1A (Directive 008 §2)

**Status: PROPOSED FOR ACCEPTANCE. NOT APPLIED.** This supersedes `docs/PROTECTION-HASH-PROPOSAL-PHASE1A.md`.

Computed on commit `3dfaf04` (corrections A–E), with the guard's own normalization (`tests/prototype/productionBoundary.ts`), by evaluating every entry of both manifests. Original values are from the audited baseline `2a665f0`, archived unchanged in `docs/protection-baseline/2a665f0/`.

## 1. Entries

| # | Manifest | File | Original (baseline) | Final (proposed) | Status |
|---|---|---|---|---|---|
| 1 | `tests/data/analyzer-protected-baseline.json` | `src/storage/collectionManagement.ts` | `319510f515b3b0460c5e862771570da1b84fda3452683473a9e6a38cf26354a2` | `5f054073067351ff8d7cd645163497af70b830263624ca5f19d9b30ecda626c0` | **Proposed for acceptance** |
| 2 | `research/universal/data/protected-sha256.json` | `src/storage/collectionManagement.ts` | `319510f515b3b0460c5e862771570da1b84fda3452683473a9e6a38cf26354a2` | `5f054073067351ff8d7cd645163497af70b830263624ca5f19d9b30ecda626c0` | **Proposed for acceptance** |
| 3 | `research/universal/data/protected-sha256.json` | `src/components/ManageCollection.tsx` | `7e0b3cb0ec1f8fb2830de1467bd0a3dc563573633e5b80d24ace088a049b1361` | `8bf2172d787a48212a331419edaf6bc422e4f59a900974e929da0a506b5b52dd` | **Pending.** Corrected in §3 below; final value not yet accepted. |
| 4 | `research/universal/data/protected-sha256.json` | `tests/unit/decks.test.ts` | `d7521035aa8048a498d6866acec9b7dfcd204d4811e2e08e1324222453c0c0fb` | `65fb73320ca8945c97170589f03715a46d88aa0b8b687bf4eee419803b0e9667` | **Proposed for acceptance** |
| 5 | `research/universal/data/protected-sha256.json` | `tests/browser/decks.spec.ts` | `444610696fd52f878991a8301e35e1424793aee31addd3a4da66be4848dfede0` | `7fe7f53a266b67686a5cd358389b28b7a2560d490d8c64020c25f9da714b6854` | **Proposed for acceptance** |

No other entry differs. Of 376 entries (336 prototype, 40 unit), 371 match. **Newly affected protected files: none.** The restore module (`src/storage/collectionRestore.ts`) and all new tests are not in either manifest.

Entries 1 and 2 changed after the earlier review, because the compact export and size limit were added. Their earlier proposed value (`fad37abc…`) is superseded and must not be applied.

## 2. Corrected diff against the audited baseline (`git diff --numstat 2a665f0 3dfaf04`)

| File | Changed | Scope |
|---|---|---|
| `src/storage/collectionManagement.ts` | +25 / −3 lines | Version from `package.json`; `formatVersion: 2`; size limit and UTF-8 byte measurement; compact export; `BackupTooLargeError`. Storage reads and writes unchanged. |
| `src/components/ManageCollection.tsx` | +159 / −10 lines | Restore UI only (entry 3, pending). |
| `tests/unit/decks.test.ts` | +2 / −1 lines | One assertion: `"0.6.14"` → package version. Plus one import. |
| `tests/browser/decks.spec.ts` | +2 / −1 lines | Same assertion; JSON import in the form the repo already uses. |

Confirmations:
- **No scoring, ranking, analyzer or recommendation change.** `git diff --name-only 2a665f0 3dfaf04` contains no code path under `src/upgrades`, `src/synergy`, `src/dna`, `src/standard`, `src/legacy`, `src/experimental`, `src/intelligence`, `src/import` or `src/decks`. The only filter matches are archived documentation files (names containing "upgrade" or "analy").
- **Storage schema, keys and repository unchanged.** `collectionRepository.ts`, `deckRepository.ts`, `collectionSync.ts`, `scryfallCache.ts`, `models/collection.ts` and `App.tsx` are byte-identical to the baseline.
- **Test assertions reflect the authorized correction, not weakened coverage.** Only the two version assertions changed. No test was removed, skipped or loosened.

## 3. Why each protected file changed

1. **`collectionManagement.ts`** (entries 1, 2). Directive 006 §3 and 008 §D: the backup stamps the real version, `formatVersion: 2` is written, and one UTF-8 size limit applies to export and restore. The export is compact JSON, which is the same format without indentation.
2. **`ManageCollection.tsx`** (entry 3, pending). Restore UI with: preview (file name, format and schema, record-level changes, empty-backup warning), saved-file acknowledgment reset on each safeguard, dialog lock while busy and after a committed restore, and an uncertain-outcome read-back. Entry 3 is not included in the refresh patch.
3. **`decks.test.ts` and `decks.spec.ts`** (entries 4, 5). Each has one assertion that encoded the hardcoded `"0.6.14"` defect. It now asserts the package version.

## 4. Refresh patch (prepared, verified, not applied)

`docs/protection-baseline/PHASE1A-HASH-REFRESH-candidate.patch` changes only the four approved entries (1, 2, 4 and 5). It was verified with `git apply --check` and contains 4 removed and 4 added lines.

**Apply procedure after acceptance:**
1. `git apply docs/protection-baseline/PHASE1A-HASH-REFRESH-candidate.patch`.
2. Commit alone, with the old and new values in the commit message.
3. Verify: `npx vitest run tests/unit/experimentalAnalyzer.test.ts tests/prototype`. Expected result after step 1: **every check passes except entry 3** (`ManageCollection.tsx`), which remains pending.

**Entry 3** can be approved and applied only as a separate commit after acceptance. If `ManageCollection.tsx` changes again, its hash must be recomputed first.

## 5. Constraints honoured

- Original baseline archived and unchanged.
- No regenerated manifests and no unrelated hashes changed.
- The permission system refused an earlier refresh attempt; no refresh has been applied in this increment, and none will be applied without acceptance.
