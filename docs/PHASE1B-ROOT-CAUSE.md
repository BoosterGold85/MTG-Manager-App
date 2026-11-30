# Phase 1B root-cause findings (read-only investigation)

Scope: the color-contrast failures recorded in Phase 0 and Phase 1A (Management Directive 008 §4). No product code was changed. Evidence: `docs/evidence/phase1b/` (trace JSON for four screens, three runs each; settled screenshots; the trace harness in `tests/evidence/`).

## 1. Finding

**The contrast violations are a timing artefact of the card-detail dialog's entry animation, not a failing color token.**

- The `.dialog` rule (`src/styles/app.css:835-846`) plays `dialog-in` for 0.2 s, which animates `opacity` from 0 to 1 (`app.css:1170-1176`).
- axe samples the text while that fade is still in progress. At that moment the text is partly transparent, so its rendered colour is a blend with the background.
- The blended colour is the one axe reports as the failure. Example: reported foreground `#7e837b` is the computed `#9da39a` (`--text-secondary`/`--muted`) at about **76% opacity** over `#1b1e18`. Solving the blend gives the same alpha (0.76) in the red and green channels.
- After the animation settles, the same screens show **zero** violations on every run.

## 2. Evidence

| Screen | Run | Immediate axe (during animation) | After animations settle |
|---|---|---|---|
| Upgrade card detail (`dialog[open]`) | 1 | **19** violating nodes | 0 |
| | 2 | 0 | 0 |
| | 3 | **30** violating nodes | 0 |
| Collection card detail | 1 | 4 | 0 |
| | 2 | 5 | 0 |
| | 3 | 4 | 0 |
| Deck overview (no dialog open) | 1–3 | 0 | 0 |
| Deck upgrades tab (no dialog open) | 1–3 | 0 | 0 |

Two points follow from the table:

1. **Timing explains the varying counts.** The same screen gives 0, 19 or 30 violations depending on where axe samples the 0.2 s fade. Phase 0 and Phase 1A counts (13 and 8) differ for the same reason; both are sampling outcomes.
2. **The muted token is not the source.** On the settled state, `--text-secondary` passes at 6.99:1 on the app background, 6.39:1 on the panel and 5.89:1 on the elevated surface (`docs/PHASE1B-ACCESSIBILITY-PREP.md` §4). A token adjustment would not change the settled result, so none is made.

Limit of the evidence: the computed-style inspection in the trace ran after the axe call had completed, by which time the fade had finished. It therefore shows opacity 1 and no active animations for the failing elements. The mid-fade opacity is **inferred** from the blend arithmetic above and from the `dialog-in` rule, not observed directly. A direct capture (for example, sampling `getComputedStyle` inside the same frame as axe, or a Playwright screenshot during the fade) would make it observed; this is listed in §6.

## 3. Mapping to the 13 observed test-and-viewport failures

- `upgradeRecovery.spec.ts:61`: the axe call is `include("dialog[open]")` (line 68), run immediately after the card-detail dialog opens. This is the screen traced above.
- `decks.spec.ts`: `axe()` runs after dialogs open (add-card dialog, `decks.spec.ts:86`). Same mechanism expected.
- `deckImport.spec.ts`: `axe()` runs after the import dialog or preview opens.

Coverage limit: the add-card dialog and the import dialog were **not** traced individually in Phase 1B. Their failing colour pairs match the traced dialogs (`#7e837b` on `#1b1e18`, `#72776f` on `#1a1d18`), and their failures appear only in runs that sample the entry animation, but that is inference, not a trace. The Phase 1B implementation must trace them before closing the item.

## 4. Remediation options (decision required; no implementation in this item)

1. **Application-side (recommended).** Change `dialog-in` so it animates only `transform` (keep the 14 px slide, drop the opacity fade). Text is never partially transparent, so axe measures the same colour the user reads. The reduced-motion rule (`app.css:1688`) already disables it. Visual change: the 0.2 s fade is removed; the slide and timing stay. This does not touch frozen test files.
2. **Test-side.** Wait for `document.getAnimations()` to finish before each axe call. Accurate for the settled state, but it changes frozen test files (`tests/browser/decks.spec.ts` is in the protection manifest, entry 5 in the Phase 1A proposal) and needs explicit approval.
3. **Token-side.** Not recommended. The muted token passes at the settled state; changing it would alter the palette without fixing the cause.

## 5. Preservation of the variance evidence

The Phase 0 (13) and Phase 1A (8) failure sets differ only in which test-and-viewport combinations were sampled during the fade. Both are subsets of the same underlying transient. The union remains 13 test-and-viewport failures, and every one of them is explained by the same mechanism once the three affected test files are traced.

## 6. Outstanding before closing Phase 1B

1. Trace the add-card dialog and the import dialog individually (immediate vs settled), as in §3.
2. Decision on option 1 (application-side transform-only animation) versus option 2 (test-side wait), with the visual change reviewed by the owner.
3. Optional but recommended: capture the mid-fade opacity directly (inspection inside the same frame as the axe call).
4. After the chosen fix: re-run the three affected test files three times on an unchanged tree, and confirm zero violations at all five viewports.
5. No axe check is disabled and no legitimate violation is suppressed by these options.
