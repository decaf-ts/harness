# BUG-22-12-2026-18-production-client-build-exceeds-its-size

**Base commit:** 85f705c

## Playbook: small-fix, by cause

More than four files changed, because the tests imported the moved export.

## Hypotheses

- A recent change grew the client: no. Master `97e8125` already fails, 5.83 MB.
- One heavy import: yes. `echarts` with `zrender` is 1.2 MB of the first download.

## Decision

`src/ui/gen-ui` imported `@decaf-ts/for-angular/charts` in three files, and that library entry imports all of
`echarts`. The chart component already loads its engine from the server, so this copy was never used to draw.

- `genui-echart` now imports the entry with the first chart.
- `schema.ts` repeats the 14 preset names; `schema.spec.ts` fails when they differ from the library.
- `sanitize.ts` no longer re-exports `sanitizeEChartOption`; only tests used it.

DECISION FLAGGED FOR REVIEW: repeat the preset names vs ask the library for a light entry without `echarts`; the
library is read-only here.

Option for the owner, not taken: raise the 5 MB limit.

## Resolution

- `8e81d53` guard, `7908952` fix. First download: 5.85 MB to 4.51 MB; compressed, 1.20 MB to 864 kB (`evidence/sizes.txt`).
- `npx ng build --configuration production` exits 0. The 2 MB warning stays, as before.
- A bar chart renders in the built client, and its code is requested only then (`evidence/after-chart-light.png`).
  The engine file was served from `node_modules`, not by the harness server.

## Regression test

required: `tests/unit/frontend/gen-ui/charts-entry-is-lazy.test.ts`.

## Remaining

About 0.5 MB of room is left. The next large parts are the library itself (1 MB) and Ionic (0.7 MB).

## Gates

- Clean clone at `616c078`: 3139 frontend tests and 417 Jest tests passed, production build passes.

## Complexity

4/10.

## Tokens

- planner: not available
