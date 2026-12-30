# Inventory replacement recovery candidate (draft; do not deploy)

Base: `preview/mobile-panel-review` at `fd6540c76e7ae9dde4bebe45b7bd686d9a19b9fa`.
The previously reported local feature branch was unavailable here and on GitHub when checked. This is a narrow reimplementation, not a recovered copy of those commits.

## Scope
- Existing merge planner, prepare pipeline, repository, schema, scoring and tag rules are unchanged. Default import remains merge.
- Authoritative replacement uses validated merge preview incoming exact variant IDs. Omitted unreserved records are removed; reserved records retain their references with zero owned/available and no stale source rows.
- Decks, entries, commanders, assignments, metadata, saved candidates and intent survive. Aggregate shortage by exact variant and all affected decks are shown; no deck priority is assigned. Decks displays a persistent explicit deficit.
- Replacement is blocked on unresolved rows, missing Quantity column, empty/unrecognized exports, stale preview or legacy allocations without decks. Backup acknowledgment and explicit confirmation precede the existing atomic revision-checked save.
- Deliberate variant reassignment, gameplay mechanics and performance optimization remain out of scope.

## Validation and release gates
- **9/9 direct planner tests passed** using Node 24 type stripping and a temporary copy of `tests/unit/inventoryReplacement.test.ts` adapted only from Vitest to the Node test runner, adding the .ts import extension. Production planner unchanged; synthetic tests only.
- `tests/unit/inventoryReplacementIntegration.test.ts` is authored against the real CSV/resolver/merge/IndexedDB contracts, **not run**. No full repository checkout or dependencies were available. Lint, build, full Vitest, browser, cross-build same-origin storage, actual backup/restore and physical device acceptance remain unverified.
- Two UI files are protected; no manifest refresh was performed. Review exact UI changes and approve narrowly scoped hash entries in a separate commit. Never bypass the guards.
- Follow-up in a complete environment: npm ci; npm run lint; npm run build; npx vitest run tests/unit tests/prototype; existing import, restore, storage and decks Playwright cases. Test same-origin old fd6540c → candidate on populated decks; verify precise deficit, blocked commit, backup, stale revision, default merge, successful replacement and physical device. No deployment until accepted.

No user inventory or secrets are included.
