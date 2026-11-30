# Independent audit register (AUD-001 to AUD-014)

Permanent record provided by management (Directive 007 §6). Each item is reconciled against the implementation on branch `claude/phase1a-backup-restore` (HEAD `af055f0` at the time of this reconciliation). These are investigation findings. They are **not** instructions to fix every item in Phase 1A.

**Disposition vocabulary**

- *Fixed (pending review):* corrected on the Phase 1A branch, with evidence.
- *Confirmed:* verified against source and/or test output; not yet remediated.
- *Partly confirmed:* some aspects verified, others not.
- *Mitigated:* existing tests or code reduce the risk; not independently re-verified.
- *Not investigated:* no evidence gathered in Phase 1A. Out of Phase 1A scope.

| ID | Finding | Disposition | Evidence |
|---|---|---|---|
| AUD-001 | Missing complete backup restoration | **Fixed (pending review)** on Phase 1A branch | Phase 0: `JSON.parse` absent from `src/`; file inputs accept only CSV and deck text. Phase 1A: `src/storage/collectionRestore.ts`; unit `collectionRestore.test.ts` (15), `collectionRestoreFailures.test.ts` (13); browser `restore.spec.ts` (6 tests × 5 viewports); same-origin driver `docs/evidence/phase1a/` (14/14 checks). |
| AUD-002 | Collection import reliability and interruption recovery | **Mitigated** | Existing browser tests `importReliability.spec.ts` (interrupted preview retry; 4,421-row CSV with one malformed printing) and `import.spec.ts` (storage failure leaves the old collection intact). Passing in both Phase 0 and Phase 1A full runs. Not re-audited. |
| AUD-003 | Commander singleton validation | **Partly confirmed** | `commanderEligible` in `src/decks/decks.ts` checks legendary creature or "can be your commander" text. Import caps commanders at two with a Partner/Background warning (`src/decks/deckImport.ts`). Copy limits exist via `copyLimit` (`src/decks/formats.ts`). Singleton enforcement for non-basic cards in the 99 not verified. |
| AUD-004 | Incomplete Commander eligibility, pairing, ban-list and deck-size validation | **Confirmed** | No ban-list check found in `src/decks`, `src/standard`, `src/legacy` or `src/intelligence`. Pairing is limited to a two-commander cap with no partner-compatibility check. No deck-size (99 + commander) validation found; `decks.ts` mentions 99 only in comments. Format legality uses Scryfall legality fields. |
| AUD-005 | Browser-local storage, corruption, eviction and recovery risks | **Partly confirmed** | Corruption: confirmed. A store failing validation is not recoverable in-app (Phase 1E / ENG-016). Eviction: mitigated by a manual backup and restore (Phase 1A), and the app requests `navigator.storage.persist()`. Storage errors are surfaced without overwrite (`storage failure` tests). |
| AUD-006 | Legendary copy scoring may undervalue valid entry triggers | **Not investigated** | Legendary references exist in `src/upgrades/*` and `src/dna/strategy.ts`. Scoring is out of Phase 1A scope and no scoring change is authorized. |
| AUD-007 | Potential incorrect graveyard anti-synergy penalties | **Not investigated** | Graveyard references exist in `src/upgrades/*` and `src/synergy/capabilities.ts`. Out of Phase 1A scope. |
| AUD-008 | Stale application version in exported backups | **Fixed (pending review)** | Was hardcoded `0.6.14`. Now read from `package.json`. Unit `collectionRestore.test.ts` asserts equality with the package version; browser `restore.spec.ts` asserts the same. The historical `0.6.14` backup from the original build is preserved as evidence and restores strictly. |
| AUD-009 | Disabled experimental features appearing in normal navigation | **Confirmed** | `src/components/BrewLab.tsx:19` renders "Developer release is not enabled in this build." inside the Upgrades area. `DeckLibrary.tsx:318` renders the Experimental Synergy Analyzer panel in Overview for Commander and Legacy decks, gated internally. Placeholder text is visible to the owner. Remediation is UI-only and belongs to a later assignment. |
| AUD-010 | Limited mechanical reasoning recall and pending independent adjudication | **Confirmed** | `src/experimental/universal/activation.ts`: all five `ANALYZER_GATES` are `'pending'` (browser, storage preservation, independently adjudicated correctness, proof quality, actual-deck usefulness). Execution is blocked in production by design. Adjudication is outstanding. |
| AUD-011 | Insufficient historical hidden gem recommendation recall | **Not investigated** | Recall documents exist in `docs/RECOMMENDATION-RECALL-*.md`. Not re-evaluated in Phase 1A. |
| AUD-012 | Brew Score methodology, overlapping evidence and conditional feasibility | **Not investigated** | Brew Score engine `1.0.1` (`src/upgrades/brew.ts`). Weights are not to be changed during stabilization. Out of Phase 1A scope. |
| AUD-013 | Mobile accessibility and physical iPhone validation | **Partly confirmed** | Axe `color-contrast` violations observed in both runs (Phase 0: 13 test failures; Phase 1A: 8), on deck, import and upgrade screens. Physical iPhone validation not performed. WebKit (`webkit-iphone`) not run (`TEST_WEBKIT` opt-in). Emulation is not device evidence. Contrast is the Phase 1B subject. |
| AUD-014 | Overlapping analytical systems and potential maintenance costs | **Observed, not assessed** | Separate analysis paths exist under `src/upgrades/`, `src/synergy/`, `src/dna/`, `src/standard/`, `src/legacy/` and `src/experimental/universal/`. Maintenance cost not assessed. |

## Reconciliation notes

- The Phase 0 finding that AUD-001 was "confirmed" is consistent with the register. Its disposition is updated to *Fixed (pending review)*.
- AUD-008 was found in Phase 0 as a defect; it is fixed on the same branch.
- AUD-013 includes the 13 → 8 contrast variance observed across runs. The variance is unexplained; see `docs/PHASE1B-ACCESSIBILITY-PREP.md`.
