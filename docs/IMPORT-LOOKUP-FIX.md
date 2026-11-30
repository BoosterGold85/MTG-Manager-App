# Import lookup fix: HTTP 502 on the first batch

## Symptom
A ManaBox import stopped at "1 of 4,531 rows" with "Scryfall lookup failed (HTTP 502). The lookup service could not reach Scryfall."

## Root cause (reproduced under the Workers runtime)
The same-origin lookup proxy called `fetch` with `redirect: "error"`. The Workers runtime accepts only `"follow"` or `"manual"`. It throws a `TypeError` for `"error"`, and the proxy caught that exception and reported it as a failed upstream connection (HTTP 502). Node accepts `"error"`, so the unit tests passed. Reproduced with `wrangler dev --local`. A minimal Worker confirmed that Scryfall is reachable from the runtime.

## Changes
- `worker/scryfall.ts`: `redirect: "manual"`. A redirect from Scryfall is reported (502) and not followed.
- `src/import/scryfall.ts`: a failed lookup includes the proxy's own `details` text, so the cause is visible on the device.
- Tests: `tests/unit/workersRuntime.test.ts` checks the runtime's allowed values (the proxy's fetch options and every `redirect` literal in the Worker source). It fails if `"error"` returns (negative control verified). `tests/unit/lookupTransport.test.ts`: the assertion that pinned `"error"` now expects `"manual"`, and a redirect test was added. `tests/unit/importFailureDetail.test.ts` covers the surfaced details.

## Protected-file changes
Refreshed only the three affected entries in `research/universal/data/protected-sha256.json`: `src/import/scryfall.ts`, `worker/scryfall.ts`, `tests/unit/lookupTransport.test.ts`. Original values are in `docs/protection-baseline/2a665f0/`.

## Verification
- Local Workers runtime (`wrangler dev --local`): a full 75-card batch returns 75 of 75 cards (HTTP 200, about 415 KB, about 0.4 s). Search and set list return 200.
- Owner's preview build: the import completed the first batch after deploying this change (owner report).
- Unit and prototype: 1194 of 1194 on this branch.

## Not verified here
- The production Worker has not been redeployed by this branch. Production deployment needs owner approval.
