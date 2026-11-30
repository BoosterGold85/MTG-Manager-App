# Phase 1B preparation: accessibility corrections (not started)

Scope: contrast failures found by axe `color-contrast` in the browser suite. Preserve the existing visual identity (design tokens, card-art dominance, responsive behaviour). No implementation has been done.

## 1. Failure set (union, not the most recent run)

Management asked that the union of Phase 0 and Phase 1A failure sets be used. Each row is one test at one viewport. Source: `browser-full.log` (Phase 0, 2026-11-27 run) and `browser-phase1a.log` (Phase 1A run, 2026-11-29).

| Test | Viewports | In Phase 0 | In Phase 1A |
|---|---|---|---|
| `deckImport.spec.ts`: ManaBox file upload with Commander section, printing choice and duplicate name never overwrites | desktop, mobile-360, mobile-390 | 3 of 3 | 1 of 3 |
| `decks.spec.ts`: owned commander, color boundary, assignment persistence, Deck Usage and premium mobile editor | desktop, mobile-360, mobile-390, mobile-430, tablet | 5 of 5 | 3 of 5 |
| `upgradeRecovery.spec.ts`: more than thirty legal owned cards remain searchable and readable beyond the rendered page | desktop, mobile-360, mobile-390, mobile-430, tablet | 5 of 5 | 4 of 5 |
| **Union** | | **13** | |

The Phase 1A set (8) is a strict subset of the Phase 0 set (13). The final full run on the settled tree (2026-11-30) also produced 8, split as deckImport 1, decks 4, upgradeRecovery 3: the same total, a different split, and still a subset of the Phase 0 set. Five instances were not reproduced in Phase 1A, with no styles changed between the runs. The variance is **unexplained** and must be re-measured before Phase 1B fixes are judged.

## 2. Important limits of this inventory

- The counts are **per test and viewport**. Each test reports many violating elements; the element count is larger than 13.
- Only screens the suite visits are checked. Other screens may have failures not counted here.
- axe reports a *first* target per node; the selectors below are approximate.

## 3. Violating colour pairs (observed, element-level)

Parsed from axe output in both runs: 21 distinct foreground/background pairs. Selected rows:

| Foreground | Background | Ratio (observed) | Occurrences (both runs) |
|---|---|---|---|
| `#72776f` | `#1a1d18` | 3.71 | 36 |
| `#7e837b` | `#1b1e18` | 4.35 | 36 |
| `#5f635d` | `#191c17` | 2.81 | 28 |
| `#6b7069` | `#1a1d17` | 3.36 | 16 |
| `#7e837b` | `#22241d` | 4.05 | 11 |
| `#565b53` | `#191c17` | 2.47 | 6 |
| `#81867e` | `#20241d` | 4.23 | 4 |

The worst observed ratio is 2.47:1 (`#565b53` on `#191c17`). Every observed pair is below 4.5:1, the WCAG AA threshold for normal text.

## 4. Token analysis (static)

Computed from `src/styles/tokens.css` with `color-mix(in srgb)` arithmetic:

| Token | Value | on `--background-app` (#151713) | on `--surface-panel` (#1D201A) | on `--surface-elevated` (#232720) |
|---|---|---|---|---|
| `--text-primary` | #F4F1E8 | 15.98 ✓ | 14.60 ✓ | 13.45 ✓ |
| `--text-secondary` (`--muted`) | #9DA39A | 6.99 ✓ | 6.39 ✓ | 5.89 ✓ |
| `--text-muted` | #8C9489 (85% dusty sage + parchment) | 5.77 ✓ | 5.27 ✓ | 4.86 ✓ |
| `--text-subtle` | #7A8478 | 4.64 ✓ | **4.24 ✗** | **3.91 ✗** |

**Finding:** no static CSS or TSX use of `var(--text-subtle)` exists (0 occurrences), so it is not the direct source of the failing text. The observed foregrounds (`#5f635d` to `#81867e`) are **darker than every text token**, which points to translucency or compositing. The only translucent text token found, `--decoration-muted`, is applied to a decorative icon (`.binder-note-icon`, `app.css:264`) and does not explain the failing text.

**The rendering mechanism is therefore not yet identified.** Phase 1B must start by reading `getComputedStyle` on the axe targets in a browser (colour, opacity, and inherited alpha) before choosing a fix.

## 5. Candidate remediation approaches (to decide)

1. Adjust the affected text token(s) so they pass 4.5:1 on the surfaces they sit on. This changes visual identity slightly and must be reviewed with the owner.
2. Keep tokens and change only the affected components' colour or opacity. This preserves the palette but spreads the change.
3. Raise surface contrast in the specific overlays where the failing pairs sit. Also changes identity.

Decision requested before implementation: which approach, and whether a small lightening of the muted text token is acceptable.

## 6. Acceptance criteria (proposed)

- Zero axe `color-contrast` violations on the three test files listed in §1, at all five viewports, on two consecutive full runs.
- No visual regression beyond the agreed palette change (screenshot comparison on the affected screens).
- Existing tests unchanged except for contrast assertions if the approach changes a colour the tests assert on.
- Phase 0 and Phase 1A failure sets re-measured after the change; the 5 unexplained variance instances explained or re-measured.

## 7. Pre-work required

1. Browser computed-style trace of each §3 pair (identify the element and the mechanism).
2. Re-run the three affected test files three times on the unchanged tree to measure the variance.
3. Owner decision on approach §5.
