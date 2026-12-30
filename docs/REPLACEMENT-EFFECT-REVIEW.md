# Replacement-effect review (token creation)

Scope: the experimental engine's handling of token-creation replacement effects, used by Exalted Sunborn (doubling) and Academy Manufactor (substitution). Production scoring is not involved.

## What the engine models

- Doubling: `If one or more tokens would be created under your control, twice that many of those tokens are created instead.` (Exalted Sunborn)
- Substitution: `If you would create a Clue, Food, or Treasure token, instead create one of each.` (Academy Manufactor)
- Formula per token type: `count × 2^doublers × 3^(substitutions − 1)`, where substitutions apply only to Food, Clue and Treasure events. Statics are filtered by `controller === source.controller`.
- Checked against official Scryfall rulings: one Manufactor produces N of each; two produce three times as many; 18 gives 129,140,163 (3^17).

## Ordering

Several replacement effects can apply to the same token event. The order is chosen by the affected player (the controller of the tokens) when more than one applies.

- Sunborn then Manufactor, or Manufactor then Sunborn, yield the same counts for Food, Treasure and Clue here, because both operations multiply each token type. So the engine's fixed formula is order-independent for these two cards.
- The engine does not model arbitrary ordering. It would need revisiting for a replacement that is not a pure multiplier.

## Self-application

Each replacement effect applies once per event. A second copy of the same effect is a separate application, which is why two Manufactors triple the result. This matches the rulings above.

## Rules citations

The rule numbers below are cited from memory, and this sandbox cannot reach the official Comprehensive Rules text. They are **unverified** until checked against the current CR:

- CR 614 (replacement effects), 614.5 (an effect does not apply twice to the same event).
- CR 616 (ordering when several replacement effects apply), 616.1 (the affected player chooses the order).

Action: verify these citations against the current Comprehensive Rules before any output relies on them.

## Limits

- The Manufactor-with-two-copies case is illegal in a singleton Commander deck. It is engine arithmetic, not deck evidence.
- Engine coverage is limited to these two statics and the token creation they replace. Other replacement effects are not modelled and are disclosed as not simulated.
