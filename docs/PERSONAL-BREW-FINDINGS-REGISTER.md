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
| F-007 | Bumbleflower's Sharepot: Architect hand-check against the restored Bill deck. Sharepot is NOT in the deck; one unassigned copy is owned (colourless, commander legal, 2 mana). Its Food on enter is simulable text; its destroy ability is not simulated (text-only). Architect's proposed cut is Zetalpa, Primal Dawn (8 mana, protection-only), with Sharepot as the swap-in. | Architect deck inspection (text and counts, no simulation) | Should-fix | Medium | Pending Luke's view | Low | Engine coverage of destroy ability (not needed for the swap decision) | Luke accepts or rejects the swap; no deck change made | Architect | Open: a proposal only, no deck change made |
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

## Sprint 4 review outcomes (Collection Discovery)

- **Mechanist, first pass (26 concepts):** 11 RULES-VALID, 2 PLAUSIBLE-NEEDS-CHECK, 13 INCORRECT. Causes: token types not matched between producer and consumer; conditional sentences treated as unconditional (Cache Grab); a Food/Treasure/Clue-specific multiplier applied to creature tokens; recursion and sacrifice-draw with no typed check or feeding producer; finality reminder text removed before matching.
- **Fixes (commit pending):** token-type agreement for Food/Treasure/Clue; conditional sentences excluded from producer checks; specific multipliers limited to their named token types; rules-bearing reminder text (`would`) kept; recursion and sacrifice-draw disabled (`DISABLED_KINDS`) until typed checks exist. 19 unit tests, including negative and positive controls from the review.
- **Concepts after fixes (backup, counts only):** 18, from 3,997 eligible owned commander-legal oracles. Still text-matched; none engine-verified.
- **Architect (first pass):** its top ten was drawn from the unreviewed list and included two concepts the Mechanist rejected (Vat plus Sphere; Thopterist). Those are dropped. Its commander concepts (colourless Altar and Solemn engine; green Doubling Season; white blink deck) need re-checking against the revised list.
- **Auditor:** applied in commit `5918510` (same-identity pairs rejected; caps keyed on Oracle identity; `alreadyInDeck` flag). Zulaport record (F-012) remains open.
- **Re-review of the five unreviewed cards (Mechanist, Scryfall-checked):** 8 RULES-VALID, 1 INCORRECT. The INCORRECT pair (Spider-Ham to Innkeeper's Talent) came from a multiplier that matched "twice that many" without requiring tokens; fixed, with a counter-doubler negative control. Rosie Cotton and Eastfarthing Farmer to Sierra are RULES-VALID with a limitation: Sierra's +X/+X starts at 0 until quest counters accumulate, so the sacrifice reward is conditional. Mechanically valid is not a judgement of deck value.
- **Status:** the text check confirmed all 15 module texts match Scryfall once reminder text is removed.

## Sprint 4 continuation: coverage, verification, ranking, usability

**Coverage (P1).** The 18 concepts were the per-theme cap (4 per theme), not the filters. Uncapped on the restored backup: 3,997 eligible owned commander-legal oracles, 1,128 with a recognised role, 23,277 concepts after removing duplicates across themes. Producer and consumer counts are in the probe output (outside the repository). Multi-card chains: 0 (not modelled). Unsupported mechanics are not counted. Conclusion: matching was broad, not selective, and the weak pairs are mostly generic sacrifice-and-death and blink pairings.

**Mechanist, matching logic (P0).** Defects found and fixed (30d7e43): sacrifice counted inside triggers; counter doubler passing the token check; "Add" matching non-mana abilities; replacement wording matching across sentences; "another creature enters" as a self-blink; blink to hand as a re-entry; plural Food/Treasure/Clue; death outlets that sacrifice a Food. Each has a negative control. Still open: damage and life loss are not modelled; Treasure Chest's unconditional die row (1 of 20 rolls is a Treasure of five on 2-9, so 40%); "leaves the battlefield" triggers are not matched.

**Engine verification (P2).** Gleaming Barrier + Academy Manufactor: engine-verified with limitations (Deadly Dispute as an outlet). Positive and negative controls pass.

**Architect ranking (P3, first pass on the review set; scores 1-5, max 40).** 1. Krark-Clan Ironworks + Solemn Simulacrum (33). 2. Ashnod's Altar + Solemn Simulacrum (32). 3. Gleaming Barrier + Academy Manufactor (29, engine-verified with limitations). 4. Krark-Clan Ironworks + Myr Sire (28). 5. Spider-Ham + Doubling Season (27). 6. Ashnod's Altar + Gleaming Barrier (27). 7. Gleaming Barrier + Stridehangar Automaton (26). 8. Ashnod's Altar + Myr Sire (26). 9. Hot Dog Cart + Nuka-Cola (26, sacrifice-conditional). 10. Myr Sire + Stridehangar Automaton (25). Inventory is shared, not additive: Solemn serves 1 and 2; Gleaming Barrier serves 3, 6 and 7. Note: this ranking pre-dates the Mechanist fixes; the Avarice Amulet pairs it rejected are now removed.

**Three commander or deck concepts (P3).** (a) Colourless artifact-sacrifice engine: Ironworks, Solemn, Myr Sire, Gleaming Barrier, Academy Manufactor, Stridehangar; commander Alania, Divergent Storm (to verify). Needs engine verification of the three-card line. (b) Green Food engine: Gilded Goose, Heroic Feast, Nuka-Cola, Spider-Ham, Doubling Season; commander Azusa, Lost but Seeking. Nicanzil was listed on green concepts but the Architect recalls it is blue-red; verify before relying on it. (c) Blue blink: Splash Portal, Nimble Thopterist, Inquisitive Puppet; commander Akal Pakal, First Among Equals. The weakest of the three.

**Alchemist challenge.** Overlooked (not in the review set): Academy Manufactor + Tireless Tracker (landfall Clues, each Clue's Treasure pays for its draw); Elanor Gardner + Gilded Goose + Tireless Tracker (mono-green, Food-fetched lands trigger landfall); Cirith Ungol Patrol + Cauldron Familiar (repeatable draw and drain; the coverage gap is recursion, which is disabled); Brandywine Farmer + Lilysplash Mentor + Academy Manufactor; Bill the Pony + Kykar with cheap noncreature blinks (Bill is Luke's commander; not a deck change). Overvalued: the death-theme "engine" label (fixed to say one-shot value); Treasure Vault with Goose (fixed); single-use blinks.

**Player usability (P4).** Findings applied in 30d7e43: plainer labels; "you have copies not in a deck"; evidence counts with an empty-state message; colour checkboxes labelled "Show colours that fit"; deck-section copy reconciled. Not applied: a visible commander anchor. The panel is deck-free, so it names no commander; compatible commanders are listed per discovery. Mobile: card-art blocked here, so art was not judged; no physical-device testing.

**Zulaport Cutthroat (P5).** One metadata record, `bfz`, with Oracle text, no `oracleId`, no legalities. Two owned copies, not in a deck. Treated as not commander-legal, so excluded silently. Not changed: the data is the owner's import. Fix requires a metadata refresh with the owner's approval.

**Replacement-effect citations (P5).** Still unverified. This sandbox cannot reach the official Comprehensive Rules text. Do not cite the CR numbers in `docs/REPLACEMENT-EFFECT-REVIEW.md` as verified.

**Sharepot swap (P5).** Held. Bill's deck unchanged.

**Open.** Engine verification of more concepts; the three-card artifact line; a deck-aware upgrade check; multi-card chains; the commander anchor for deck-linked use; Treasure Chest die-roll condition; metadata gap for Zulaport.


## Sprint 5 checkpoint (partial): selectivity and experimental score

**P0 metadata.** Zulaport Cutthroat: Scryfall returns the exact printing (bfz 126, id 5c963d97…) with Oracle ID 76b003e0-15af-4f22-bdf2-1ade5430964a, Commander-legal, colour identity {B}. The refresh itself needs a metadata-only storage action in `src/storage/collectionRepository.ts`, which is on the protection manifest. Escalated, not made. Until then the record is excluded and listed in the panel's "Not checked" line, with owned copies unchanged. Proposed refresh values saved outside the repository.

**P0 commander identities.** 11 of 12 listed commander names checked against Scryfall by name. Nicanzil, Current Conductor is green-blue (the Sprint 4 note that it is blue-red was wrong). Kellan, Daring Traveler failed a name lookup because it is a double-faced card; re-check by front-face name before recommending it.

**P1 measurement (backup snapshot, uncapped).** Raw pairings 18,414 in 36 interaction families. Specific Food, Treasure or Clue resources: 99 Food/Treasure/Clue sacrifice pairs and 31 artifact-mana pairs. Token multipliers: 840 doublers, 546 generic doublers, 246 additive bonuses. Generic sacrifice-and-death pairs 9,513; generic blink pairs 7,139. Ranking runtime about 5.4 s and about 79 MB heap. Two-card concepts validated by the engine: 1 (Gleaming Barrier + Academy Manufactor).

**Ranking (experimental, `src/experimental/collection/rank.ts`).** Weights as proposed (20/25/20/10/10/10/5), explicitly hypotheses. Eligibility checked before scoring. Deterministic. Caps: at most two per family and three per card. The additive-bonus error was found by comparing the top ten and fixed: doubling is now a flag ("twice that many"), and fixed extra tokens are no longer scored as amplifiers.

**Before and after, top ten.** Previous capped top ten: 8 of 10 Food/Treasure sacrifice pairs and 2 Gleaming Barrier token pairs. New ranked top ten: 4 artifact-mana pairs with Gilded Goose, 4 Food/Treasure/Clue direct-synergy pairs, 2 conditional sacrifice-death pairs (Vito's Inquisitor). Not yet independently reviewed by the committee.

**Not done in Sprint 5.** Three-card chain search (P3); engine verification of the three-card artifact line (P4); wiring the ranked list and categories into the panel (P6); Architect rerun on the corrected list (P0); committee reviews of the new result set (P5); the full P7 report with previous and new committee assessments.

## Sprint 5 continuation: metadata repair, three-card chains (status)

**P0 metadata repair.** Implemented as a pure, metadata-only function (`src/experimental/collection/metadataRepair.ts`) that persists through the existing atomic `collectionRepository.save(next, expectedRevision)`. `collectionRepository.ts` is NOT modified, so no protection manifest entry changes. Tests (6) prove items, quantities, binders, decks and intelligence are unchanged, the input is not mutated, and a different printing, stale revision or missing Oracle ID is refused. NOT applied to the user's saved browser data: this sandbox cannot reach that storage, and no UI trigger exists yet. Decision needed: a one-time "repair metadata" action in the app, or a manual run by the owner.
Authoritative record for BFZ 126 (Scryfall, fetched 2026-12-31): Oracle ID 76b003e0-15af-4f22-bdf2-1ade5430964a, Commander legal, colour identity {B}.

**Kellan, Daring Traveler // Journey On (full record).** Adventure (one card, two halves). Colour identity {G, W} is the union of {1}{W} (creature) and {G} (Adventure). Commander legal. The earlier lookup failure was the "//" in the name, not bad data.

**Three-card chains (P1/P2), engine-verified, collection snapshot.** Four families, six concept rows:
- Death conversion, Gleaming Barrier + Academy Manufactor, outlet Krark-Clan Ironworks: +1 Food, +1 Clue beyond the two-card line (benchmark; the brief's sequence reproduced).
- Same with outlet Ashnod's Altar: same result.
- Death conversion with Exalted Sunborn as modifier (Ironworks or Altar): +1 Treasure (doubling); no mana counted because the line doesn't sacrifice the extra Treasure. Weak.
- Token-to-mana, Stark Industries Executive + Ironworks + Academy Manufactor: net +4 mana per activation.
- Token-to-mana, Stark + Ironworks + Exalted Sunborn: net +2 mana per activation.
Distinct interaction families: 4 (2 death-conversion, 2 token-mana). **Shortfall: the brief asks for five.** Blink and ETB engines are not verifiable here: the simulator needs cast/entry sequences for those cards. Gilded Goose is excluded (its Food-sacrifice mana ability is unresolved in the simulator). Most other token makers are blocked by unrelated unresolved abilities on their own cards.

**Mechanist review (independent subagent, fresh context, public card text only).** All four families confirmed. Limits it added:
- Stark has summoning sickness on its first activation (it cannot tap the turn it enters).
- Mana empties at the end of the step, so the net gain must be spent in the same step or phase.
- Stark's {T} can be used once per untap, so the chains are finite per turn, not infinite. Repeatability is capped at one activation per turn.
- The subagent's rule numbers (CR 614.5, 500.4, 302.6, 502) are from memory and unverified.

**Not done.** Panel wiring of three-card chains (P4); compatible commanders for chains; the fifth distinct concept; the Architect and Auditor committee on the chain set; the three-way benchmark (P6).

## Sprint 5 creative continuation: checkpoint

Scope completed in this checkpoint (experimental, read-only; no scoring, Plan Fit, Brew Score, upgrade ranking, deck or collection writes changed).

- Strionic Resonator reinstated in the Alania list after a challenge to its removal. The Mechanist (independent, public text only; rule citations unverified) found it adds an indirect, bounded interaction: it copies Alania's cast trigger, giving a second copy of the spell and a second gift offer. Maximum four extra copies per turn (Alania triggers at most three times; Resonator taps once). The gift is the controller's choice; the opponent cannot refuse. Correction from the first note: the gift is offered per resolution, not once.
- Burn Down the House removed from the Alania list (it deals damage to every creature, including the player's own). Replaced by Lightning Strike (one-sided).
- Independent Auditor re-derived ownership from the backup: 4586 items, all with metadata, zero quantity inconsistencies. Toxrill, Frodo and Alania commanders pass; all listed cards are Commander-legal with an unassigned copy; singleton in all lists; colour identity within each commander's. Sol Ring is the only card in more than one list (three uses against nine unassigned copies, one copy assigned to Bill the Pony Deck, which is unchanged).
- Three-card chains wired into the Collection Discovery panel as engine-verified entries: owned copies, sequence, resources, gain over the two-card line, compatible owned commanders, evidence class, limitations, grouped into interaction families, filterable by size and theme. Pure logic in src/experimental/collection/chainDiscovery.ts; tests in tests/unit/collectionChainDiscovery.test.ts (5 pass).
- Metadata repair preview and confirmation added to the panel (src/components/CollectionRepair.tsx). It fetches the exact printing, runs the pure repairCardMetadata, shows before/after and quantities, and saves only on confirmation through collectionRepository.save(next, expectedRevision). Nothing runs on load.

Verification: unit+prototype 90 files, 1457 tests passing; eslint clean on changed files; tsc -b clean; npm run build:brew-lab succeeds; production diff since e5f691e is 0 lines; protected manifests unchanged.

Blocked or not yet built: the brewLabDiscovery browser spec fails 3/3 per viewport on this sandbox. The same failures occur with the original panel file, so they are environmental (the spec loads card images from cards.scryfall.io, which the proxy refuses). Not verified as fixed. Not yet built: three-way benchmark, the Build Around prototype, the five-engine Alchemist list, and the Player review.

## Sprint 5 final: Build Around, indirect discovery, validation and preview status

Accepted baseline: f61da5b. Experimental only: no scoring, Plan Fit, Brew Score, upgrade ranking, deck or collection-allocation changes. Production files untouched (protected-file diff since e5f691e: 0 lines; protected manifests and package.json unchanged).

Delivered
- Build Around (src/experimental/collection/buildAround.ts, src/components/BuildAround.tsx): seed = any owned eligible card, an engine discovered from the collection, or an owned commander. Outputs identity, owned commanders that fit (colour identity covers the core), direct and indirect complements with evidence and limits, preliminary skeleton (owned only, labelled not legal or tested), win conditions from text, alternatives, limitations. Pure and read-only; no hard-coded deck concepts.
- Indirect relation: copiers of triggered or activated abilities (Strionic Resonator, Peter Parker's Camera) link to cards whose triggers do something worth copying (spell copy ranked first, then draws). Labelled rules-reasoned, with copier-specific limits (tap once per untap; counters finite per game). Modal triggers read with their bullets (Gandalf).
- Metadata repair UI tests (tests/browser/brewLabCollectionRepair.spec.ts): preview, cancel, confirm, stale revision in another tab, allocation preservation, and visibility after reload. Fixing a real wording bug found in the process: an empty Oracle ID now shows as "missing".
- Browser determinism: Scryfall card images are served by a local fixture (tests/browser/imageFixtures.ts); brew-lab config now runs a brew-lab-mode server (the old config ran the analyzer harness, which disabled Brew Lab). Assertions not weakened.

Verification
- tsc -b clean; eslint clean on changed files.
- Unit + prototype: 91 files, 1468 tests passing.
- Brew-lab browser: brewLabDiscovery + brewLabCollectionRepair, 35 of 35 passing on desktop, tablet and three mobile widths.
- brewLab.spec.ts: 15 failures in this sandbox, all requiring PRE_ANALYZER_DIST (a pre-analyzer build for rollback evidence). Environmental; not verified.
- Collection panel desktop/mobile: covered by the discovery and repair specs above; the older standalone collection check was not re-run on this build.

Benchmark (backup snapshot, pool 4049 commander-legal owned identities)
- Capped pair discovery (UI caps 8 per theme, 3 per card): 35 pairs, about 5.9 s.
- Uncapped pairs: 18,414 raw pairs across families.
- Ranked pair discovery (top 40, at most 2 per family, 3 per card): 40 pairs across 22 families, about 0.06 s ranking.
- Ranked multi-card (engine-verified three-card chains): 6 chains across 4 families; none truncated; about 0.1 s.
- Build Around vs the existing recommendation workflow: NOT yet assessed by independent Player and Architect reviews on the same corrected snapshot. Not claimed.

Independent reviews
- Mechanist (engines and copy limits): Alania + Resonator + Camera CONFIRMED WITH LIMITATION; up to 5 spell copies per turn (3 qualifying casts plus one per copier, copier-dependent); Camera can copy Resonator's activation (two extra trigger copies per turn, no loop); each resolution offers its own gift (controller's choice). Rule citations unverified. Engines 2–5 UNDETERMINED: Oracle text missing in the Alchemist's inputs, so they are not validated.
- Player: ranking (out of 25): Alania spell-copy gift table 21; graveyard-to-free-spell 19; Ring-bearer 17; Alania copy loop 17; Toxrill 15; Opus trigger doubling 14; counter-to-mana 13; token economy 10. Build Around sample for Alania: not reliable for choosing a deck (template identity text, single complement, generic skeleton, uninformative commander counts).
- Architect: Alania has one ramp source; its real finishers are Lightning Strike and Playful Shove (Scorching Dragonfire and Impossible Inferno are creature-only). Toxrill and Ring-bearer are thin on win condition and draw. Suggested owned-card fixes (not applied): Inherited Envelope, Swiftfoot Boots, Carrot Cake, Champion's Helm. Build Around overstatement flagged: copy link counts are text matches, not strength; win lists repeat across identities.

Limitations and open items
- Five validated engines NOT delivered: only one engine (Alania copy loop) is Mechanist-confirmed with limits; the other four need Oracle text that the Alchemist did not have.
- Build Around wording still templated (Player/Architect criticisms above); not yet tuned.
- Isolated preview worker: configuration written (wrangler.preview.jsonc, worker/preview.ts, password gate failing closed, no bindings beyond ASSETS; dry run confirms ASSETS only). NOT deployed: Cloudflare token was declined by the user. api.cloudflare.com was approved in the environment.
- No merge to main; no production deploy.
