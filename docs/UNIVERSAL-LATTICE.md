# Universal Magic mechanical lattice: public report

Public data only. Personal collection, deck and ownership results are kept out of this repository.

## Sources
- Magic Comprehensive Rules, effective 2026-11-06 (sha256 recorded in data/universal/registry.v1.json).
- Scryfall oracle-cards bulk, updated 2027-01-01 (39,415 Oracle identities).
- Scryfall keyword catalogs: 224 keyword abilities, 80 keyword actions, 74 ability words.
- MTGJSON Keywords.json v5.3.0+20270101: same counts as the Scryfall catalogs.

## Registry (data/universal/registry.v1.json)
531 entries: 230 keyword abilities, 84 keyword actions, 77 ability words, 140 rules sections.
- 472 entries are confirmed by the Comprehensive Rules (rule references recorded). 59 are catalog-only.
- Card-tag availability is recorded for keyword abilities: 204 paper and Commander-legal, 4 paper but not Commander-legal, 3 digital-only. Keyword actions and ability words are not tagged on cards, so no availability is claimed for them.
- Historical status is not established. No prior rules versions were used.
- Oracle keyword tags with no rules or catalog entry are reported, not counted as mechanics.

## Classification coverage (existing lattice run over all Oracle identities)
- 60.5% of identities have at least one mechanical dimension.
- 54.8% of ability atoms are explained by a pattern or structural rule. 45.2% are unknown.
- 0 mechanics are engine-verified. Rules-text verification exists only for the interactions listed below.

## Unnamed recurring patterns
35,196 distinct normalised Oracle templates exist. Frequent templates without a registry name include mana abilities, "enters tapped" replacements and basic draw effects. They are candidate mechanics and are not yet entries.

## Quandrix benchmark: rules-text checks
Checked against the Comprehensive Rules and card text. Not engine-tested.
- Cascade copied from a spell's triggered ability produces a second cascade (707.10b, 702.85a).
- Cascade granted by a static ability applies to the zone named by the grant (601.2a).
- Two Quandrix cascade instances from a second grant source (702.85c).
- Copying a spell (707.10) is not casting it (707.12). Magecraft and storm counts differ between copying and casting.
- A doubled Quandrix grant through a copy of the commander fails under the legend rule (704.5j).

## Limits
- No typed relationship matrix across the full registry. Relationships are authored only for the Quandrix scope.
- No per-mechanic functional property schema for most entries.
- Predicate precision is measured on small samples only.
- Incremental updates are not implemented. A rerun over the full bulk file is required.
- Nothing is engine-verified, and no result here claims executable game behaviour.
