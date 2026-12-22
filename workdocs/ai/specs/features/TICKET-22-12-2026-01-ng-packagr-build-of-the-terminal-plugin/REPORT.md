# Report: ng-packagr build of the terminal plugin ui

**Base commit:** 7fb6a20

Planning only. No source was changed and nothing was committed. The branch is shared: at dispatch, set the base commit to
the HEAD the implementer starts from (check C5 reads it).

## Playbook: feature

Route: spec. The published subpath `./ui` stops loading in Node and CommonJS, which breaks a public contract
(classification rule 2). Source: `workdocs/ai/artifacts/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin.md`.

**`plan.md` is not approved.** No owner words approve it, so `validate_checks.py` fails on that line and only on it.

## Data shape

A plugin entry is a pair of files, `<package>-ui.mjs` and `<package>-ui.d.mts`, that imports the plugin's own `./shared`
and declared peers. One script makes it from `src/ui` and `src/ui/ng-package.json`; nothing in it names the terminal.

## Decision

The shape was settled by running it (`evidence/SPIKE.md`), so no fix proposals were written.

- DECISION FLAGGED FOR REVIEW: `ng-packagr` 21, deprecated on npm, vs waiting for `@angular/build:library` — the replacement needs Angular 22; the tool is confined to one script.
- DECISION FLAGGED FOR REVIEW: the script rewrites `../shared` to `@decaf-ts/harness-terminal/shared` in a stage copy vs bundling the shared code — bundling gives an app two copies of each decorated model.
- DECISION FLAGGED FOR REVIEW: the client errors extend `TerminalError` vs `HarnessError` — an outside app cannot install a `@decaf-ts/harness` that has `./shared`. An `instanceof HarnessError` check on them stops matching; none was found outside the client spec.
- DECISION FLAGGED FOR REVIEW: `./ui` no longer loads in Node vs a second, conditional target — `./shared` already serves the same models there.
- DECISION FLAGGED FOR REVIEW: the ui layer of a plugin that publishes its entry may not import `@decaf-ts/harness/shared` or `@harness/*` vs the current skill rule, which allows both — neither can be installed outside this repository.

## Throughput

- Blocking first step: the dev dependency (slice 1).
- Independent workstreams: none; the slices share the manifest and the structure test.
- Shared mutable state: `package.json` and `package-lock.json`, which other tasks may hold.
- Smallest safe decomposition: one implementer, four slices.

## Questions for the owner

1. Which version of `@decaf-ts/for-angular` will publish the three components the terminal uses? The published 1.7.2 lacks them, so no outside app works before that. It does not block the build. It also decides the peer range of the plugin.
2. Do the panel's seven colours and eight texts ship with the plugin, or does the outside app provide them? Recommendation: the app provides them now, listed in the README; ship them later if a real consumer asks.

For the release, not for this task: `@decaf-ts/harness-terminal` 0.2.0 is already on npm and the workflow skips published
versions, so it needs a new version; and `npm ci` in that workflow is expected to fail until `BUG-21-12-2026-23` is solved.

## Baseline gates

Measured in the spike copy (`evidence/SPIKE.md`). `terminal-approval-timeout.test.ts` is not in `Run server`: it failed by
time-out in 2 of about 10 runs today, once before this work, and is filed as a bug.

## Complexity

- Score: 6
- Justification: 14 checks and 4 one-way doors, but every file of the recipe already ran in the spike and one builder is enough.

## Regression test

required: the package subpath is a public contract. C10, C11 and C13 guard what exists; C1, C2 and C4 are new tests over the built entry.

## Tokens

- planner: not available
