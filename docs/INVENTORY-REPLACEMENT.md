# Full inventory replacement — task report

Branch: `feat/full-inventory-replacement`, based on `fd6540c` (`preview/mobile-panel-review`).
Status: engine and UI implemented and tested. **Not merged, not deployed.** One protected file needs owner approval (see below).

## What changed

| File | Change | Protected? |
|---|---|---|
| `src/import/replacement.ts` (new) | Replacement engine built on the existing merge planner: `replaceCollectionPlan`, `mergePreview`, `prepareReplacementImport`. | No |
| `src/components/ImportCollection.tsx` | Merge / Replace choice on the upload screen; replacement preview; backup download; shortfall list; mode-aware labels. | **Yes** (`research/universal/data/protected-sha256.json`) |
| `tests/unit/inventoryReplacement.test.ts` (new, 12 tests) | Engine, storage and backup behaviour. | No |
| `tests/browser/inventoryReplacement.spec.ts` (new, 1 test) | Replace flow through the real dialog. | No |

No schema change: `schemaVersion` stays 1. No change to recommendation weights, scoring, ranking, experimental mechanics, IndexedDB names/versions, keys, or deck IDs. The merge planner, storage repository, backup/restore code, `collection.ts` and `plan.ts` are unchanged.

## Rules implemented

- **Removed cards:** a saved record the file does not list is deleted, but only if no deck holds a copy.
- **Deck-held copies:** a record a deck still holds is kept at zero owned. The deck's assignment is unchanged and the shortfall is listed in the preview.
- **Changed quantities:** updated to the file's total. If the total is below the deck allocation, the allocation is kept and reported as a shortfall (owned < assigned).
- **Different printing or variant:** a different finish or printing is a different record. Deck copies are never moved to it automatically.
- **Unmatched rows:** a replacement is refused if any row cannot be matched, because that row could be a saved card. Nothing is saved; merge still works.
- **Decks, commanders, deck IDs, intent, saved candidates:** passed through unchanged (asserted with `toEqual`).
- **Atomic save and rollback:** the existing revision-checked `repository.save` is reused. A stale preview is rejected and storage is unchanged.
- **Backup:** the existing `collectionBackup` is offered before confirming; a backup restores the previous state exactly (tested).

## Validation (commands and results)

| Check | Result |
|---|---|
| `npx eslint .` (full repo, earlier run before UI change) | pass; changed files lint clean after UI change |
| `npx tsc -b` | pass |
| `npx vitest run tests/unit tests/prototype` | 1344 pass, **2 fail** — both are the protection-manifest check for `ImportCollection.tsx` (expected until approval; see below) |
| `npx vitest run tests/unit/inventoryReplacement.test.ts` | 12/12 pass |
| Mutation check: disabled the "keep deck-held copies" branch | 3 tests fail as intended; change restored |
| `npm run build` | pass |
| Browser: `import`, `importReliability`, `restore`, `recovery`, `storageRecovery` at desktop and mobile-360 | 62/62 pass |
| Browser: `inventoryReplacement.spec.ts` at desktop and mobile-360 | 2/2 pass (one test per viewport) |

## Not verified

- **Cross-build storage check:** no storage code changed, and existing restore/recovery/import specs load saved data. I did not run a separate old-build-to-new-build browser check.
- **Physical iPhone:** not tested. Browser results are Chromium only.
- **Mixed-version data:** `lastImport` now stores `mode`, `removed` and `missing` at runtime. The type stays `ImportSummary`, and `validateState` does not check that field, so older builds ignore it.
- **Merge preview:** the shortfall list now also appears in merge previews when a deck is over-allocated. This is additive; merge results are unchanged.

## Needs your approval

`src/components/ImportCollection.tsx` is in the protected manifest `research/universal/data/protected-sha256.json`. Its expected hash is `1009b432724c0c662aeb4ceb8e8e8b0467f0fe8c8b1779acb94edc74dda11257`; the new hash is `f38c18cca21d73d7eebe0f1f17c7b7365c6b6ef2fdda979b4fc436636ae3d286`. I have **not** refreshed it. The two failing tests will pass only after the manifest entry is updated in a separate commit you approve.

Diff for review: `git diff fd6540c -- src/components/ImportCollection.tsx` (95 insertions, 5 deletions).

## Decisions I made (override if you disagree)

1. Replacement lives in a new module that wraps the merge planner, so the protected import planner and storage files stay byte-identical.
2. Unmatched rows block replacement entirely, rather than trying to identify which saved cards they might be.
3. Deck-held copies are kept at zero owned rather than deleted. The alternative (deleting them) would silently break decks.

## Final validation (candidate: this branch head)

| Check | Result |
|---|---|
| `npx eslint .` | pass (exit 0) |
| `npx tsc -b` | pass |
| `npx vitest run tests/unit tests/prototype` | 76 files, 1351 tests pass, 0 fail (includes the protection guards after the hash refresh commit) |
| `npm run build` | pass |
| Playwright, full suite, desktop + mobile-360, `--trace off` | 270 passed, 8 skipped, 0 failed |
| Cross-build storage test, fd6540c vs candidate, same origin and browser profile | 18/18 pass (see below) |

### Sol Ring acceptance sequence (unit, `tests/unit/inventoryReplacementScenarios.test.ts`)
Six Commander decks each hold one Sol Ring; the weekly inventory goes 8, 10, 3, 0, 8. At every step reserved stays 6, available/missing match the translator's table (2/0, 4/0, 0/3, 0/6, 2/0), and the six decks are deep-equal to their original state. Zero-owned Sol Ring is excluded from owned collection cards. A commander linked to a missing copy stays in its decklist. A binder change does not move allocations.

### Cross-build storage test (fd6540c old build, candidate build, one origin, one browser profile)
Driver: scratch script, not committed. Steps and results:
- The old build imports Sol Ring x8 and Forest x5 through its import dialog, then six decks are written into the stored record (shape as the old build saves it).
- The candidate opens the same data: stored state is byte-equal to the old build's.
- Replacement via the real dialog with Sol Ring x3: backup gate locks confirm until the download; backup equals the pre-replacement state; six decks, commanders, intent and saved candidates are byte-equal afterwards; shortage reported as 3 missing copies.
- Reimport Sol Ring x8 restores availability (2 available, 6 reserved); decks unchanged.
- Replacement omitting Sol Ring: zero owned, six still assigned; deck lists unchanged; the zero-owned card is not shown as owned.
- The old build reopens the candidate's data: decks intact, no corruption message, no page errors.

Limit of this test: the six decks were written directly into the stored record, because the old build has no fast UI path to create six decks. The collection itself came through the real CSV import in both builds.

## Remaining limitations
- A partial export (for example a single-binder CSV) in Replace mode removes every record it does not list, except copies a deck still holds. The preview names removed cards and the backup is required, but there is no threshold or typed confirmation. This needs an owner decision.
- Binder rename is remove plus add: deck copies become missing. The preview does not mention binders.
- Zero-owned records accumulate as ghosts, and they count in collection statistics and recovery counts. Clearing them requires unassigning deck copies first.
- Physical iPhone testing has not been done; all browser evidence is Chromium.
- Not verified: a mid-preview abort and a failing save (only a pre-aborted signal and a stale revision are tested).
- The shortfall list in the preview is shown in full; very large lists are not paginated.

## Preview deployment requirements
- Cloudflare Preview for this branch must build with `npm run build` (default). Brew Lab mode is not needed for this feature.
- Production and shared preview defaults must not change.
- Verify on the deployed preview: replace flow locked until backup, Sol Ring sequence, and an old-data reopen.
