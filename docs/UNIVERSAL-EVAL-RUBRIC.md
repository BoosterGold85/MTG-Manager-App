# Relationship labeling rubric (frozen before held-out3)

Version: rubric/1. This file is frozen. Changes require a new version and a new held-out set.

## Conventions

1. **Self-cast counts as a cast event.** A spell card being cast is a cast event of that card (CR 601.2). A triggered
   ability that reacts to "whenever you cast a <type> spell" (CR 603.2) therefore reacts to casting a spell of that
   type, including the card that has the trigger and the other card being cast. Example: casting Kwain (a creature
   spell) satisfies "Whenever you cast a creature spell" on Equilibrium. Labelers must not answer "no" merely because
   the source card "produces no cast" in its own text.
2. **Type filters are literal.** "Noncreature" excludes creatures. Unstated types are "unclear", not guessed.
3. **Event match is required.** A shared word ("Food", "life", "draw") is not a relation. The producer must create the
   event the consumer reacts to, with the same qualifiers (nontoken, -1/-1 counters, you control, etc.).
4. **Resource conversion** requires a producer that creates a resource and a cost that pays for it.
5. **Amplification** requires a copy of a triggered ability or a damage-doubling effect whose scope covers the
   consumer's event. Self-source doubling relates only to the card itself.
6. **Prohibition** requires that the forbidden spell types overlap the other card's cast types.
7. **Abstain.** Use "unclear" when a needed type, colour, legendary status, or oracle text is missing or depends on
   game state not in the texts. Prefer unclear to guessing.
8. **Verify.** Each label quotes the deciding oracle phrase and, for cast or event questions, the rule number.

## Labels

- "yes": the relation holds under conventions 1-7.
- "no": it does not hold, or only a shared word links the cards.
- "unclear": conventions 7 applies.

This rubric does not reward or penalise any resolver output.
