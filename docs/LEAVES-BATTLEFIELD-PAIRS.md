# Leaves-the-battlefield pairs in Collection Discovery

Date: 2027-01-01. Branch: `chore/agent-team`. Not merged or deployed.

## What changed

- New concept kind `leaves-battlefield-payoff` (`src/experimental/collection/leavesBattlefield.ts`, wired in `collectionDiscovery.ts`). Results are `text-matched`.
- Payoff wordings: "leaves the battlefield" (also "enters or leaves", "without dying", "if it didn't die", "if it had counters on it"), "is put into a graveyard from the battlefield", "is exiled from the battlefield". Self and group triggers.
- Ways to leave: sacrifice costs and effects, a permanent that sacrifices, exiles or returns itself, blinks, exiling or returning your own permanents, tokens that sacrifice themselves (Treasure, Food, Clue and similar), and temporary tokens.

## Rules the pairing follows

- The destination must fit: a blink never counts as a graveyard trigger, and a sacrificed creature never counts as leaving without dying.
- Card type is the player's choice, so one shared type is enough. Anything else the payoff asks for (token, subtype, counters) must be guaranteed by the two cards.
- Unknown wording never matches. Drawbacks (Nine Lives, Animate Dead, Skyclave Apparition) are not payoffs.
- The kind is evaluated last, so the shared per-card limit cannot remove an earlier suggestion.

## Known misses (deliberate)

- Outlet plus token payoff when neither card makes a suitable token (Viscera Seer with Nadier's Nightblade).
- Board wipes and targeted removal without "you control"; abilities granted to other permanents; keyword removals explained only in reminder text (Mobilize, Evoke).
- Costs whose restriction the type line cannot confirm (color, power, total mana value) when the payoff watches itself.

## Side effects

- `classifiedCards` and `unclassifiedCards` counts change, and the theme filter has one more entry.
- Build Around reads all pairs, so new direct links can replace an indirect explanation for the same card and can take early skeleton slots.

## Evidence

- Over the 2,471 non-basic fixture cards, suggestions of the earlier kinds were byte-identical before and after, at default and UI limits. Discovery time rose by about 0.2 s.
- Independent Challenger review: accept with fixes. It found a false pairing (a "sacrifice a token" outlet matched land, enchantment and artifact payoffs), now fixed with tests. Code changed after that review was checked by the Lead only.
- No real-game or engine verification of any pair.
