# Universal functional relationship resolver (experimental)

Status: **experimental checkpoint.** Nothing here is engine-verified, none of it is validated against play, and it
feeds no scoring, ranking, deck, or collection behaviour. Existing scoring and storage files are unchanged.

## What was built

| File | Role |
|---|---|
| `tools/universal/functional.py` | Priority 1. Functional definitions layered over `data/universal/registry.v1.json`. Writes `data/universal/functional.v1.json`. |
| `tools/universal/resolver.py` | Priority 2. Clause extraction by general event patterns, then sparse typed joins on event keys. |
| `tools/universal/benchmark.py` | Priority 3. One resolver run over six commanders, with synthetic negative controls. No commander-specific branches. |
| `tools/universal/test_resolver.py` | 24 synthetic-fixture tests covering extraction, every relation type, negative cases, and regressions for each defect found in review. |

Relation types (sparse, typed, directional, `src -> dst`):

- `trigger_link`: src produces an event that dst's trigger consumes. Event match only, no value claim.
- `payoff_link`: as `trigger_link`, and dst's triggered effect produces something of its own.
- `resource_conversion`: src produces a resource (Food, Treasure, Clue) that dst pays for.
- `amplification`: src doubles damage or copies a triggered ability for an event dst consumes.
- `prohibition`: src forbids casting, and dst consumes a cast event.

Group summaries (not edges): `resource_competition` (several payers for one resource) and `redundancy` (several
producers of one key).

Every edge carries `conditions` (for example "first-spell restriction not modelled", "cast origin must be hand"),
`evidence: text-parsed`, and `unknown_dependent`. The last flag is true when either endpoint has event-relevant text
the parser did not read.

## Design rule

A relation requires a produced event that matches a consumed event. Sharing a word (for example "Food" in a reminder
text, or "life" in two unrelated cards) does not relate two cards. Reminder text is stripped before extraction.

## Coverage (public Scryfall universe, 35,975 non-token cards)

- Event-relevant parse, card level: 54% of cards (19,433 of 35,975) have no unparsed event-relevant sentence, measured
  after the final extractor change. Per-pool card-complete fractions in the benchmark range from 52% to 56%.
- Unparsed text is split into *event-relevant* (can create or react to an event) and *static* (equip, crew, enchant,
  mana costs, stat lines). Static text cannot create the event relations this resolver derives, so it does not mark an
  edge unknown.
- Largest remaining event-relevant templates (for the parser backlog): "put the rest on the bottom of library",
  "may choose new targets for the copy", "destroy target", "counter target", "scry N", "sacrifice … at the beginning of
  the next end step", "attacks … if able", "exile …", "counter unless controller pays {X}".

## Six-commander benchmark

Commands run:

```
python3 tools/universal/benchmark.py <oracle.jsonl> <out.json>
python3 tools/universal/test_resolver.py
python3 tools/universal/test_strategy.py
```

Final run (public universe only, after review-driven fixes; counts are incident to each commander):

| Commander | Mechanic | Pool | Incident trigger_link / payoff_link / resource_conv / amplification / prohibition | Expected type present |
|---|---|---|---|---|
| Quandrix, the Proof | cascade and spell casting | 12,759 | 16 / 2,581 / 0 / 10 / 14 | yes (trigger_link) |
| Bill the Pony | Food, toughness combat | 7,718 | 11 / 16 / 33 / 5 / 0 | yes (resource_conversion) |
| Mr. House, President and CEO | dice rolls, artifact production | 18,927 | 68 / 167 / 4 / 6 / 0 | yes (payoff_link) |
| Wolverine, Best There Is | damage amplification | 12,855 | 18 / 52 / 0 / 0 / 0 | **no**: self-source doubling is not modelled |
| Lumra, Bellow of the Woods | land recursion, landfall | 7,520 | 8 / 23 / 0 / 6 / 0 | yes (trigger_link) |
| Kwain, Itinerant Meddler | symmetric draw, asymmetric payoffs | 13,008 | 31 / 84 / 0 / 0 / 0 | yes (payoff_link) |

Negative controls (synthetic pool): 0 edges, passed.

Notes:

- The large drop in Quandrix trigger links (159 before review to 16 now) is the removal of over-matching. Previously
  "you cast … spell" with unknown qualifiers matched almost every creature spell.
- Wolverine's expectation was set to empty on purpose. The earlier "amplification" edges were the false matches the
  first review identified. Self-source damage doubling is recorded as a clause but not linked to consumers.
- Expected-type checks are a sanity check, not a precision claim.

## Known limits

- Parser coverage is about half of the event-relevant text. Relations that depend on unparsed text are marked
  `unknown_dependent`, and they must not be read as complete.
- The first-spell-each-turn restriction is a recorded condition, not modelled as a turn-state check.
- Cast origin (from hand) is a recorded condition on the producer side; producers do not model origin.
- No game-state simulation. These are text-derived event matches. Nothing is engine-verified.
- Functional definitions: 29 of 531 registry entries are defined (5.46%). The other 511 are marked `unspecified`
  and make no functional claim. This is honest coverage of Priority 1, not completion.

## Acceptance criteria status

| # | Criterion | Status |
|---|---|---|
| 1 | Universal registry completeness | Registry has 531 entries (230 keyword-ability, 84 keyword-action, 77 ability-word, 140 rules-section). Not extended with unnamed functional mechanics yet. |
| 2 | Functional mechanic definition coverage | 29 of 531 defined (5.46%); 9 common operations defined. Remainder unspecified. |
| 3 | Automatically derived relationship matrices | Derived for all six commanders (sparse typed lists, above). |
| 4 | Conditional relationship and conflict detection | Conditions recorded on edges. Prohibition edges derived. Roll-threshold and origin conditions tested. |
| 5 | Generalization across the six benchmarks | Same resolver, no commander-specific code; expected types present for all six. |
| 6 | Unsupported mechanics and parser limitations | Measured above. Unsupported-mechanics registry is not yet written as a prioritised file. |
| 7 | Independently reviewed mechanical precision | Review 1 (sample of 26 benchmark examples): 13 correct, 12 false positive, 1 irrelevant, precision 50%. Defects fixed (see below). Review 2 on a random sample of the fixed resolver: see the precision section. Not accepted as precision-grade until review 2 passes. |
| 8 | Architect and Player assessments of Quandrix | Not done in this checkpoint. |
| 9 | Comparison with the previous cascade engine | Not done in this checkpoint. |
| 10 | Performance and storage | Six-commander run: 81 s total for the full benchmark (about 1–18 s resolve per commander pool). Benchmark JSON is about 23 KB. |

## Precision review

Review 2 (independent challenger, 31-edge stratified sample, not code-executed) returned 74% precision counting
generic "any creature spell" edges as correct, and 58% counting them as irrelevant. Its defects were checked by running
the code and are confirmed: no landfall producer, no draw consumer, no d20 producer, "roll a 20" not recognised, and
duplicated prohibition edges. The first three and the duplicates were fixed in this checkpoint. Review 2's sample was
not a seeded random sample, so its precision figures are indicative only.

Status: **not accepted as precision-grade.** Criterion 7 is not met. Remaining known defects include
trigger qualifiers (nontoken, "on this creature", creature type, intervening "if"), counted sacrifice costs, and
copy-amplification that ignores source limits.

Review 1 (independent challenger, 26 benchmark examples) rejected the first version at 50% precision. Its defects and
fixes:

1. Self-ETB phrasings ("When this creature enters", "When <name> enters") are now `enter:self`, not `enter:creature`.
2. Cast filters are an exact grammar. "Noncreature", "{X}", "from exile", "this spell", and opponent qualifiers are no
   longer read as "any"; such text is unparsed.
3. Damage doubling is self-source only. It is recorded as a clause and not matched to damage consumers.
4. Prohibitions scoped to opponents are recorded but not counted as global prohibitions.
5. Replacement effects ("would ...") are not triggers.
6. Split, transform and modal cards: clauses are read from `card_faces`.
7. Die rolls of any size are recognised; a roll threshold above 6 never matches a die producer.
8. Reminder-text stripping now has a direct test. The earlier test was vacuous.

## Privacy

Nothing in this change reads the private collection backup or ownership data. The benchmark takes paths as
arguments, and the new files contain no private strings (checked by grep for owned/allocation markers and personal
identifiers). Scratch outputs stay in the private scratchpad and are not committed.
