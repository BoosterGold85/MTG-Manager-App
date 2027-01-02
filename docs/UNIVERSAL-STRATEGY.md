# Commander-independent strategy discovery: status and first engine

Public data only. Collection ownership, personal decks and preference results stay outside the repository.

## Status of the architectural amendment

| Component | Status | What exists |
|---|---|---|
| Universal keyword and mechanic registry | Implemented | `data/universal/registry.v1.json`: 531 entries, 472 confirmed by the Comprehensive Rules, 59 catalog-only. |
| Global Oracle card classification | Implemented, partial | Existing lattice over 39,415 Oracle identities: 60.5% with a mechanical dimension, 54.8% of atoms explained, 0 engine-verified. |
| Functional mechanical relationship matrices | Not built as a general matrix | Typed links exist only inside the strategy engine, per commander. No universe-wide matrix. |
| Conditional interactions and mechanical conflicts | Partial | Ten Quandrix interactions checked against rules text by hand (8 verified, 1 partly supported, 1 contradicted). The engine encodes two caveats: copying a spell is not casting it (CR 707.10), and copying the commander is subject to the legend rule (CR 704.5j). No general conflict detector. |
| Multi-card strategic pathways | Implemented for grant-driven pathways only | `tools/universal/strategy.py`: cast-grant and copy-amplified pathways. Only commanders that grant a keyword to typed spells produce pathways. |
| Personal collection overlay | Implemented, private runs only | Read-only filter on Oracle ids with at least one copy whose unassigned count is above zero. Owned copies that are fully allocated to other decks are not counted. Allocations are never changed. |
| Personal preference overlay | Not integrated | No preference data is used by the engine. |
| Independent agent reviews | Two rounds | Round 1 rejected the first engine (amplifier over-matching, Attractions in a deck, a cascade draft that could not cascade, wrong rule citations, fake controls). Every finding was fixed, and a focused re-review is recorded in the checkpoint. |

## What the engine does

1. **Profile.** Reads the commander's oracle text (reminder text removed) for typed grants (`<types> spells you cast from <zone> have <keyword>`) and cast triggers (`whenever you cast <types> spell`, with no qualifiers and no conditional clause such as `if` or `using`). Sentences with qualifiers (for example "legendary creature spells") are listed as skipped, not guessed. Intrinsic keywords come from the card's keyword list.
2. **Pathways.** For each grant:
   - `engine-supplier`: cards of the named types. For cascade, only those with mana value 3 or more (a hit must cost less than the spell that cast it). Multi-face layouts (adventure, prepare, split, modal, transform and similar) are excluded because their cast side and mana value are not modelled; this understates supply.
   - `keyword-payoff`: cards with the granted keyword. Optional, because the commander's own grant does not need other cards with that keyword.
   - `ability-copy-amplifier` (copy-amplified pathway only, cascade only): cards whose text copies a triggered ability (CR 707.10). Activated-only copiers, copiers of opponents' abilities, and copiers restricted to a source type (for example "from a creature source") are excluded, because those restrictions do not cover a cascade trigger from your commander.
3. **Coverage.** Counts in the universe, or among owned Oracle ids with at least one unassigned copy. Heuristic thresholds: 12 suppliers and 10 cheap hits (cascade only). Non-cascade grants are checked on suppliers alone. The status `meets-heuristic-thresholds` is not a claim that the deck works in play. A copy-amplified pathway with no owned amplifier is `not-met`, and no draft is built for it.
4. **Draft.** 63 spells plus 36 lands (up to 5 owned nonbasic lands inside the identity; basics split by coloured pips). Amplifiers are used only in the copy-amplified draft. Singleton, legal, in identity, no Attractions (CR 718.2). With an overlay, spells and nonbasic lands must have an unassigned owned copy; basics are not tracked and are not checked.

Each link states its evidence: `rules-cited` (a registry keyword with a Comprehensive Rules reference) or `text-parsed` (a pattern over oracle text).

### Known limits

- Cheap-hit proxy: nonland cards of mana value 2 or less stand in for cascade hits. This is labelled in the output (`proxies`). It is not a library simulation.
- Heuristic thresholds (12 suppliers, 10 cheap hits) are not validated against play. Each coverage result carries that note.
- The parser recognises one grant shape and one cast-trigger shape. In a hand check of ten other oracle texts it missed five (commander spells, Sliver spells, the first spell each turn, noncreature spells from exile, noncreature spells as triggers) and over-broadened one before the qualifier fix. Missed shapes produce no pathway; they are not guessed.
- Flying and trample on the commander are intrinsic keywords, not pathways.
- The draft sorts by mana value and name. It does not judge card quality, interaction, curve, or whether the pathway works in play.

## Results on the public universe (Quandrix, the Proof; identity G/U; 12,737 commander-legal playable cards)

- Grants parsed: 1 (cascade; types instant and sorcery; zone hand; `rules-cited`). Cast triggers: 0. Skipped sentences: 0.
- Both cascade pathways: 1,425 suppliers (mana value 3+), 11 keyword payoffs, 4,092 cheap-hit proxies, 6 amplifiers. Meets the heuristic thresholds on the universe. That says what the commander can draw on, not what a collection can build.
- Universal amplifiers (copy a triggered ability, no source restriction): Adric, Mathematical Genius; Gogo, Master of Mimicry; Lithoform Engine; Peter Parker's Camera; Strionic Resonator; Virtue of Knowledge // Vantress Visions.
- Copy-spell cards in the pool: 46. Of those, one also copies a triggered ability: Lithoform Engine ("copy target activated or triggered ability you control"). It is counted as an amplifier through its triggered-ability clause.
- Storm is not discovered: no storm grant and no spell-copy link exists for this commander.

## Private ownership overlay

Runs against a personal collection are kept in private scratch and are not committed. The overlay's outputs are not described in this repository.

## Tests

`python3 tools/universal/test_strategy.py`: 26 tests on synthetic fixtures (no real cards or personal data). They cover the grant parser (types, zone, rule evidence, reminder-text exclusion, qualifier skipping), the cast-trigger parser (including qualifier skipping), the suppliers' mana-value rule, identity and legality filtering, Attraction and prepare-layout exclusion, the no-grant case, storm exclusion, amplifier selection (triggered copiers only), the 707.10 citation and legend caveat, coverage statuses (including the no-owned-amplifier case), the 63 + 36 + commander = 100 total, singleton drafts, owned-only spells and nonbasic lands, and amplifiers appearing only in the amplified draft. Negative controls: class cards are legal; Attractions are not; source-restricted copiers are not amplifiers; adventure and prepare cards are not cascade suppliers; a non-cascade grant (flying) gets no cascade rules; a conditional cast trigger is not parsed; coverage notes say it is not validated.

## Next steps (not done here)

- Integrate the preference overlay without touching Plan Fit, Brew Score or upgrade ranking.
- Extend the grant and trigger parsers to the hand-checked shapes that were missed, each with a synthetic test and a negative control.
- Conditional-conflict checks for the rules already encoded, across the registry.
- A general relationship matrix with evidence per edge.
- Architect and Mechanist review of any Quandrix draft before it is described as a viable deck.
