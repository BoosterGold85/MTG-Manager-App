# Phase 1B implementation: dialog entrance (transform only)

Branch `claude/phase1b-dialog-animation`, based on the Phase 1A branch tip. Pull request base: `claude/phase1a-backup-restore`, so the reviewed diff is only Phase 1B.

## Root cause (trace, not inference)

Documented in `docs/PHASE1B-ROOT-CAUSE.md`. Summary: the `dialog-in` keyframes animated opacity from 0 to 1. axe sampled text mid-fade; the blended colours failed contrast. After the fade, the same screens show zero violations. Traced on all six dialog screens (card detail, Upgrades detail, collection detail, add-card, deck import, and deck overview/upgrades with no dialog).

## Change

`src/styles/app.css`, `@keyframes dialog-in`: removed the opacity interpolation. The 14 px rise (`translateY(14px)` to `translateY(0)`) and every duration at each use site are unchanged (`.dialog` 0.2 s; the mobile sheet 0.22 s). The existing `prefers-reduced-motion` rule still removes the animation. Colour tokens are unchanged.

## Verification

| Check | Result |
|---|---|
| Trace after fix, six dialog screens, three runs each | Immediate axe violations **0** in every run (before fix: 0 to 30). Settled: 0. |
| Affected files `decks.spec.ts`, `deckImport.spec.ts`, `upgradeRecovery.spec.ts`, five viewports | **50 of 50** in each of three repeated runs. Axe expectations unchanged. |
| New `dialogEntrance.spec.ts` (first-paint axe on add-card dialog, focus in and out with Escape, reduced motion) | **15 of 15** (3 tests × 5 viewports) |
| Negative control: new first-paint test on the original stylesheet | **Fails in 3 of 5 viewports** (timing-dependent on the old CSS; the fix makes it deterministic) |
| Unit: `dialog-in` contains no opacity, keeps the 14 px rise | Pass |
| Full browser suite (675 tests) | 645 passed, 15 failed, 15 skipped. The 15 failures are the known set: 10 `PRE_ANALYZER_DIST`, 5 Brew Lab target mismatch. **Zero color-contrast failures.** |
| Mobile screenshots (390 px, add-card dialog) | Mid-entrance: old build visibly faded; new build fully legible. Settled: **byte-identical** (no visual change at rest). |

Screenshots: `docs/evidence/phase1b/screenshots/` (before/after immediate and settled).

## Keyboard and focus

Covered by `dialogEntrance.spec.ts`: focus moves to the dialog's close button on open; Escape closes; focus returns to the trigger ("Add Card"). Existing dialog tests (Escape, backdrop, browser back) continue to pass in the full run.

## Protected-file change (documented)

`src/styles/app.css` is a protected entry. Its manifest value in `research/universal/data/protected-sha256.json` was refreshed in the same commit, and only that entry:

- `src/styles/app.css`: `2f003d5d5e435e8a8db9be6e7968c609c9d6c107b73ab95312502a274f7257c9` to `9eea1652c07059b29065e39f7c20a49b096c3985da0469d1a93b68647b3568e7`.

`tokens.css` and all other protected entries are unchanged. The original baseline remains in `docs/protection-baseline/2a665f0/`.

## Limitations

- WebKit and physical iPhone Safari not run. Chromium emulation is not device evidence. The iPhone checklist still applies.
- Traces are from a shared container; numbers are repeatable in pattern, not exact counts.
- The dialog no longer fades in. The slide is retained. This is the visual change, and it needs the owner's review on device.
