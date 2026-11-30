# MTG Manager — Management Record

Durable record of approved requirements, audit status and engineering status. Future sessions must read this before planning work. Latest explicit management instructions override older entries.

Last updated: 2026-11-30 (Management Directive 008: Phase 1A corrections, protection-hash proposal, ENG-016 revision, Phase 1B root cause).

## 1. Approved product charter (summary of the engineering assignment)

- Mission: a private, iPhone-first Magic: The Gathering collection and deckbuilding intelligence tool that finds mechanically meaningful, overlooked interactions using cards the owner already has. Not a ManaBox/Moxfield/Archidekt/EDHREC clone.
- Priorities: data protection, functional reliability, mechanical accuracy, deck-specific intelligence, explainable recommendations, premium mobile usability, long-term maintainability.
- Non-negotiables: no data deletion/overwrite/reset/migration without explicit approval; no production deploy without authorization; no rewrite of working systems without justification; no change to production Brew Score weights or recommendation rankings during stabilization; no change to protected fixtures merely to pass tests; no commander- or card-name-specific scoring exceptions; heuristic scores are not measured power; unsupported mechanical interpretations are not verified interactions; no hiding regressions by excluding tests; no unrelated features in an assigned phase.
- Workflow per assignment: define problem → reproducible test → root cause → smallest sufficient fix → isolated branch → targeted then broad tests → document limitations → submit evidence for review.
- Reporting: scope, start/end commits, verified problems, root causes, files, tests with exact counts, before/after evidence, storage preservation evidence, limitations, risks, decisions needing approval.

## 2. Product decisions PD-001 to PD-006 (Amendment 001, effective 2026-11-27)

- **PD-001 Balanced deckbuilding intelligence.** Interesting is not automatically effective, and effective is not automatically interesting. Keep five dimensions separate: brew potential, strategic fit, upgrade value, mechanical confidence, deck health. No preferential treatment for staples or obscure cards by popularity alone.
- **PD-002 Exclusive physical ownership.** A physical copy is assigned to one deck at a time. Distinguish total owned, assigned, available, required-but-missing, and allocated-to-another-deck. Cards assigned elsewhere may be flagged as upgrade candidates but never transferred automatically. Basic-land exemptions unchanged pending review. No virtual ownership or duplicate inventory.
- **PD-003 Mechanical confidence.** Present verified and speculative interactions separately. Tiers: Verified, Conditional, Speculative, Unknown, Invalid. Shared tags or keywords are not evidence. Experimental findings keep provisional status until independently validated.
- **PD-004 Local data and recovery.** Manual backup and restore are sufficient. Local-first. Prioritize complete backup exports, lossless restoration, backup schema compatibility, explicit restore previews, corruption protection, safe updates, clear recovery instructions. Cloud sync, accounts and remote databases are not authorized.
- **PD-005 User-controlled deck modification.** All upgrades need manual review and explicit confirmation. Show incoming, outgoing, justification, benefit, disadvantages, ownership, legality, deck-health change, analysis confidence. No automatic changes to saved decks. Confirmed replacements are atomic. Reversible upgrade history to be considered, subject to approval.
- **PD-006 Configurable deck intent.** Each Commander deck has its own strategic intent (competitiveness, primary and secondary strategies, preferred win conditions, commander dependency, combo tolerance, creative vs conventional). Extend the existing `intelligenceIntent` model; do not create a competing configuration system. Intent changes influence recommendations without changing the card list.

Implementation authorization: product requirements only. Each change still needs its own assignment.

## 3. Independent audit register (AUD-001 to AUD-014)

Supplied by management in Directive 007 and recorded in full, with reconciliation evidence and dispositions, in **`docs/AUDIT-REGISTER.md`**. Summary: AUD-001 and AUD-008 fixed on the Phase 1A branch (pending review); AUD-004, AUD-009 and AUD-010 confirmed; AUD-002 and AUD-005 mitigated or partly confirmed; AUD-003 and AUD-013 partly confirmed; AUD-006, AUD-007, AUD-011 and AUD-012 not investigated; AUD-014 observed. The provisional audit score (68/100) is from the charter and is not independently verified.

## 4. Master development roadmap

| Phase | Scope | Status |
|---|---|---|
| 0 | Baseline verification, storage inventory, audit reconciliation, engine version verification | **Complete** (report delivered in chat, Phase 0 consolidated report). Open items: audit register, browser-suite reconciliation, E1 to E5 environmental blockers. |
| 1A | Backup and restore: version fix, full JSON restore, preview, pre-restore safeguard, confirmation, data-preservation tests, recovery documentation | **Implemented on branch**, pending management review. Protection-hash approval outstanding (see §6). |
| 1B (proposed) | PD-003 speculative tier in the confidence vocabulary (UI and labels, no scoring change) | Not started. Needs assignment. |
| 1C (proposed) | Contrast defects: 13 axe color-contrast failures on deck, import and upgrade screens | Not started. Needs decision: adjust color tokens or change affected text. |
| 1D (proposed) | PD-006 deck-intent extension (secondary strategies, win conditions, commander dependency, combo tolerance, creative vs conventional) | Not started. Needs the owner's field list. |
| 1E (proposed) | Corrupted-store recovery: restore reachable when stored data fails validation | Not started. Escalated: requires a design decision on overwriting invalid stored data and a raw-bytes safeguard. |
| Later | PD-005 reversible upgrade history; PD-002 five-state ownership display; Brew Lab test-target harness | Not started. |

Not authorized: production deployment, storage migration, scoring or weight changes, experimental activation, cloud sync.

## 5. Current assignment and status

- **Assignment:** Management Directive 007 (Phase 1A review and release preparation), following Directive 006.
- **Branch:** `claude/phase1a-backup-restore`, pushed to origin. Tip `af055f0` plus the lint-only evidence-script fix.
- **Pull request:** draft against `main` requested (§10 below). Not merged.
- **Merge and deploy:** not approved.

## 6. Decisions and approvals outstanding

1. **Protection hashes.** Phase 1A changes `src/storage/collectionManagement.ts` and `src/components/ManageCollection.tsx`, and corrects two frozen decks test expectations (`tests/unit/decks.test.ts`, `tests/browser/decks.spec.ts`). Protection baselines are in `tests/data/analyzer-protected-baseline.json` and `research/universal/data/protected-sha256.json`. Those guards now fail on five entries. The hash refresh was denied by the permission system and was **not** applied. The charter forbids silent refresh. Approve an explicit refresh, with the old and new values recorded, or keep the guards failing until the change is accepted.
2. **Corrupted-store recovery (1E).** When stored data fails validation, the app shows "The binder couldn't open" and disables Manage Collection. Restore is therefore unreachable in that state. Fixing this changes how invalid stored data may be overwritten and needs a design decision.
3. **Audit register.** Provide AUD-001 to AUD-014 text.
4. **Test-count discrepancy.** Memory previously reported 1,149 unit/prototype and 580 browser tests. Current counts are in the Phase 1A report.

## 7. Completed engineering handoffs

- **Phase 0 consolidated report** (chat, 2026-11-27 to 2026-11-29). Baseline: lint pass; build pass; unit 1001/1001; prototype 188/188; Worker dry-run pass; browser 562 passed / 28 failed / 15 skipped (605). Failures classified: 10 environmental (`PRE_ANALYZER_DIST`), 5 test-target mismatch (Brew Lab), 13 real color-contrast defects. Not yet copied into `docs/`; the next documentation assignment should record it here.
- **Phase 1A** — see `docs/PHASE1A-BACKUP-RESTORE.md`.

## 8. Reconciliation notes

- Memory file (`PROJECT_MEMORY.md`) describes a previous worktree and branch that do not exist in this environment. Its test counts are historical and not reproduced.
- Its statement that routine release approval was already given is superseded by the charter: no deployment without explicit authorization.
- Earlier analysis noted that the experimental analyzer is gated off in production (`analyzerAvailable()` is false, all gates `pending`). That is consistent with the charter.

## 9. Management Directive 007 (2026-11-30) — persisted

- **Scope:** Phase 1A review and release preparation. Branch `claude/phase1a-backup-restore` may be pushed and a **draft** PR opened against `main`. **No merge.** Preserve commits `1afc7fc` and `9f0dd7f`.
- **Protection hashes:** conditional approval for narrowly scoped refresh of explicitly authorized Phase 1A changes, after a full diff, per-entry original and proposed hashes, and an explanation. Submitted for review in `docs/PROTECTION-HASH-PROPOSAL-PHASE1A.md`. **Not applied.** Apply only in a separate commit after approval.
- **Restoration acceptance:** `docs/ACCEPTANCE-MATRIX-PHASE1A.md` (16 criteria; none failed; caveats recorded).
- **ENG-016 Corrupted Storage Recovery:** P0, separate from Phase 1A. Design proposal `docs/ENG-016-CORRUPTED-STORAGE-RECOVERY.md`. **No implementation** until the design is approved. Do not weaken normal state validation.
- **Phase 1B (Accessibility Corrections):** preparation only, not started. `docs/PHASE1B-ACCESSIBILITY-PREP.md`. Contrast union (Phase 0 ∪ Phase 1A) is the Phase 0 set of 13 test-and-viewport failures; the Phase 1A set (8) is a strict subset. Preserve visual identity. Mechanism behind the darker observed foregrounds is not yet identified.
- **Audit register:** `docs/AUDIT-REGISTER.md` reconciles AUD-001 to AUD-014 with dispositions and evidence (not all items investigated).
- **Standing records to keep:** charter, PD-001 to PD-006 (below, §2), and this file.

### Remaining blockers (Directive 007)

1. Push and draft PR: see §10.
2. Protection-hash approval (see above).
3. ENG-016 design approval.
4. WebKit and physical iPhone validation.
5. Same-origin check uses a small synthetic collection (2 records, 1 deck); a larger collection has not been tested.

## 10. Pull request status

Branch `claude/phase1a-backup-restore` is pushed to origin. Opening a draft PR requires working GitHub API access. In this session `gh` reports an invalid token, and the built-in GitHub MCP tools have been retired. See the Phase 1A status update in chat for the exact blocker. The PR body must include the implementation summary, test results, acceptance criteria, known limitations and the protection-hash status, and the `1afc7fc` and `9f0dd7f` commits must be preserved.

## 11. Management Directive 008 (persisted)

Final Phase 1A corrections and Phase 1B authorization. Scope and constraints:

- **Reviewed PR #6, revision 500a392.** Overall Phase 1A architecture accepted; merge approval withheld pending corrections A–E.
- **A. Strict backup format validation** (missing, 1 and 2 only), shape validation beyond `validateState` without changing allocation semantics, regression tests. Done.
- **B. Post-restore application state.** Dialog locked after a committed restore until reload. Done.
- **C. Operation lifecycle.** `closeDisabled` during and after replacement, acknowledgment reset, single-flight guard, uncertain outcome read-back. Done.
- **D. Size policy** (25 MiB UTF-8, one limit for export and restore, compact export, measurements to 25,000 records). Done. Largest supported tested backup 24,500 records. Raising the limit is a management decision after an iPhone memory measurement.
- **E. Preview completeness and a materially different populated replacement test.** Done.
- **Protection hashes.** Final proposal in `docs/PROTECTION-HASH-PROPOSAL-PHASE1A-FINAL.md`. Entries 1, 2, 4 and 5 proposed for acceptance (refresh patch prepared, not applied). Entry 3 pending. No newly affected protected files.
- **ENG-016 (P0).** Revised design: canonical-value preservation (not raw bytes), fingerprint comparison in one transaction, classification of temporary, future-version and corruption failures, typed confirmation and two acknowledgments, no automatic recovery, refusal when preservation cannot be established. No implementation until Phase 1A acceptance, on a separate branch or PR.
- **Phase 1B.** Read-only root cause established: contrast violations are a card-detail dialog-entry animation artefact (`docs/PHASE1B-ROOT-CAUSE.md`). The muted token passes at the settled state and is not changed. Remediation options await a decision (application-side transform-only animation recommended). The implementation is separate from PR #6.
- **Audit register.** Accepted. AUD-006, AUD-007, AUD-011 and AUD-012 remain **deferred investigations, not resolved findings**. No scoring or ranking changes authorized.
- **Not authorized:** merge, production deployment, scoring or ranking changes, storage migration, experimental analyzer activation.

## 12. Management Directive 009 (persisted)

Recovery acceptance and parallel development. Current Phase 1A state:

- **Protection hashes applied, each in its own commit:** entries 1, 2, 4 and 5 (`e601a23`, from `PHASE1A-HASH-REFRESH-candidate.patch`); entry 3 after the lifecycle correction (`ea63cad`). All protection checks pass (unit and prototype 1252 of 1252). Original baseline archived in `docs/protection-baseline/2a665f0/`.
- **Lifecycle correction (`23d0bf2`):** an unknown restore outcome locks the binder until reload; a missing record after a populated preview is unknown, never unchanged; no "intact" wording unless established.
- **Size policy:** 25 MiB UTF-8 retained for this release candidate. Limitation communicated in the UI. Replacement refused when a safeguard cannot be exported. Owner-operated check: `docs/OWNER-COLLECTION-SIZE-CHECK.md` (owner action, not yet performed). **ENG-017** deferred and becomes a release blocker above 22 MiB (`docs/ENG-017-LARGE-COLLECTION-BACKUP.md`).
- **Phase 1A status:** ready for final review, subject to the owner size check and the iPhone checklist (`docs/IPHONE-SMOKE-CHECKLIST.md`, large-backup items). WebKit and physical iPhone not run.
- **Phase 1B** (accessibility implementation): authorized on a separate branch and PR. Scope and status in §13 below.
- **ENG-016** (corrupted-storage recovery): implementation authorized on a separate branch after Phase 1A's base is stable. Status in §13 below.
- **Integration order:** 1A, then 1B, then ENG-016, then Phase 1C (import reliability), then Phase 1D (release validation). Each assignment needs independent acceptance.
- **Not authorized:** merge into main, production deployment, scoring or ranking changes, storage schema migration, experimental analyzer activation, feature work in PR #6.

## 13. Directive 009 status: workstreams, PRs and blockers

| Workstream | Branch | PR | Base | Status |
|---|---|---|---|---|
| Phase 1A: backup and restore | `claude/phase1a-backup-restore` | #6 (draft) | `main` | Ready for final review. Blocked on: owner size check, physical iPhone checklist (large-backup memory included). Not merged. |
| Phase 1B: accessibility (dialog entrance, transform only) | `claude/phase1b-dialog-animation` | #7 (draft) | Phase 1A branch | Implemented and verified: three repetitions of the affected files (50 of 50 each); zero contrast failures in the known set; full suite shows only the known environmental and Brew Lab failures. Protected-file change documented (`app.css`). Blocked on: physical iPhone review of the entrance change. |
| ENG-016: corrupted-storage recovery | `claude/eng016-corrupted-storage-recovery` | #8 (draft) | Phase 1B branch | Implemented and verified: unit 40 of 40 and browser 30 of 30 (five viewports); full suite shows only the known set; unit and prototype 1292 of 1292 with protection checks. Protected-file change documented (`App.tsx`). Blocked on: WebKit run (`TEST_WEBKIT=1`) for the atomic comparison, physical iPhone Safari. |
| ENG-017: large collection backup scalability | (deferred) | — | — | Deferred. Becomes a release blocker above 22 MiB owner backup. Not implemented. |
| Phase 1C: import reliability | (not started) | — | — | Queued after ENG-016 per integration order. |
| Phase 1D: release validation | (not started) | — | — | Queued last. |

Protection checks: all entries match on each branch. Protected-file refreshes made in this directive, each a separate, documented commit: Phase 1A four-entry refresh `e601a23`; Phase 1A entry 3 `ea63cad`; Phase 1B `src/styles/app.css` entry with its change in `7f493aa` (Phase 1B branch); ENG-016 `src/app/App.tsx` entry `1275770` (ENG-016 branch). The original baseline is archived in `docs/protection-baseline/2a665f0/`.

Remaining blockers and decisions:
1. Owner-operated collection size check (`docs/OWNER-COLLECTION-SIZE-CHECK.md`) for Phase 1A release.
2. Physical iPhone Safari for Phase 1A (checklist) and Phase 1B (dialog entrance) and ENG-016 (recovery, large-backup memory).
3. WebKit run for ENG-016's atomic comparison (`TEST_WEBKIT=1`).
4. Decision: keep the 25 MiB limit for this release candidate (accepted); any increase needs an iPhone memory measurement (ENG-017).
5. Integration: merge order is Phase 1A, then Phase 1B, then ENG-016, each after its own acceptance. No merges have been made.

No merge into main, production deployment, scoring modification, storage schema migration or experimental analyzer activation has been performed.

## 14. Management Directive 010 — Final Reliability Integration (persisted)

1. Import fix (`05956f1` lineage): approved. Rebuilt as a clean branch `claude/import-lookup-fix` on `origin/main`, with only the three affected protection entries refreshed (`src/import/scryfall.ts`, `worker/scryfall.ts`, `tests/unit/lookupTransport.test.ts`). Workers-runtime regression guard `tests/unit/workersRuntime.test.ts` added, with a verified negative control. Draft PR #9.
2. Phase 1A and Phase 1B engineering results accepted for the record. 25 MiB limit and transform-only dialog animation retained.
3. ENG-016 conservative scope approved. Before final acceptance: corruption is rechecked synchronously inside the replacement transaction; uncertain outcomes are verified against the exact intended state; the replacement preview and confirmation safeguards are present. Commit `f071d7f`.
4. WebKit: not executable in this environment (Playwright WebKit download blocked by network policy). Owner-operated physical checklist consolidated in `docs/RELEASE-IPHONE-CHECKLIST.md`.
5. Integrated release candidate `release/rc-010`: all four improvements. Historical-build blocker resolved (v0.6.25 baseline built from commit `65be471`). Brew Lab test-target blocker resolved (explicit Brew Lab target, run with the baseline). Two Brew Lab tests at 360 px remain an open layout defect.
6. Phase 2 (Commander legality and validation): preparation only, `docs/PHASE2-COMMANDER-LEGALITY-PREP.md`.

Merge and deployment: the repository notes record that a Git-integrated Cloudflare build may deploy on a push to `main`. Cloudflare project settings cannot be verified from this environment. Treat any merge to `main` as a production deployment until the owner confirms otherwise. Production deployment requires owner approval.

## 15. Management Directive 011 — Brew Lab Purebred (persisted)

- Integration branch `integration/brew-lab-purebred`, created from `release/rc-010` after the release-candidate validation.
- Primary mechanical donor `claude/nice-pasteur-wkpo63` (`d3d4015`). Secondary recommendation research donor `claude/sweet-tesla-vvlj2b` (`8269ad5`), reviewed and not consolidated (scoring and protected-manifest changes). Additional donors `phase1-relationship-explanations` and `claude/sleepy-dijkstra-3lphap` reviewed and not consolidated.
- Predecessors (Commander Brewing Lab, Vibrant Davinci) are inherited through Nice Pasteur and not duplicated.
- Excluded: branch-only build override (`bb16b56`), its handoff (`1b88265`), donor memory and handoff documents, and relay fixes superseded by this repository's import fix.
- Comparative census on identical inputs: 438 cards; blocked cards 398 → 383; mechanical coverage 9.1% → 12.6%. Triggered coverage did not improve overall (+3 cards), flagged for explicit check.
- Not measured, for lack of adjudicated labels: valid interaction recall, false-positive rate, hidden gem discovery, top-ten usefulness, counterfactual accuracy. See `docs/BREW-LAB-PUREBRED-BASELINE.md` §4.
- No production activation, no deployment, no scoring or ranking change.
