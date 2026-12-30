# Personal Brew Intelligence — partial source audit and findings register

Branch: `feat/personal-brew-intelligence`, created from baseline `e5f691e037661c10b25c0db79163cb84a5a442e3` (`feat/full-inventory-replacement`). The protected branch is not modified.

Status: **partial audit. The Bill the Pony backup is now available and the existing engine runs on it (F1 resolved).** No implementation has started; the expected Bill the Pony result still needs to be supplied for comparison.

## Baseline (this branch, before any change)
| Check | Result |
|---|---|
| `npx eslint .` | pass (exit 0) |
| `npx tsc -b` | pass |
| `npx vitest run tests/unit tests/prototype` | 76 files, 1351 tests pass |

Browser baseline (270 passed, 8 skipped) was recorded on the same code at `e5f691e` and is not repeated here.

## Existing systems (mapped, not duplicated)
- **Experimental mechanical engine** — `src/experimental/universal/` (`engine.ts` ~835 lines, `compiler.ts`, `model.ts`, `discovery.ts`, `analyze.ts`). Already models triggers, costs (including additional-sacrifice costs), targets, replacement effects, sequencing and repeats, with proof objects and truncation reporting. Gated to the Brew Lab build. Its README explicitly excludes combat, broad continuous layers, delayed and stack interactions, and token-printing or multi-face cards.
- **Brew scoring** — `src/upgrades/brew.ts` (`BREW_WEIGHTS`, bands). Production score; must not change.
- **Upgrade scoring** — `src/upgrades/upgrade.ts` (components, labels).
- **Recommendation scoring** — `src/synergy/recommendation.ts` (`SCORE_WEIGHTS`, ~1424 lines). Not read in full yet.
- **Card Intelligence** — `src/intelligence/` (`tagger.ts`, `canonicalAnalysis.ts`, `taxonomy.ts`, `rules/`). Shared strategic tags live here. Not read in full yet.
- **Inventory allocation** — `quantityOwned / quantityAssigned / quantityUnassigned` on collection items; decks reference items through assignments (`src/storage/deckRepository.ts`, `collectionRepository.ts` `validateState`).
- **Persistence** — IndexedDB `mtg-manager-collection` (`state`/`collection`), revision-checked atomic save, backups via `collectionBackup`.
- **Tests** — `tests/unit` (68 files at baseline, plus prototype), `tests/browser` (Playwright, 360/390/430/tablet/desktop projects), `tests/golden`, protection manifests (`research/universal/data/protected-sha256.json`, `tests/commander-protected.sha256.json`, `tests/data/analyzer-protected-baseline.json`).

## Findings register (partial)

| ID | Severity | Finding | Evidence | Confidence | Proposed action | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| F1 | Resolved (reproduction pending comparison) | Backup available at a private upload path outside the repo (app v0.6.26, format 2, schema 1, revision 2, 4,586 collection records, 1 commander deck). Existing `computeRecommendations` runs on it: Build 899 candidates in ~2.2 s; Improve 899 candidates in ~0.4 s; confidence Medium. Results are kept in scratch only. | Local run with `vite-node` against `src/workers/recommendationProtocol.ts`; no repo write | High (run) / Unknown (match) | Owner to supply the expected Bill the Pony result to compare. Personal data stays out of git. | Small | Reproduction matches the owner's observed Bill the Pony result within the recorded tolerance |
| F2 | High | Bill the Pony's core ability ("Sacrifice a Food: target creature you control assigns combat damage equal to its toughness") is outside the existing engine's supported subset, which excludes combat. Food token creation also depends on token support that is marked unsupported. | Scryfall Oracle record (ltr #3, `{3}{W}`, 1/4, Commander legal, colour identity W); `src/experimental/universal/README.md` | High | Decide the first subset: (a) ETB + Food token + sacrifice cost, no combat; or (b) add a narrow combat-damage assignment model for this one ability. (b) is a new mechanic class and needs a specification first. | Large for (b) | A positive and a negative fixture for each modelled rule, and explicit "unsupported" output for everything else |
| F3 | Info | The mechanical layer already exists. New work should extend `src/experimental/universal/` rather than create a parallel system. | Grep counts for trigger, cost, target, replacement, sequence, repeat | High | Use the existing compiler and proof model. Do not duplicate it. | — | No second engine |
| F4 | Info | Baseline is green: lint, tsc, 1351 unit and prototype tests. | Table above | High | Keep as the regression floor | — | Remains green after every change |
| F5 | Gap | Audit incomplete: `src/synergy/recommendation.ts`, `src/intelligence/*` and `src/storage/deckRepository.ts` have not been read in full. | This document | — | Complete the read before any change to scoring or allocation | Medium | Each scoring input and allocation path is documented |

## Decisions needed from the owner
1. Supply the expected Bill the Pony upgrade result (which card, label, or score you saw) so the reproduction can be compared.
2. Choose the first Bill the Pony subset: (a) ETB, Food token and sacrifice cost only, or (b) include the combat-damage assignment. Option (a) is the smaller, reversible first step.

## Constraints carried forward
Owned-only recommendations; preserve allocations; Commander legality and colour identity; legal deck sizes; no silent upgrades; no invented interactions; finite sequences are not presented as infinite combos; backward compatibility; personal inventory stays private.
