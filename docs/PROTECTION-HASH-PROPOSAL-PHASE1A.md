# Protection-hash change proposal: Phase 1A

**Status: PROPOSED. NOT APPLIED. Submitted for management review (Directive 007 §2).**

Approval is requested for the five entries below only. The proposed hashes must be recomputed if any listed file changes before approval.

## 1. Original baseline (auditable record)

Audited baseline commit: `2a665f0fe81d067d4e175ffd5e519d2f86efd25b`. Copies of both manifests exactly as they existed there are stored in `docs/protection-baseline/2a665f0/`:

| File | SHA-256 |
|---|---|
| `analyzer-protected-baseline.json` | `80be80b15c0b5993c55de7797ff4b0ac68c8bceaf1c86fb61f98d973e501349e` |
| `protected-sha256.json` | `6c9e38c8720f77c23616a3ae6b45a475691e5abbe441a5fb54fb8f41aada2f40` |

At the baseline, every entry in both manifests matched its file (guards passed there).

## 2. Affected entries

Verified by evaluating every manifest entry with the guard's own normalization (`tests/prototype/productionBoundary.ts`) against the current working tree at commit `af055f0`.

| # | Manifest | File | Original hash (baseline) | Proposed replacement |
|---|---|---|---|---|
| 1 | `tests/data/analyzer-protected-baseline.json` | `src/storage/collectionManagement.ts` | `319510f515b3b0460c5e862771570da1b84fda3452683473a9e6a38cf26354a2` | `fad37abcc0d595878850f984929da9f484f83f5a40c0a2b6f2fb75768cef6489` |
| 2 | `research/universal/data/protected-sha256.json` | `src/storage/collectionManagement.ts` | `319510f515b3b0460c5e862771570da1b84fda3452683473a9e6a38cf26354a2` | `fad37abcc0d595878850f984929da9f484f83f5a40c0a2b6f2fb75768cef6489` |
| 3 | `research/universal/data/protected-sha256.json` | `src/components/ManageCollection.tsx` | `7e0b3cb0ec1f8fb2830de1467bd0a3dc563573633e5b80d24ace088a049b1361` | `737489eed3f26b44cddc68879db8dfb07eb2921c70a11b8ec60d4ded1d668451` |
| 4 | `research/universal/data/protected-sha256.json` | `tests/unit/decks.test.ts` | `d7521035aa8048a498d6866acec9b7dfcd204d4811e2e08e1324222453c0c0fb` | `65fb73320ca8945c97170589f03715a46d88aa0b8b687bf4eee419803b0e9667` |
| 5 | `research/universal/data/protected-sha256.json` | `tests/browser/decks.spec.ts` | `444610696fd52f878991a8301e35e1424793aee31addd3a4da66be4848dfede0` | `7fe7f53a266b67686a5cd358389b28b7a2560d490d8c64020c25f9da714b6854` |

No other entry differs. Of 376 entries (336 prototype, 40 unit), 371 still match. The 4 prototype entries are not normalized by the guard, so their raw hashes are compared directly.

## 3. Why each file changed

1. **`src/storage/collectionManagement.ts`** (entries 1, 2). Directive 006 item 3: the backup envelope now stamps the real application version from `package.json` instead of the hardcoded `0.6.14`, and adds `formatVersion: 2`. Diff: 11 lines changed (import, version constant, envelope). No storage read or write logic changed.
2. **`src/components/ManageCollection.tsx`** (entry 3). Directive 006 items 4–6 and 007 §3: adds the restore section (file chooser, preview, pre-restore safeguard, saved-file acknowledgment, confirmation, single-flight confirm, explicit completion). The existing export, clear and recalculate controls are unchanged in behaviour.
3. **`tests/unit/decks.test.ts`** and **`tests/browser/decks.spec.ts`** (entries 4, 5). Each has one assertion that pinned the hardcoded `"0.6.14"` backup version. It now asserts the package version, plus one import line. This is a correction of an assertion that encoded the defect, not a removal of coverage. The browser spec also gained the same import form the repo already uses for JSON.

## 4. Confirmations requested

- **No scoring, ranking, analyzer or unrelated behaviour changed.** `git diff --name-only 2a665f0 HEAD` contains no path under `src/upgrades`, `src/synergy`, `src/dna`, `src/standard`, `src/legacy`, `src/experimental`, `src/intelligence`, `src/import`, or `src/decks`, and no file matching upgrade, brew, recommend or analy.
- **Storage schema and keys unchanged.** `src/storage/collectionRepository.ts`, `src/storage/deckRepository.ts`, `src/storage/collectionSync.ts`, `src/storage/scryfallCache.ts`, `src/app/App.tsx` and `src/models/collection.ts` are byte-identical to the baseline.
- **Test assertions reflect the authorized correction.** Only the two version assertions changed. No test was removed, skipped or loosened. Restore coverage was added (unit 28 tests, browser 30 tests across viewports).
- **Diff size against baseline (all files, `git diff --stat 2a665f0 HEAD`):** 12 files, 1,096 insertions, 11 deletions. Per-file detail is in that command's output and the commits `1afc7fc`, `9f0dd7f`, `af055f0`.

## 5. Proposed commit (after approval only)

A separate commit that changes only the five hash values above in the two manifests. No other manifest line changes, and manifests are not regenerated. After it lands, `npx vitest run tests/unit/experimentalAnalyzer.test.ts tests/prototype` should pass all protection checks.

Requested decision: approve, reject, or ask for changes to entries 1–5.
