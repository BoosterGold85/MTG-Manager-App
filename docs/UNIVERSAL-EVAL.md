# Universal resolver: held-out evaluation (experimental)

Status: experimental. The held-out set is now **consumed** and may not be used for tuning. Future tuning must use
the dev split or a new held-out set.

## Frozen benchmark

- `data/universal/eval/heldout-pairs.v1.jsonl` (474 pairs, sha256 `b82c6370e623428c5334546e87d3318b299ba7e3914a80b2a03fa17f18baf8d4`).
  Drawn by `tools/universal/sample_pairs.py --split heldout` (seed 202) from the resolver's output at commit 9b23ba3.
  It contains 354 proposed edges (30 per relation type per commander, where available) and 120 unproposed negatives
  (pairs that share a word with the commander but that the resolver did not link).
- `data/universal/eval/heldout-labels.v1.jsonl` (474 labels). Labels come from three blinded labelers. Each saw only
  the pair and both oracle texts, not resolver output, and each labeled one batch of 158 pairs. Their written labels
  were saved verbatim from their reports, and the counts match each summary.
- Dev split (seed 101) was used for tuning and is not committed.

Label quality caveat: labelers are model-based. They did not verify oracle text against rules or play, and they
inferred card types where the pair file did not state them. Some reasons are terse. Treat the labels as an
independent reading of the texts, not as rules adjudication.

## Results (held-out, 474 pairs)

| Measure | Value | 95% Wilson CI |
|---|---|---|
| Precision on proposed edges (yes / (yes+no)) | 91.4% (267 / 292) | 87.7–94.1% |
| High-confidence precision (no unknown-dependent endpoint) | **89.6%** (155 / 173) | 84.2–93.3% |
| Abstention (unclear share of proposed edges) | 17.5% (62 / 354) | n/a |
| Missed relation among unproposed pairs | 5.3% (6 / 114 decided) | 2.4–11.0% |
| Recall | **not measured** (needs gold set) | n/a |

Per type (proposed edges):

| Type | yes | no | unclear | precision |
|---|---|---|---|---|
| trigger_link | 90 | 6 | 17 | 93.8% |
| payoff_link | 114 | 13 | 32 | 89.8% |
| resource_conversion | 38 | 0 | 2 | 100% |
| amplification | 16 | 2 | 10 | 88.9% |
| prohibition | 9 | 4 | 1 | 69.2% |

## Target status

- **90% high-confidence precision: not met on point estimate** (89.6%). The interval includes 90%, so this is not
  a demonstrated failure, but it is not a pass. Prohibition (69%) is the weakest type.
- **25% functional registry coverage: met.** 186 of 531 registry entries are defined (35.0%) via 171 family rows. (An earlier count of 195 included nine common operations that are not registry entries; corrected.)
  Depth varies: many rows share family-level primitives.
- **Recall, strategic relevance and independent review of the final implementation: not done.**

## Deck comparison (aggregate only)

Four independent owned-only Quandrix decks were validated: 100 cards, owned copies only, colour identity within G/U,
commander-legal. Deck lists are private and are not committed. For each deck, the resolver covers only part of
the card text: between 29 and 42 of 76–82 non-basic cards per deck contain event text the parser does not read.
Internal resolver relations per deck: 54–129. The agents' claimed interactions (cascade from hand, Food payment,
copy-triggered effects, convoke, basic landcycling) are largely outside what the resolver currently models. These
differences are the backlog for parser and relation work.

## Known limits

- Parser reads about 54% of cards with no unparsed event-relevant text.
- Cast origin, first-spell restrictions, counted costs beyond Food/Treasure/Clue, and copy-source limits are recorded
  as conditions, not checked against game state.
- Nothing is engine-verified. No result feeds scoring, ranking, deck changes or collection writes.

## Precision investigation: fresh held-out (seed 303) versus earlier high-confidence 89.6%

Status: experimental. Preserves and does not overwrite the 57.8% result below.

- Fresh held-out2 (seed 303, 474 pairs; 354 proposed), labeled blind by three agents before the rubric was frozen:
  proposed precision **57.8%** (178 yes, 130 no; 95% Wilson 52.2-63.2%), abstention 13.0%.
- Of the 130 "no" labels on proposed pairs, 51 were trigger links where the labeler answered "no" because the source card
  itself produced no cast event. The frozen rubric (`docs/UNIVERSAL-EVAL-RUBRIC.md`, commit b6b68c9, sha256 3e0ab73a...)
  states that a card's own cast counts as a cast event (CR 601.2, 603.2). Those labels used an unstated convention.
- Blind re-adjudication of those 51 pairs against the rubric, by a separate agent that did not see the earlier labels:
  35 yes, 1 no, 15 unclear. This is a **sensitivity scenario on a consumed set**, not an unbiased evaluation:
  proposed precision becomes **72.7%** (213 yes, 80 no; 95% Wilson 67.3-77.5%).
- Classification of the discrepancy:
  - labeling convention (self-cast): 51 pairs, fixed in the rubric;
  - sampling: the earlier 89.6% high-confidence figure came from the consumed first held-out set (seed 202), whose
    labels were also produced by a different labeling pass; the fresh set draws from the same population, so the
    difference is not explained by the sample alone;
  - resolver defect: counter polarity. A +1/+1 counter placement was linked to a watcher of -1/-1 counters. Fixed
    generally (commit 8ca0b7e) with two regression tests; it is one of the labeled "no" cases.
- Not changed: no label was modified to improve the reported precision. Rubric-conformant labels for the new
  held-out3 set (seed 404) are generated separately, with the recall part drawn uniformly over each commander's pool.

## Held-out3 (seed 404, frozen rubric docs/UNIVERSAL-EVAL-RUBRIC.md, labelled blind after the rubric was frozen)

Files: data/universal/eval/heldout3-pairs.v1.jsonl (473 pairs; 233 proposed, 240 unproposed drawn uniformly from each
commander's whole pool), data/universal/eval/heldout3-labels.v1.jsonl (473 labels, four blind batches).

- **Precision on proposed pairs: 73.2%** (134 yes, 49 no, 50 unclear; 95% Wilson 66.4-79.1%). Abstention 21.5%.
- High-confidence subset (non-unknown-dependent): 75.2% (CI 66.2-82.5%).
- By type (proposed): trigger 72.5% (50/69 decided), payoff 70.8% (46/65), resource conversion 100% (22/22),
  amplification 78.9% (15/19), prohibition 12.5% (1/8; too few decided to estimate).
- **Recall estimate: about 61%** (range 40-78%). Method: miss rate among uniformly drawn unproposed pairs 2.15%
  (5 yes of 233 decided; 95% CI 0.9-4.9%), scaled to 69,642 unproposed pairs across the six commanders (about 1,494
  missed relations, CI 641-3,429), against an estimated 2,301 true positives (precision 73.2% of 3,144 incident edges).
  The estimate is wide because the sample is small and the Quandrix pool dominates. It is not a complete recall measurement.
- Held-out2 (seed 303) and held-out3 (seed 404) are both separate from the consumed seed-202 set.

## Correction and independent review (supersedes the held-out3 figures above)

- **Held-out3 precision (73.2%) and recall estimate (about 61%) are withdrawn as valid results.** The labeler inputs
  omitted card type lines, so cast-type questions were answered without the types. Labels for type-dependent
  pairs (for example payoff pairs with instant or sorcery conditions) are unreliable.
- held-out2 (seed 303) labeler inputs included the resolver's candidate relation type, which weakens blinding.
  The 57.8% original result and the 72.7% sensitivity figure are both affected and remain unverified.
- The held-out4 set (seed 505, 473 pairs) was drawn with type lines and oracle text only, and no candidate field.
  Its results, if reported, are the only figures to cite for precision and recall.
- Independent review (read-only) confirmed these defects:
  - prohibition over-match: a self-restriction ("you can't cast this spell during ...") yields a global
    `cast_spell:any` prohibition (reproduced on a synthetic card);
  - counter polarity: the first matching counter in a sentence decides the polarity, so mixed placements can drop or
    invert an edge (reported by the reviewer, not re-verified here); a signed watcher check is not tested for the
    reverse case;
  - coverage depth: 23 `static_characteristic` family rows carry no events, so coverage counting them as modelled is
    overstated. Without them, functional coverage is 30.7% (arithmetic checked: 186 of 531 counts all family rows).
- Not yet fixed: prohibition over-match and counter-polarity first-match. They are roadmap items, not silently patched.

## Held-out4 (seed 505): valid evaluation with type lines, frozen rubric

Files: data/universal/eval/heldout4-pairs.v1.jsonl (473 pairs: 233 proposed, 240 unproposed drawn uniformly from each
commander's pool) and data/universal/eval/heldout4-labels.v1.jsonl (473 blind labels). Labeler inputs carried both cards'
type lines and oracle text, and no candidate field. Generated after the held-out3 correction (fe33255).

- **Precision on proposed pairs: 92.7%** (191 yes, 15 no, 27 unclear; 95% Wilson 88.3-95.5%). Abstention 11.6%.
- By type (proposed): trigger 97.3% (72/74), payoff 94.9% (75/79), resource conversion 100% (23/23),
  amplification 85.7% (18/21), prohibition 33.3% (3/9; too few to estimate well).
- **Recall estimate: about 50%** (range 35-65%). Miss rate among uniform unproposed pairs 4.2% (9 yes of 215 decided;
  CI 2.2-7.8%), scaled to 69,642 unproposed pairs, against about 2,915 true positives (92.7% of 3,144 incident edges).
  The interval is wide because the miss-rate sample is small.
- Held-out3 (73.2%) was invalid because of missing type lines, so the held-out4 figure is the valid one. The gap
  between them shows how much the missing input depressed labels.
- Prohibition is the weak type. Its precision is low and its resolver defects are recorded above.
