# Brew Lab Purebred: consolidated baseline (Directive 011)

Branch `integration/brew-lab-purebred`, based on the release candidate `release/rc-010` (integrated reliability work: Phase 1A, Phase 1B, ENG-016, import lookup fix, Brew Lab target fix). Draft PR only. No production activation, no deployment, no scoring or ranking change.

## 1. Inventory of Brew Lab-related branches (origin, `git diff origin/main...branch`)

| Branch | Commits ahead of `main` | Brew Lab content | Disposition |
|---|---|---|---|
| `claude/commander-brewing-lab-1d7x8y` | 1 (`7b071f8`) | Read-only automatic discovery pass | Predecessor. Inherited by Nice Pasteur. |
| `claude/vibrant-davinci-vjqzaw` | 8 | Discovery, picker, removal preview, coverage step 1, relay diagnostics, branch-only build override | Predecessor. Inherited by Nice Pasteur. Its build override and relay commits are excluded (below). |
| `claude/nice-pasteur-wkpo63` (**primary mechanical donor**, `d3d4015`) | 11 | Everything above, plus landfall triggers, creature-type entry triggers, Lumra readability report, handoffs | **Primary donor.** Superset of both predecessors. Selected commits listed in §2. |
| `claude/sweet-tesla-vvlj2b` (**secondary recommendation research donor**, `8269ad5`) | 19 | Upgrade Selector, Deck DNA changes, recommendation research, boundary hash refreshes | **Not consolidated.** Changes recommendation and scoring modules (`src/synergy/recommendation.ts`, `src/synergy/stateConditions.ts`) and historical protection-manifest replacements. Excluded by the directive's constraints. Recorded as a research reference only. |
| `phase1-relationship-explanations` | 1 (`a7c5973`) | Verified-swap explanation on a review branch; changes `DeckUpgrades.tsx` and `recommendation.ts` | **Not consolidated.** Recommendation changes are outside Brew Lab and need separate review. |
| `claude/sleepy-dijkstra-3lphap` | 1 (`00a2417`) | Upgrade Selector for Commander decks | **Not consolidated.** Not a Brew Lab component. |
| `claude/adoring-rubin-mcl0j1`, `claude/fix-scryfall-redirect`, `experimental/synergy-browser`, `research-recall-0.6.15`, `feature/deck-intelligence`, `integration/universal-synergy-dormant` | 0–3 | Older relay, recall and synergy work | Reviewed for Brew Lab content: none. Not consolidated. |

## 2. Provenance of the consolidated components

| Commit (Purebred) | Origin commit | Component | Disposition |
|---|---|---|---|
| `e657e27` | `7b071f8` (Commander Brewing Lab) | Read-only automatic discovery pass | Consolidated |
| `9a6557a` | `4b1c1e7` (Vibrant Davinci) | Discovery validation report and checkpoint | Consolidated (report only; checkpoint text in the report is historical) |
| `59be85b` | `415434c` (Vibrant Davinci) | Identity-filtered picker, visible removal preview, coverage step 1 | Consolidated |
| `b1e3443` | `58a94ee` (Nice Pasteur) | Chain creature-type entry triggers | Consolidated. Depends on `95a668d`. |
| `95a668d` | `836cd97` (Nice Pasteur) | Creature-type entry trigger in the compiler, subtype matching in the engine, model version `phase4-browser.4`, one gap test | Consolidated, **code and tests only**. Its handoff document and memory edits are excluded. Its commit message still mentions a handoff; that text is historical. |
| `1bcf001` | `1ee17fb` (Nice Pasteur) | Lumra readability and discovery report | Consolidated (documentation) |
| `4a00d00` | `d3d4015` (Nice Pasteur, primary donor) | Landfall triggers and one land drop | Consolidated |
| `151393b` | — | Restores the release candidate's `PROJECT_MEMORY.md` and removes `docs/HANDOFF.md` | Integration hygiene |

**Excluded, with reason**

- `bb16b56` (Vibrant Davinci / Nice Pasteur): "Branch-only: build Brew Lab mode for this preview". A branch-only production deployment override. Not inherited.
- `1b88265` (Nice Pasteur): handoff about a protection-hash failure caused by that override. Not inherited.
- `cf646e7`, `b9979f9` (Vibrant Davinci / Nice Pasteur): Scryfall relay redirect and error-detail fixes. Superseded by this repository's `05956f1` and `4262202`, which fix the same defect differently and are verified under the Workers runtime. Not inherited, to avoid duplicating the fix.
- `836cd97` handoff and memory edits, and the donor `PROJECT_MEMORY.md` and `docs/HANDOFF.md` changes: not inherited (see `151393b`).

**Conflicts resolved during consolidation**

- `src/components/BrewLab.tsx` (import block): kept the release candidate's Brew Lab stylesheet import and the donor's discovery imports.
- `src/experimental/universal/model.ts` (`Selector`): the donor's superset was kept: `'Land'` and the optional `subtype` field. Nothing was removed.
- `PROJECT_MEMORY.md`, `docs/HANDOFF.md`: release candidate memory retained; handoff not inherited.

**Protected files:** none of the consolidated commits change a protected manifest entry (verified: `git diff --name-only release/rc-010 HEAD` intersected with the protection manifests is empty). No scoring, storage, ownership or import module changed (verified by path).

## 3. Component-level comparison (identical inputs)

Identical card pool: the census reads the same `tests/data` files (`brew-cards`, `deck-intelligence-oracle`, `hurska`, `kwain`, `miles-tails-vehicles`, `reign-of-dragons`, `uugguu`, `valgavoth-pings`), deduplicated by oracle identity: **438 cards**. Identical script (`scripts/coverageCensus.test.ts`), identical budget (a single compile per card). The vitest duration was 0.4 s per branch on the development container. The only difference between runs is the branch.

| Measure | Release candidate (without Brew Lab components) | Purebred | Change |
|---|---|---|---|
| Cards with no unsupported Oracle line (mechanical interpretation coverage) | 40 (9.1%) | 55 (12.6%) | +15 cards |
| Cards with at least one unsupported line | 398 | 383 | −15 |
| Unsupported lines, rule family "activated (other)" | 49 lines / 44 cards | 43 / 38 | reduced |
| Unsupported lines, "mana ability (other form)" | 13 / 13 | 11 / 11 | reduced |
| Unsupported lines, "spell text (other)" | 331 / 234 | 323 / 228 | reduced |
| Unsupported lines, "triggered (other)" | 177 / 154 | 181 / 157 | **+4 lines, +3 cards (regression to watch)** |
| All other families | unchanged | unchanged | — |

Interpretation: the consolidated components raise coverage for activated, mana and general spell text. Coverage of triggered abilities did not improve as a whole, and three more cards now carry an unsupported triggered line. Hypothesis, not verified: the creature-type trigger may now match some triggered lines that are then reported as "triggered (other)". This needs an explicit per-card check before any claim about triggers.

## 4. Metrics the directive requires

| Metric | Status | Reason |
|---|---|---|
| Mechanical interpretation coverage | **Measured** (§3) | Census, identical pool. |
| Unsupported mechanics | **Measured** (§3) | Census families. |
| Execution time | **Measured, coarse** | 0.4 s for the full 438-card census per branch on the development container. Not a per-interaction budget. |
| Valid interaction recall | **Not measured** | Needs adjudicated valid-interaction labels for these decks. None exist in the repository for these archetypes. |
| False-positive rate | **Not measured** | Same: needs adjudicated negatives. |
| Hidden gem discovery | **Not measured** | Needs adjudicated usefulness judgments. |
| Top-ten recommendation usefulness | **Not measured** | Needs adjudicated ranking judgments. Recommendation ranking is out of scope and unchanged. |
| Counterfactual accuracy | **Not measured** | Needs adjudicated counterfactual outcomes. Existing counterfactual proofs are covered by unit tests, not by an accuracy benchmark. |

Development fixtures and frozen blind holdouts are kept separate. The census never reads frozen blind holdouts (stated in the script). No holdout was used for development or tuning in this assignment.

Archetype coverage in the pool: Dragons (`reign-of-dragons`), Vehicles (`miles-tails-vehicles`), counters (`hurska`, `uugguu`), group hug / resources (`kwain`), pings and tokens (`valgavoth-pings`), landfall (Lumra-based discovery deck in the Lumra report). Discard and recursion were not verified in this pool, and no archetype fixture was built for them. Recorded as a limitation.

## 5. Regression evidence

| Check | Result |
|---|---|
| Lint | Pass |
| Typecheck | Pass |
| Unit and prototype (includes protection guards and Brew Lab unit suites) | 1330 of 1330 |
| Brew Lab browser (`brewLab.spec.ts` and `brewLabDiscovery.spec.ts`, Brew Lab target, v0.6.25 baseline) | 23 passed, 2 failed |
| Full production-target browser suite | See the pull request description for the final count |

The two Brew Lab browser failures are the known 360 px layout defect (the counterfactual summary is reported as intercepted late in the flow), unchanged from the release candidate. Their root cause is not established. They are carried as an accepted limitation, not excluded from the run.

## 6. Accepted limitations

1. The 360 px Brew Lab defect above.
2. Coverage gain is small (+15 of 438 cards) and concentrated in activated and mana text. Triggered coverage did not improve overall.
3. No adjudicated accuracy, recall, false-positive, hidden-gem or top-ten measurement exists. These are not reported as results.
4. Discard and recursion archetypes have no fixture in this pool.
5. Sweet Tesla's recommendation research and the Upgrade Selector are not consolidated. They need separate review of their scoring and protected-manifest changes.
6. Brew Lab remains dormant in production (`analyzerAvailable()` is false). Nothing here activates it.

## 7. Not authorized

Production activation, deployment, scoring or weight changes, new mechanics or formulas, storage migration, inheritance of branch-specific deployment overrides, protection-manifest replacements.
