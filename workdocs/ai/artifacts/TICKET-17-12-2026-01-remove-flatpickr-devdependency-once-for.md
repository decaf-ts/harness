---
author: claude-code/opus-5.5
session: 9fab4df9-956d-4f39-bde1-924d3cd55303
date: 2026-12-17
---

# Remove the flatpickr devDependency once for-angular is consumed from npm

## Context

On 2026-12-17, `npm run lib:sync` (`bin/lib-sync.sh`) vendored `@decaf-ts/for-angular` 1.7.2 into
`angular-lib/` and linked `node_modules/@decaf-ts/for-angular` to it. The link bypasses npm, so the
library's own `dependencies` are never installed. `src/frontend2` failed to build with
`Could not resolve "flatpickr"`: the library's main entry imports it statically
(`src/lib/components/form-elements/date-picker` and `time-picker`).

## What stands in its place

`flatpickr@^4.6.13` was added to this repository's `devDependencies` as a stopgap. Nothing in the
harness imports it directly.

Related library ticket: `decaf-ts/for-angular`
`workdocs/ai/artifacts/TICKET-17-12-2026-03-apexcharts-and-gridstack-declared-as-dep.md`.

## What to do

When the harness consumes a published `@decaf-ts/for-angular` release that includes the current
code (no more `lib:sync` link), remove `flatpickr` from `package.json` and run the frontend build: the
library's `dependencies` then bring it in. Gotcha: any `npm install` replaces the `lib:sync` symlink with
the registry package; rerun `npm run lib:sync` (or restore the link) afterwards while the link is in use.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after the
reviewer approves.
