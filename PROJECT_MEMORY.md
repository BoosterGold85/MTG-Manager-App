# MTG Manager — compact handoff

Updated 2026-11-29 (Phase 1A checkpoint added above). Previous entries follow. Start with AGENTS.md. Latest user instructions are authoritative.

## Checkpoint 2026-11-29 — Phase 1A (backup and restore)

- Branch `claude/phase1a-backup-restore` (local only, not pushed, no PR). Based on audited baseline `2a665f0`.
- Implemented: backup version fix (from package.json, formatVersion 2); full JSON restore via existing validateState and revision-checked save (no schema change); preview; required pre-restore safeguard; explicit confirmation. Evidence: `docs/PHASE1A-BACKUP-RESTORE.md`. Recovery: `docs/RESTORE-RECOVERY.md`.
- Management record (charter, PD-001–006, AUD register status, roadmap, approvals): `docs/MANAGEMENT-RECORD.md`. Read it first.
- Validation: lint pass; typecheck pass; build pass; unit 1015/1016; prototype 186/188 (both failures are protection-hash checks); browser 582/620 passed, 23 failed (10 environmental, 5 Brew Lab target mismatch, 8 contrast), 15 skipped.
- OPEN: protection-hash refresh (five entries) was denied and NOT applied. Corrupted-store restore is unreachable (Phase 1E, escalated). AUD-002–014 register missing from repo. Same-origin old-to-new build check not performed.
- Do not merge or deploy without management approval.

## Checkpoint 2026-11-30 — Management Directive 007

- Branch pushed to origin (no merge). Draft PR requested; see `docs/MANAGEMENT-RECORD.md` §10 for the blocker.
- Protection-hash refresh PROPOSED (5 entries), NOT applied: `docs/PROTECTION-HASH-PROPOSAL-PHASE1A.md`.
- Same-origin update and rollback plus historical 0.6.26 backup restore: 14/14 (`docs/evidence/phase1a/`).
- Acceptance matrix: `docs/ACCEPTANCE-MATRIX-PHASE1A.md`. Audit register: `docs/AUDIT-REGISTER.md`.
- ENG-016 (corrupted-store recovery, P0) design only: `docs/ENG-016-CORRUPTED-STORAGE-RECOVERY.md`.
- Phase 1B (accessibility) prepared, not started: `docs/PHASE1B-ACCESSIBILITY-PREP.md`.

## Current work

Repository: BoosterGold85/MTG-Manager-App.
Worktree: /workspace/mtg-universal-integration.
Branch: integration/experimental-synergy-analyzer.
Base production: v0.6.25, 65be471. The exact dormant module b2bbdeb has now been fast-forward pushed to main (no production behavior/version change in that first push).

User explicitly authorizes v0.6.26 experimental integration, main publication and deployment once checks pass. Do not ask again for routine release authorization. Preserve the user's existing collection/decks on the same origin. Do not stop at architectural planning because whole-deck reasoning remains incomplete: limited targeted testing with honest coverage/abstention is approved.

## Implemented and published to main

- src/experimental/universal/: browser fork of frozen phase4-remediation.1 engine, synchronous SHA-256 identity parity, repaired additional-sacrifice-cost citations and permanent-entry CR citations, explicit depth-limit truncation.
- Separate worker, 8-second termination timeout, cancellation, stale-result guards, bounded inputs (500 cards / 1 MiB) and search (3 selected cards, depth 3, 200 states, 12 branches/proofs, 48 automatic steps).
- Deck Overview → Experimental Synergy Analyzer for Commander/Legacy. Explicit opt-in scan, targeted hypothetical zones/resources, supported/unsupported clauses, scoped proofs/checks, gross events vs terminal holdings. No persistence, APIs or production score integration. Sideboard excluded.
- Existing storage/models/scorers and wrangler deployment configuration are unchanged. Reviewed research implementation/manifest remain frozen and disabled; browser code is a separate fork.
- Version/package/public endpoint now 0.6.26. README/CHANGELOG/ROADMAP updated.

## Validation and publication checkpoint

- Dormant boundary: 1,051 tests, lint/build passed before its separate main push.
- Final integration: **1,149/1,149 unit/prototype tests passed**, 57 files, 17.54s. No storage/scoring/model/config changes across all 40 pinned files. Original research files and hash JSON remain unchanged.
- Full browser run: **575 passed / 5 failed**, 580 total, 24.3m; failures were one stale health-test version assertion per viewport (hardcoded .23). Corrected to package version with explicit Node JSON import attribute.
- Final hardened analyzer + lookup rerun: **35/35 passed**, all five sizes, 1.3m. Includes all corrected cases, real workers, same-origin old/new persisted-data tests, cancellation and timeout. All 580 distinct cases are covered across runs, not one final 580/580 execution.
- Final lint, TypeScript (`tsc -b`), production build and Worker dry-run packaging passed. Production audit zero; seven inherited moderate development lint-toolchain findings, no high/critical and no dependency changes.
- tests/prototype/productionBoundary.ts explicitly normalizes only the exact new DeckLibrary mount/import, package version strings and stale lookup-test version assertion before frozen-byte checks. No old scoring or corpus expectation was refreshed.
- Feature commit **a7bf02cc20050e685a1588281adc6d08c8876749** was fast-forward pushed to main; public GitHub commit and exact-commit version metadata identify .26. Main now contains the feature. Live-origin deployment verification remains blocked below; do not describe it as verified. Do not expand into production synergy scoring.

## Deployment access limitation

Site: https://mtg-manager-app.lhauswirth15.workers.dev.
Runtime policy currently blocks this host (fresh curl CONNECT 403); no Cloudflare credentials configured. Saved environment draft already includes the host, but the current runtime revision has not applied it. User was informed to review/save/publish environment settings. Do not bypass policy. Git-integrated Cloudflare build can deploy after a main push, but live success cannot be asserted without verification.

## Branch/work preservation

- feature/deck-intelligence is already included in v0.6.25 main.
- phase1-relationship-explanations (a7c5973) remains a separate prior review branch; do not silently merge its recommendation/UI changes.
- Other old recall/claude branches remain untouched.
- /workspace/MTG-Manager-App contains unrelated dirty basic-land/deck/storage edits; never reset or overwrite that checkout.
- The /workspace/mtg-accuracy-fix worktree has prior uncommitted semantic fixtures/docs; left intact.
- node_modules was a temporary dependency symlink during validation; it is not tracked and can be recreated or replaced with npm ci when needed.

## Known limits

Subset noncombat engine, not a universal Magic simulator. Broad continuous layers, combat, delayed/stack interactions and many clauses remain unsupported. Independent semantic correctness/precision is incomplete. “Verified within this hypothetical supported subset” is not a whole-deck certificate or real-game availability. No numerical Synergy Surplus / Transformative Fit / Marginal Deck Value is approved for production scoring.

## Checkpoint: full inventory replacement (branch feat/full-inventory-replacement)

- Based on fd6540c. Replacement engine in `src/import/replacement.ts`; UI wiring in `ImportCollection.tsx` pending owner approval for its protection-manifest hash refresh (new hash f38c18cc…, expected 1009b432…). Evidence: `docs/INVENTORY-REPLACEMENT.md`.
- Not merged or deployed. Scoring, recommendation weights and experimental mechanics untouched.

## Checkpoint: Personal Brew Intelligence, Sprint 4 (branch feat/personal-brew-intelligence)

- Baseline efadb7d; work continues to 30d7e43. Experimental only: production scoring, storage, allocations and recommendation hashes unchanged (sha256 checks pass). The one production-adjacent change is a copy fix in `DeckOverview.tsx`, with its protection hash refreshed in a separate commit (90786eb).
- Collection Discovery is a separate, deck-free scope (`src/experimental/collection/`), shown in the experimental Brew Lab section. It is read-only and does not feed scoring, upgrades or allocations.
- Coverage: the 18-concept result was the per-theme cap, not the filters. Uncapped, the filters pass about 23k pairs, mostly generic. Discovery is not yet selective enough; that is the next problem to solve.
- Engine verification so far: Gleaming Barrier with Academy Manufactor, with Deadly Dispute as the outlet (engine-verified with limitations; tests in `tests/unit/collectionEngineVerified.test.ts`). Everything else is text-matched.
- Architect's top ten and three commander/deck concepts, the Mechanist's matching review, the Alchemist's overlooked list and the Player's usability review are recorded in `docs/PERSONAL-BREW-FINDINGS-REGISTER.md`.
- Not done: replacement-effect citations (not reachable from this sandbox, still unverified); Zulaport Cutthroat metadata gap (reported, not changed); Bumbleflower's Sharepot swap held, Bill's deck unchanged; no Cloudflare preview check this sprint; Sprint 5 not started.

## Checkpoint: Collection Intelligence Graph, Sprint 6 (branch feat/personal-brew-intelligence)

- New experimental, read-only modules under `src/intelligence/graph/` (lattice, graph, webs, fingerprint). No existing production file changed.
- Report: `docs/COLLECTION-INTELLIGENCE-GRAPH.md`. Lattice explains 56.6% of non-keyword rules atoms; uncovered text is reported as unknown.
- Tests: `tests/unit/collectionLattice.test.ts`, `tests/unit/graphSynthetic.test.ts`. Unit + prototype suite: 93 files, 1483 tests passing.
- Not done: personal profile, graph upgrade prototype, held-out recovery experiment, Player/Architect assessments, final browser regression. Experimental outputs must not feed scoring or collection writes.

## Checkpoint: authoritative backup, runtime guard, Sprint 6 demonstration

- Authoritative backup (formatVersion 2, app 0.6.26) validated with the native parser and restored through the real dialog on desktop. Ten decks, quantities, allocations and commander identities persisted after reload. Unresolved-line count is zero in this file. The backup was not modified.
- Crash fixed (71fffd7): decks with decklist lines that have no linked printing no longer blank the deck overview. Runtime regression tests/browser/unresolvedRuntime.spec.ts passes on all five viewports. Protection hash for src/decks/decks.ts refreshed once, with reason (1485e33).
- Protection audit (2bb63cb, docs/PROTECTION-MANIFEST-AUDIT.md): the four pre-existing mismatches look stale, not accidental. Three refreshed hashes verified. No further refresh made.
- Sprint 6 demonstration on the authoritative backup: aggregate results only in this repo. Full report is private and stored outside the repo. Headline: coverage 56.7% of atoms explained, leave-one-deck-out preference 6 of 10 (near chance, not a demonstrated preference), prototype upgrade overlap with production 0 to 1 of 10. Nothing from the experimental layer feeds scoring or collection writes.
- Not yet run: lint; four agent reviews (Mechanist, Alchemist, Architect, Player).

## Checkpoint: universal mechanical lattice (public summary)

- Registry built from the Comprehensive Rules, Scryfall and MTGJSON: 531 entries, 472 confirmed by the rules. Committed as data/universal/registry.v1.json with tooling in tools/universal/.
- Existing lattice run over all 39,415 Oracle identities: 60.5% with a dimension, 54.8% of atoms explained, 0 engine-verified. Public report: docs/UNIVERSAL-LATTICE.md.
- Not built: typed relationship matrices across the registry, the per-mechanic functional property schema, and incremental update caching. These are open.
- Personal benchmark results (collection overlay, concept decks, the recommended list) are stored outside the repository and are not committed.

## Checkpoint: commander-independent strategy engine (public summary)

- tools/universal/strategy.py (typed grants, cast triggers, cascade and copy-amplified pathways, coverage heuristics, 99-card drafts) and test_strategy.py (26 synthetic-fixture tests, passing).
- Two review rounds rejected earlier versions. Round 1: amplifier over-matching (activated and opponent copiers), Attractions in drafts (CR 718.2), a cascade draft whose suppliers could not cascade, wrong rule citations, and weak controls. Round 2 (same file): class cards wrongly excluded, source-restricted copiers counted, adventure and prepare layouts mis-costed, cascade rules applied to every grant. Fixed; negative tests added.
- Universe run for Quandrix, the Proof: one rules-cited grant (cascade); 1,425 suppliers (mana value 3+), 11 payoffs, 6 amplifiers. Storm not discovered. Coverage is heuristic, not validated against play.
- Owned-collection runs are private scratch only and are not described here.
- Status: registry and global classification implemented; functional matrices, general conflict detection and the preference overlay not built. Details in docs/UNIVERSAL-STRATEGY.md.
- Intro video baseline preserved: docs/demo/ (narration script and README); the MP4 is kept outside git.

## Checkpoint: functional relationship resolver (public summary, experimental)

- tools/universal/functional.py defines 29 of 531 registry entries (5.46%) plus 9 common operations (later expanded; see the families checkpoint); the other entries are marked unspecified and make no functional claim. Written to data/universal/functional.v1.json.
- tools/universal/resolver.py: event-pattern clause extraction and sparse typed relations (trigger_link, payoff_link, resource_conversion, amplification, prohibition), with conditions and unknown-dependence flags. A relation needs a matching event, not a shared word. 24 synthetic tests pass (test_resolver.py); strategy tests still pass (26).
- tools/universal/benchmark.py runs the same resolver over six commanders (Quandrix, Bill the Pony, Mr. House, Wolverine, Lumra, Kwain) with synthetic negative controls (0 edges, passed). Event-relevant parser coverage is about 54% of cards; unknown-dependent edges are flagged.
- Independent review: two challenger reviews rejected precision (50%, then indicative 58–74%). Fixes applied; resolver is NOT accepted as precision-grade.
- Not done: Architect and Player assessments, comparison to the cascade engine, and the prioritised unsupported-mechanics file. Report: docs/UNIVERSAL-RESOLVER.md. Experimental outputs do not feed scoring, ranking, decks or collection writes.
