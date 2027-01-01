# Collection Intelligence Graph: checkpoint report

Status: experimental, read-only, on branch `feat/personal-brew-intelligence`. Not connected to Plan Fit, Brew Score, upgrade ranking, confidence, deck changes or collection writes. Not deployed.

## What was built

| Module | Purpose |
| --- | --- |
| `src/intelligence/graph/lattice.ts` | Mechanical lattice: dimensions, hierarchical concepts, atoms (one per rules sentence), and explicit unknowns. |
| `src/intelligence/graph/graph.ts` | Typed directed multigraph over cards, with sparse indices and typed edges. |
| `src/intelligence/graph/webs.ts` | Family-anchored strategic webs, bridge cards and unconnected cards. |
| `src/intelligence/graph/fingerprint.ts` | Mechanical deck fingerprint: families, resource balance, engines, functions, commander dependency. |

Unit tests: `tests/unit/collectionLattice.test.ts` (9) and `tests/unit/graphSynthetic.test.ts` (6). Both use synthetic fixtures or public Oracle text only.

## Evidence grades

Every classification and edge carries one of these grades. They are never merged.

- `structural`: the lattice confirmed it with existing structural facts (`extractCardFacts`).
- `pattern`: matched by a reviewed text rule. Not rules-validated and not engine-verified.
- `weak`: shared concept only. Kept for redundancy. Never forms webs or counts as a bridge.
- `engine-verified`: reserved. No edge in this checkpoint has this grade.
- `unknown`: a rules sentence no rule explains. Reported, never counted as understood.

## Coverage, measured on the owned collection (read-only research snapshot)

- Lattice: 56.6% of non-keyword rules atoms are explained (3,368 of 5,947). Only 104 atoms are structural. 2,579 atoms remain unknown, so coverage is partial and is reported as such.
- Structural facts cover about 52% of unique cards. Text tags cover about 85%, but tags overstate understanding.
- Lattice runtime about 441 ms for 4,053 unique cards; heap about 32 MB.
- Graph over 4,002 legal unique cards: about 650 ms build, about 55 MB heap. 55,293 raw edges, of which 13,901 are strong (weight at least 0.5) after concept-specific event matching.

## Known limits and corrections made during the checkpoint

- Trigger–payoff edges were first too broad (about 50k). Sacrifice and token-creation events are now object-specific (Food, Treasure, Clue, artifact, creature); generic listeners are weighted 0.3.
- Copy edges are weighted by what the copied trigger does (spell copy 1.0, card draw 0.8, damage or life loss 0.6, token creation 0.5, other 0.3).
- Label propagation over the whole graph collapsed the collection into four webs and returned high-degree cards as "bridges". It was replaced by family-anchored webs. Copy-engine webs are star shapes (one copier, many listeners) and are labelled `hub`; they never count toward bridges.
- Resource supply for creatures and artifacts counts permanents, not only tokens. An earlier version falsely reported creature-sacrifice outlets as unsatisfied.

## Not yet done

- Personal brewing profile (observed vs inferred).
- Graph-based upgrade prototype (before/after analysis of additions and removals).
- Held-out card recovery experiment with leakage controls, and comparison with `improveCurrentDeck`.
- Independent Player and Architect assessments of comparable outputs.
- Sparse matrix export and its memory measurements.
- Full regression run (production browser specs, build:brew-lab, protection tests) at the sprint's final checkpoint.

Until these are done, the graph's relationships should be read as mechanical hypotheses with named evidence, not as validated recommendations.
