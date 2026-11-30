# Phase 2 preparation: Commander legality and validation (not started)

Scope is preparation only, per Directive 010 §6. No code or protected-file changes are made by this document.

## What the code already does (verified in source)
- Commander eligibility: `commanderEligible` (`src/decks/decks.ts`) accepts a legendary creature or a "can be your commander" text.
- Deck size target: `targetSize` returns 100 for Commander (`src/decks/formats.ts`).
- Copy limit: `copyLimit` returns 1 for Commander (`src/decks/formats.ts`).
- Colour identity: `legalInDeck` checks the card's colour identity against the deck's commander colours.
- Playability: `deckPlayable` excludes non-deck layouts and types (for example schemes, planes, vanguard cards).
- Card legality data: Scryfall `legalities` are stored per card (`src/import/scryfall.ts`), with a per-format check for standard, legacy and commander lookups.
- Import: at most two commanders are accepted (Partner/Background), with a warning when more are named.

## What it does not do (verified absent)
- No Commander ban-list check is applied when a deck is built or imported. The legality field is not used to block banned cards in Commander decks.
- No pairing validation beyond the two-commander cap: partner or background compatibility is not checked against the commanders' text.
- No deck-size enforcement: a 100-card target exists, but a deck is not validated as legal at 100 cards.
- No validation of "can be your commander" for a specific card against the commander rules (CR 903).

## Proposed scope (for approval, not yet authorized)
1. Ban-list validation from Scryfall `legalities.commander`, applied when a card is added and when a deck is saved or imported, with a clear reason.
2. Pairing validation: Partner, Partner with, Friends forever, Choose a Background, and Doctor's companion, from the cards' Oracle text.
3. Deck-size validation: exactly 100 cards including the commander(s) for a legal deck, shown as a status, not a block on saving.
4. Commander eligibility from Oracle text, not only type line, with negative controls for cards that look eligible but are not.

## Requirements before implementation
- Explicit scoring-neutral boundary: validation must not change Brew Score, Plan Fit or recommendation ranking (Directive 009).
- Protected-file list: `src/decks/decks.ts`, `src/decks/formats.ts`, `src/import/scryfall.ts` and deck repository files are protected entries and each change needs documented approval.
- Test data: synthetic cards only. No real collection data in fixtures.
- Acceptance: each rule has a positive and a negative test, plus a Scryfall-free unit path.

## Open questions for the owner
1. Should a banned card block a save, or only show a warning?
2. Should deck size below 100 block an export, or only show a status?
