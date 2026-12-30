# Personal Brew Intelligence: findings register

Branch: `feat/personal-brew-intelligence`. Experimental only. Nothing here changes production scoring, allocations or storage. Evidence classes are kept separate:

1. **Rules-validated**: supported by Oracle text and applicable Magic rules.
2. **Engine-verified**: the experimental simulator demonstrates the claimed outcome.
3. **Engine-verified with limitations**: demonstrated, with disclosed omissions.
4. **Unverified**: insufficient evidence.
5. **Strategically recommended**: independently assessed as useful for the intended deck.

A valid interaction is not automatically a good upgrade. Personal value is a judgement about Luke's preferences, not a score.

| ID | Description | Evidence (class) | Severity | Confidence | Personal value | Effort | Dependencies | Acceptance criteria | Responsible | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| F-001 | Production candidate filter already skips cards whose Oracle identity is in the deck (`src/synergy/explorer.ts` `exploreGroups`, identity and name checks). Duplicate printings are not suggested. | Code read (unverified by test) | Nit | High | Medium | None | None | Test that a second printing with the same Oracle identity is not offered | Auditor | Open: the Auditor's review is pending |
| F-002 | DeckOverview singleton copy overstated validation. Corrected to state what is enforced and what is not. | Code and copy fix (commit `90786eb`) | Should-fix | High | Low | Done | None | Copy matches the explorer behaviour | Auditor | Done (protection hash refreshed in its own commit `90786eb`) |
| F-003 | Collection Discovery scope built as a separate module, text-matched, bounded, with owned counts, colour identity and potential commanders. | Module and 9 unit tests (text-matched) | Important | High | High | Done | F-004 | 9 unit tests pass; no scoring or allocation import | Architect, Auditor | Done (commit `5550125`); no UI yet |
| F-004 | Concepts are text-matched only; none is engine-verified in the collection output. | Probe output: 26 concepts, 0 engine-verified | Important | High | High | Medium | Engine wiring for collection pairs | At least 10 concepts with a demonstrated outcome, or labelled text-matched | Mechanist | Open |
| F-005 | Replacement-effect review written. CR citations are from memory and unverified. | `docs/REPLACEMENT-EFFECT-REVIEW.md` | Should-fix | Medium | Low | Low | Access to current CR text | Citations verified against the CR | Mechanist | Open: citations unverified |
| F-006 | Academy Manufactor's second copy is illegal in a singleton Commander deck. The two-copy engine test is arithmetic only. | Auditor review and rulings | Blocker (for any deck claim) | High | Low | Done | None | Test labelled illegal; not cited as deck evidence | Auditor | Done (label commit `85bc895`) |
| F-007 | Bumbleflower's Sharepot: destroy ability not simulated. Architect's pick, pending a hand-check against the restored deck. | Architect report pending | Should-fix | Medium | Pending | Pending | F-008 | Hand-check against the restored deck | Architect | Pending |
| F-008 | Crew is conservatively treated as affecting. Claim-relevance refinement not built. | Known limitation | Should-fix | High | Low | Medium | None | Crew-present controls that show when Crew does and does not affect a claim | Mechanist | Open |
| F-009 | Collection scope has no user interface yet, so desktop and mobile workflow review has not been done. | Not built | Important | High | High | Medium | F-003 | Player review of desktop and mobile screenshots | Player | Open |
| F-010 | Brew Lab UX: plain-language wording still pending; commander anchor shown only as a line. | Code reviewed | Nit | High | Medium | Low | None | Player review | Player | Open |
| F-012 | Auditor: a metadata record (Zulaport Cutthroat, `bfz`) lacks an Oracle ID, legalities and Oracle text, so a metadata-based caller would drop its 2 owned copies. Not in any concept. | Auditor report (VERIFIED on data) | Should-fix (data quality) | High | High | Low | None | Backfill or report unresolved metadata; test the grouping | Auditor | Open |
| F-013 | Auditor item 3: same-Oracle printings could pair in code. Fixed: a concept requires two Oracle identities. | Test: negative control in `collectionDiscovery.test.ts` | Should-fix | High | Medium | Done | None | Test passes | Auditor | Done |
| F-014 | Auditor item 6: per-card cap was keyed on printing. Fixed: keyed on Oracle identity. | Test: cap across printings | Should-fix | High | Medium | Done | None | Test passes | Auditor | Done |
| F-015 | Auditor item 7: Collection Discovery has no deck context, so it can suggest a card already in a deck (Academy Manufactor, Commander's Sphere). Fixed by flagging: each concept lists `alreadyInDeck`. It is not hidden, and it is never a legal upgrade without the deck check. | Test: `alreadyInDeck` flag; Auditor report | Should-fix | High | High | Done | Deck-aware upgrade step (future) | Flag test passes | Auditor, Architect | Done (flag); deck-aware check open |
| F-011 | Ephemerate blink benchmark assumes the commander returns; CR 903.9a lets the owner choose the command zone. | Auditor and Mechanist reports | Should-fix | Medium | Medium | Low | None | Disclosure in the Bill benchmark | Mechanist | Open |

## Concepts from the restored collection (text-matched)

Full concept list: `/tmp/claude-0/s/702675344936/scratchpad/collection/concepts.json` (outside the repository; contains personal collection data). Counts only are recorded here: 3,997 eligible owned commander-legal oracles; 26 concepts across 7 kinds, none engine-verified.

Reviewer results for these concepts are recorded in the sections below as they arrive.
