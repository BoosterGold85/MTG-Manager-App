# Brew Lab Purebred: component selection matrix, benchmark methodology and architecture (Directive 012)

Branches: stable application `release/rc-010` at `1eeb88a`; experimental intelligence `integration/brew-lab-purebred` at `318cd97` (this document lands on it as docs only). Isolated evaluations used one worktree per donor at that donor's own head. No production scoring, merge or deployment is authorized.

## 1. Component selection matrix

| Donor | Component | Evidence | Decision | Protected or scoring files | Proposed action (for approval) |
|---|---|---|---|---|---|
| Nice Pasteur (in Purebred) | Discovery, picker, landfall, creature-type triggers, Lumra report | Consolidated; census and Brew Lab target tests | **Selected** (done) | Brew Lab and experimental compiler and engine (gated, dormant in production) | None further |
| Sweet Tesla `8269ad5` | Conditional reasoning (`src/synergy/stateConditions.ts`, 125 lines) | Explanation-only fields (`verified`, `needs`) documented as "never scored". 50 files changed against main; unit: 1 timing failure under load | **Deferred, conditional** | `brew.ts` (Brew Score result object), `recommendation.ts`, `dna/strategy.ts`, `upgrades/index.ts`, `workers/recommendationProtocol.ts`, plus the boundary manifest | Extract `stateConditions.ts` only, if it has no import from scoring and its output is not read by ranking. Requires protected-file approval for any touch of `brew.ts` |
| Sweet Tesla | Recommendation discovery and upgrade work | Changes the recommendation and scoring modules and the discovery ranking | **Rejected for consolidation** | Yes, scoring | Keep as research reference. Directive 012 forbids unreviewed scoring changes |
| Sleepy Dijkstra `00a2417` | Creativity scoring and novelty (`src/upgradeSelector/scoring.ts`) | Five-axis creativity score with its own weights (engineFit, obscurity, surprise, loop, impact) and its own ranking | **Rejected** | A competing ranking formula. Directive 012 forbids competing engines and new scoring formulas | Keep as a reference for later research. Any novelty signal needs a separate, reviewed assignment |
| Sleepy Dijkstra | Upgrade Selector UI | Read-only panel. Touches protected `DeckLibrary.tsx` | Not selected | Protected entry | None |
| Relationship Explanations `a7c5973` | Named causal interactions and swap explanations (`src/presentation/swapInteractions.ts`, `SwapInteractions.tsx`) | Presentation only, as its module states. Adds `evidence` to existing recommendation links. 13 files in its one commit | **Selected for review, needs protected approval** | `DeckUpgrades.tsx` (inside the approved Commander scorer and tool source guard), `recommendation.ts` (3 lines, data shape only) | Adopt `swapInteractions.ts` and `SwapInteractions.tsx`. Approve the minimum `DeckUpgrades.tsx` change (a lazy explanation wrapper and one element) and the `evidence` field. The commander protection test stays red until approved |
| Relationship Explanations | Phase 1 reign baseline fixture (`tests/data/phase1-reign-baseline.json`) | Data only | Adopt only with its test | Test fixture | Adopt with the swap tests, after review |

Rule applied throughout: a donor's protected-file change is not an automatic rejection. Each was evaluated in isolation. The decisions above turn on merit (what the change does), scope (presentation or scoring) and whether it adds a competing engine.

## 2. Donor isolated evaluation (own tree, unit suite)

| Donor | Unit result in its own tree | Failure | Interpretation |
|---|---|---|---|
| Sweet Tesla | 1064 passed, 1 failed, 1 expected fail | Timing: a 5,000 ms budget for ranking 4,421 candidates measured 5,343 ms while the browser suite ran concurrently | Load, not a defect. Rerun on an idle machine required before any decision on speed |
| Sleepy Dijkstra | 1027 passed, 1 failed, 1 expected fail | Same timing assertion (5,580 ms) | Same |
| Relationship Explanations | 722 passed, 1 failed | Commander protection test: `DeckUpgrades.tsx` differs from the approved scorer source | Real. The protected-file approval decides it |

## 3. Benchmark methodology

**Pool.** The census pool in `tests/data` (deck, vehicles, hug, pings, reign-of-dragons, brew-cards), deduplicated by oracle identity: 438 cards. Same pool for every branch.

**Categories and pool support** (cards matching the category in the repository pool):

| Category | Cards in pool | Note |
|---|---|---|
| Dragons | 38 | Good |
| Vehicles | 28 | Good |
| Copying | 27 | Good |
| Counters | 65 | Good |
| Discard | 14 | Thin |
| Graveyard recursion | 29 | Good |
| Food | 27 | Good |
| Sacrifice | 21 | Good |
| Landfall | 8 | **Thin** |

**Split.** Development and holdout split by SHA-256 of the card name, `holdout if int(sha256(name), 16) % 10 < 3`. Holdout: 142 cards; development: 296. Frozen manifest: `docs/benchmarks/purebred-holdout-manifest.json` (member-list hash `56a0691c…`). **Contamination:** the holdout cards were visible while the donor components were developed on this pool. The holdout therefore does not yet test generalisation. It is frozen for any future work, and is not a clean evaluation for Purebred.

**Measures**

| Measure | Status | Method | Result |
|---|---|---|---|
| Mechanical interpretation coverage | **Measured** | Census: share of cards with no unsupported Oracle line (`compile`) | Release candidate 9.1% (40 of 438). Purebred 12.6% (55 of 438) |
| Coverage, development split | **Measured** | Same, on the development split | 8.1% → 12.2% |
| Coverage, holdout split | **Measured, contaminated** | Same, on the holdout split | 11.3% → 13.4% (not independent) |
| Unsupported mechanics | **Measured** | Census families | Activated, mana and spell text reduced; triggered (other) up by 3 cards (see §4) |
| Execution performance | **Measured, coarse** | Census runtime per branch | 0.4 s for 438 cards in the test runner. Not a per-interaction budget |
| Valid interaction recall | **Not measured** | Requires adjudicated valid-interaction labels per card | No independent labels exist |
| False-positive rate | **Not measured** | Requires adjudicated negatives | No labels |
| Hidden gem discovery | **Not measured** | Requires adjudicated usefulness labels | No labels |
| Top-ten recommendation usefulness | **Not measured** | Requires adjudicated ranking labels | Recommendation ranking is out of scope and unchanged |
| Counterfactual accuracy | **Not measured** | Requires adjudicated counterfactual outcomes | No labels |

**What it would take to measure the rest.** A labelled dataset: for each category, a list of card pairs or card-plus-deck situations with the expected interaction status (Verified, Conditional, Speculative, Unknown, Invalid, per PD-003), reviewed by someone other than the author of the component. Only then can recall, false positives and hidden-gem discovery be computed. This is the first deliverable of the next assignment, and it must be frozen before any tuning.

## 4. Triggered-rule coverage increase: attributed cards

The triggered (other) family went from 154 cards and 177 lines to 157 cards and 181 lines. Per-card comparison of the two branches shows the cause is reclassification, not added interpretation:

| Card | Change | Cause |
|---|---|---|
| Avenger of Zendikar | Gained an unsupported triggered line | Landfall trigger recognised; the effect is still unsupported |
| Evolution Sage | Gained | Same (proliferate effect unsupported) |
| Retreat to Coralhelm | Gained | Same (modal effect unsupported) |
| Roil Elemental | Gained | Same (gain control effect unsupported) |
| Tatyova, Benthic Druid | Gained | Same (life and draw effect unsupported) |
| Tireless Provisioner | Gained | Same (token choice unsupported) |
| Lathliss, Dragon Queen | Lost a triggered line | Dragon-entry trigger now supported |
| Sram, Senior Edificer | Lost a triggered line | Aura, equipment or vehicle cast trigger now supported |

Net: six cards with a newly recognised landfall trigger that remains unsupported, and two cards that became supported. The increase is a category move: a line that was unparsed is now parsed as a trigger with an unsupported effect. It does not reduce unsupported mechanics. Whether the recognition is useful depends on the effect support that comes next.

## 5. The two 360 px Brew Lab failures

**Status: open. Root cause not established.**

Established:
- The failing click is on the "Counterfactual participant removal" summary, inside an open details block at 360 px width. It is reported as intercepted by a `p` (the Net mana line) in the same details block, and by the fixed bottom navigation.
- Centering the summary before the click did not remove the failure.
- Measured geometry at the click: the summary and the Net mana paragraph are 37 px apart in document coordinates. The enclosing details block is 2,959 px tall. The screenshot at failure shows no visual overlap.

Not established: why the hit test returns the Net mana paragraph at the summary's position after Playwright's scroll.

Next step: instrument the hit test in the same frame as Playwright's click (for example with a `pointerdown` listener and the viewport-relative point Playwright used). This is a diagnostic only. The product behaviour at 360 px is unchanged.

## 6. Architecture recommendation for Purebred

1. **One engine.** The compiler and engine in `src/experimental/universal` remain the single mechanical engine. No second engine. Sleepy Dijkstra's creativity ranking and Sweet Tesla's recommendation discovery are not added.
2. **Explanation layer, separate from scoring.** Relationship Explanations' `swapInteractions` (presentation) and Sweet Tesla's `stateConditions` (explanation-only, if extracted cleanly) feed explanations. They never read or write Brew Score, Plan Fit or ranking.
3. **Benchmark before features.** Labelled interaction datasets per category, with independent reviewers, frozen before any tuning. Development and holdout kept apart. Recall, false-positive, hidden-gem, top-ten and counterfactual measures reported only from labelled data.
4. **Gated activation unchanged.** `analyzerAvailable()` and the five analyzer gates stay as they are. Brew Lab stays dormant in production.
5. **Protected changes listed, not hidden.** Each protected-file touch is a separate, documented change for approval, with its original and proposed hash.

## 7. Release coordination

- Stable application: `release/rc-010` at `1eeb88a`. Production-target browser suite under the final configuration: **675 passed, 0 failed, 15 skipped**.
- Merging to `main` may trigger a Cloudflare Git-integrated build and deployment. Treat as production until Cloudflare settings are confirmed.
- Purebred is isolated from the reliability release. No Purebred code is in the stable branch.

## 8. Not authorized

Production scoring changes, merges, deployments, production Brew Lab activation, storage migration, and any new mechanic or scoring formula.
