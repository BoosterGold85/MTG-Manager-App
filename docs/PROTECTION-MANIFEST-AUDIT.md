# Protection manifest audit

Audit of the four protected-file hashes that do not match their raw working-tree bytes, and of the three (plus one) hashes refreshed in commits `fc5df3b` and `1485e33`.

- Branch: `feat/personal-brew-intelligence`. HEAD at audit start: `1485e33`.
- Manifests: `research/universal/data/protected-sha256.json` (universal) and `tests/data/analyzer-protected-baseline.json` (analyzer baseline).
- Read-only audit. No manifest, hash file or production file was edited, refreshed or regenerated. Nothing was pushed.
- Scope note: this file contains commit hashes, paths and hashes only. No private collection or deck data.

## 1. Test results (verified by command)

| Command | Result |
|---|---|
| `npx vitest run tests/prototype/universalRemediated.test.ts tests/prototype/browserUniversalRemediated.test.ts` | 2 files, **80/80 passed**, exit 0 |
| `npx vitest run tests/unit/experimentalAnalyzer.test.ts` | 1 file, **9/9 passed**, exit 0 |

What the protection assertion checks: in both prototype files, the test `preserves existing source, scoring, collection and frozen-test files byte for byte` loops over **every** entry of `research/universal/data/protected-sha256.json` and compares `sha256(productionBoundaryBytes(path))` with the recorded value. `productionBoundaryBytes` (`tests/prototype/productionBoundary.ts`) is not a raw read. For four paths it strips the reviewed v0.6.26 activation lines and reverts the version fields before hashing. Those four paths are therefore checked, and they pass, but against normalized bytes, not the raw files.

The analyzer test (`tests/unit/experimentalAnalyzer.test.ts`, line 43-44) reads `tests/data/analyzer-protected-baseline.json` and compares **raw** bytes. It passes, which covers the refreshed `src/models/deck.ts` and `src/storage/collectionRepository.ts` entries in that file.

No failing assertion exists in these runs. At HEAD the protection test does not fail on any of the four files.

## 2. Task A: the four files whose raw bytes differ from the manifest

### 2.1 Raw versus recorded (verified by command)

| File | Recorded (universal manifest) | Raw sha256 at HEAD | Raw == recorded | Normalized (as the test hashes it) == recorded |
|---|---|---|---|---|
| `package.json` | `4ed5e366cd6ce0b6…` | `876cc2a4049750839910314acb76d315cb46d7c9bfada921aae4d80b0a921f99` | no | yes |
| `package-lock.json` | `8300631f42292ff1…` | `714d82e183d32a297dd6dcb9527ee2c6f090ff892d1cc100df845a8488327638` | no | yes |
| `src/components/DeckLibrary.tsx` | `a5e03fd209af0fda…` | `18b6bd97dfd5d1a23239e99acd777a7eba5e66fc9fc94064d7838943a4075f69` | no | yes |
| `tests/browser/lookupTransport.spec.ts` | `11bed8c3d61ffa61…` | `20969e4c114d653006b0b371dfc3e8d3888f83fdee704676843f1b19020027c6` | no | yes |

The normalized column was computed by a Python mirror of `productionBoundary.ts` (full-string comparison), and independently by the vitest run above.

### 2.2 History (verified by command)

- Per-commit blob hash for every commit that touches each file (`git log --follow`), compared with the manifest value recorded at that commit.
- Recorded value equals the raw blob at:
  - `package.json`: `65be471` (v0.6.25 release)
  - `package-lock.json`: `65be471`
  - `src/components/DeckLibrary.tsx`: `3f51e3a`
  - `tests/browser/lookupTransport.spec.ts`: `a7eb7c4` (v0.6.23)
- The four values were last written in manifest commit `b2bbdeb` (dormant Universal Synergy Engine module). They were **in sync at `b2bbdeb`**: blob hash equal to manifest value, and the four manifest values have stayed unchanged in every later commit through `1485e33`.
- **First raw mismatch: `a7bf02c`** ("feat: add read-only Experimental Synergy Analyzer (v0.6.26)") for all four files. In the parent `a7bf02c^` the raw blobs still equal the recorded values.

Later commits that changed these four files:

| File | Commits after `a7bf02c` (oldest first) |
|---|---|
| `package.json` | `b57401f` (adds `build:brew-lab`), `07394d8` (adds `test:brew-lab`), `1bcd37b` (removes `test:brew-lab`) |
| `package-lock.json` | none |
| `src/components/DeckLibrary.tsx` | `b57401f` (BrewLab import and mount) |
| `tests/browser/lookupTransport.spec.ts` | none |

### 2.3 What the mismatch is, and why the test passes anyway

The hashes are **stale by design**, not repaired. `a7bf02c` changed the four files and left the manifest untouched. It also added `tests/prototype/productionBoundary.ts`, whose own header says "Explicit v0.6.26 activation exceptions, NOT a refreshed protection snapshot." `b57401f` extended that normalizer with the BrewLab import/mount and the `build:brew-lab` line. The normalizer strips only these items:

- `package.json`: the `build:brew-lab` line, and `"version": "0.6.26"` → `"0.6.25"`.
- `package-lock.json`: the two `"version": "0.6.26"` fields → `"0.6.25"`.
- `src/components/DeckLibrary.tsx`: the `ExperimentalSynergyAnalyzer` and `BrewLab` import lines and mount lines.
- `tests/browser/lookupTransport.spec.ts`: the `pkg` JSON import, and `version:pkg.version` → `version:'0.6.23'`.

Any other byte change in these files would still fail the protection test. The exemption is narrow, but it is a **new** mechanism that makes the raw files look unprotected; the manifest itself is not in sync with the raw files.

### 2.4 Per-file verdicts

**`package.json`: intentional, with one accidental residue.**
- `a7bf02c`: version `0.6.25` → `0.6.26`. Intentional (the v0.6.26 authorization in `AGENTS.md` and `PROJECT_MEMORY.md`).
- `b57401f`: adds `"build:brew-lab": "tsc -b && vite build --mode brew-lab"`. Intentional; documented in `docs/BREW-LAB-RELEASE.md`.
- `07394d8`: adds `"test:brew-lab"`. Its message says the Brew Lab spec "now runs via 'npm run test:brew-lab'".
- `1bcd37b`: **removes `"test:brew-lab"`**. Its message is "chore: keep package.json unchanged (protected); Brew Lab command documented in docs/RC-VALIDATION.md". The diff does not match that message:
  - The change is a deletion of one script line, not a revert to the protected bytes.
  - `docs/RC-VALIDATION.md` has no `brew-lab` or `brewLab` match (`git grep`).
  - `playwright.config.ts:6` still says "`npm run test:brew-lab`", and no such script exists at HEAD.
  - The script is not stripped by the normalizer, so removing it is what lets the protected-file check pass on the `package.json` hash. This is an inference from the sequence `07394d8` → `1bcd37b`, not a stated fact.
- Verdict: the version and `build:brew-lab` changes are intentional. The `test:brew-lab` removal is **accidental or at least unsupported**: it breaks the documented Brew Lab run command and contradicts its own commit message.

**`package-lock.json`: intentional, and version-only.**
- `git diff 65be471 HEAD -- package-lock.json` is 2 insertions and 2 deletions. The `a7bf02c` hunks are the two `"version"` fields, `0.6.25` → `0.6.26`. No dependency entries changed.

**`src/components/DeckLibrary.tsx`: intentional.**
- `a7bf02c`: mounts `ExperimentalSynergyAnalyzer` on the Commander/Legacy Overview tab. Matches the authorized analyzer boundary.
- `b57401f`: mounts read-only `BrewLab` on the Upgrades tab. Intentional per the Brew Lab checkpoints.

**`tests/browser/lookupTransport.spec.ts`: intentional, with a judgement point.**
- `a7bf02c` replaces the literal `version:'0.6.23'` with `version:pkg.version`.
- Version history: `package.json` was `0.6.24` at `26751d0` and `0.6.25` at `65be471`. So the literal had not followed the release version (inferred from the version fields; not run).
- Judgement point: the expectation is now derived from `package.json`, not a fixed literal. That fixes the stale value but means the assertion no longer pins a version. The normalizer restores the literal for hash purposes. Management should decide whether this is acceptable. It is not a protected-expectation edit made to move a metric.

### 2.5 Answers to the Task A questions

- **Stale or never in sync?** Stale. The recorded values were in sync at `b2bbdeb`. `a7bf02c` changed the raw files, the manifest was not refreshed, and the mismatch is now masked by `productionBoundaryBytes`.
- **Does the recorded hash match a historical version?** Yes, for each file (see 2.2).
- **Which commit first introduced the mismatch?** `a7bf02c` ("feat: add read-only Experimental Synergy Analyzer (v0.6.26)").
- **Does the protection test fail at HEAD?** No (80/80).
- **Should the four hashes be refreshed?** Not in this audit. The one unintended item is the `test:brew-lab` removal, which should be decided separately.

## 3. Task B: the refreshed hashes

### 3.1 Refresh commits (verified by command)

- `fc5df3b` changes only `research/universal/data/protected-sha256.json` (3 entries) and `tests/data/analyzer-protected-baseline.json` (2 entries). No other file.
- `1485e33` changes only `research/universal/data/protected-sha256.json` (1 entry, `src/decks/decks.ts`).
- Neither commit edits a `.ts` test file (`git show --stat`).
- Source-fix commits, for reference:
  - `d5e5f8d` changes 8 files: `ManageCollection.tsx`, `models/deck.ts`, `storage/collectionRepository.ts`, `storage/collectionRestore.ts`, plus 4 test files.
  - `e073eb8` changes `storage/collectionRestore.ts` and 1 unit test. Neither is pinned.
  - `71fffd7` changes `src/decks/decks.ts` and adds 2 browser test files.

### 3.2 Per-file check

| File | Manifest(s) | Committed content sha256 == manifest (verified) | Previous recorded blob (commit) | Diff since previous blob | Verdict |
|---|---|---|---|---|---|
| `src/models/deck.ts` | universal and analyzer baseline | yes, both (`f688d1ca8b8edb0d…`) | `ca18ab40…` (`3f51e3a`) | Adds optional `unresolved?: true` field and comments. Type-only, no runtime code. Matches `d5e5f8d`. | **Verified** |
| `src/storage/collectionRepository.ts` | universal and analyzer baseline | yes, both (`e970154fabcf3aca…`) | `cb8c4e5f…` (`3f51e3a`) | Unresolved-line acceptance and allocation refusal in `validateState`. Matches `d5e5f8d`. Details in 3.3. | **Verified** (intended; relaxation noted) |
| `src/components/ManageCollection.tsx` | universal only | yes (`c79d1768f117d1b9…`) | `a21145b2…` (`23d0bf2`) | Export notice, drag-and-drop, restore UI. Matches `fc5df3b` and `d5e5f8d`. Sampled only (removals and notice lines reviewed); not read line by line. | **Verified** hash; diff **partly reviewed** |
| `src/decks/decks.ts` | universal only | yes (`031bbd14a7fc002f…`) | `83c180b8…` (`500ed0f`) | Filter for unresolved rows in `deckStats`. Matches `71fffd7`, `1485e33`. | **Verified** |

Previous blobs were checked as consecutive: there is no other commit to these four paths between the previous recorded blob and HEAD, apart from the fix commits.

### 3.3 Test-assertion weakening

- `d5e5f8d` modifies two existing test files:
  - `tests/browser/restore.spec.ts`: the expected text is now located inside `.restore-preview` rather than anywhere on the page. This narrows where the assertion looks, so it is stricter, not weaker.
  - `tests/unit/restoreLocator.test.ts`: only type casts were added (`as never`, `as { scryfallId?: string }`). No assertion was removed or changed.
- `e073eb8` removes no test lines.
- Neither refresh commit touches a test assertion.
- Conclusion: no assertion was weakened by the refresh commits.

### 3.4 `deckStats` output when every printing resolves (inferred from code)

- New code in `src/decks/decks.ts`: `rows = allRows.filter(r => !!r.scryfallId && !!state.metadata[r.scryfallId])`.
- When every entry has a `scryfallId` with metadata, the filter keeps every row. `rows` is identical to the old `rows`, so every downstream value is identical: type counts, spell filter, and mana-value average.
- Outputs change only when a row has no printing or no metadata. Those rows were previously either counted or crashed (`typeOf` and `state.metadata[...].manaValue` dereference without guards). Now they are excluded. This is intended per `71fffd7`.
- Caveat: the legacy (no-entries) path builds rows from `scryfall(itemId)`, which can still return `undefined` for a missing item. That path was not changed by this diff.

### 3.5 Refresh-commit claims

- `fc5df3b` says "No other protected file changed" — verified by `git show --stat`.
- `1485e33` says "No other hash was changed" — verified (one-line manifest diff).
- Both commits state that hashes were "computed from the committed file contents" — verified in 3.2.

## 4. Limitations

- Not run: `npm run lint`, `tsc`, build, the browser suite, and `backupRoundTrip`/`restoreLocator` unit tests. This audit is a provenance and hash review, not a behaviour review.
- `ManageCollection.tsx` was reviewed by sampled diff lines only.
- The claim that the literal `0.6.23` lookup assertion was stale at `65be471` is inferred from the version history. The lookup spec was not run.
- The reason for the `1bcd37b` removal is inferred from the commit sequence and the normalizer, not stated by its author.
- Working-tree state during audit: an untracked file `tests/unit/zzIntel.test.ts` existed that this audit did not create. It was not read, staged or committed.

## 5. Recommended decisions (not actioned)

1. Decide whether `test:brew-lab` should be restored to `package.json`. If yes, fix the `1bcd37b` commit message, and check that `playwright.config.ts` and `docs/BREW-LAB-RELEASE.md` match.
2. Decide whether the `productionBoundaryBytes` exemption stays as the long-term mechanism. If it does, record the four exemptions in a reviewed list rather than only in code comments.
3. Decide whether the lookup spec should keep pinning a literal version, or keep the `package.json`-derived expectation.
4. No hash refresh is recommended from this audit. The four recorded values should stay as they are until the decisions above are made.
