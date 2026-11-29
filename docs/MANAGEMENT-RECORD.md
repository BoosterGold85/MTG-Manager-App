# MTG Manager — Management Record

Durable record of approved requirements, audit status and engineering status. Future sessions must read this before planning work. Latest explicit management instructions override older entries.

Last updated: 2026-11-29 (Phase 1A implementation, branch `claude/phase1a-backup-restore`).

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

**Status: the register is not in the repository or its git history.** Searched the working tree and `git log --all -S "AUD-"`. Only the subject of AUD-001 is known, from management direction: *backup restoration pathway*.

| ID | Subject | Status |
|---|---|---|
| AUD-001 | Complete JSON backup restoration pathway | **Confirmed** by source (Phase 0 §3). Addressed by Phase 1A on branch `claude/phase1a-backup-restore`, pending review. |
| AUD-002 to AUD-014 | Unknown | **Cannot reconcile** until the register text is supplied. |

Provisional audit score 68/100 is recorded from the charter; not independently verified here.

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

- **Assignment:** Management Directive 006, Phase 1A (backup and restore).
- **Branch:** `claude/phase1a-backup-restore` (created from audited baseline `2a665f0fe81d067d4e175ffd5e519d2f86efd25b`). Not pushed. No pull request.
- **Merge and deploy:** not approved.
- **Blocking decisions:** see §6.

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
