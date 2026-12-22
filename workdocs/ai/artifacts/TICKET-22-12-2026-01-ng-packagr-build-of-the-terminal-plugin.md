---
author: claude/opus-5.6
session: terminal-plugin-owned-ui planner, 2026-12-21
date: 2026-12-21
---

# TICKET: ng-packagr build of the terminal plugin `ui` entry

## Found while

Planning `workdocs/ai/specs/features/terminal-plugin-owned-ui` on 2026-12-21, at base `97e8125`. The handoff
recommended this build as a follow-up of the pilot.

## What is missing

No build turns `plugins/terminal/src/ui` into a published Angular entry. `ng-packagr` is not installed in this
repository (`node_modules/ng-packagr` does not exist), and the plugin `tsc` build cannot compile the folder:
`@decaf-ts/harness/shared` resolves outside its `rootDir`, and templates are not packaged.

What stands in its place after the pilot: the app compiles the component from source through TypeScript paths, and
the package subpath `./ui` serves the `shared` build (models and contracts, no component).

## Blocked by its absence

An application outside this repository cannot import `TerminalComponent`, `TERMINAL_PTY_TRANSPORT` or
`provideTerminalPtyTransport` from the published `@decaf-ts/harness-terminal/ui`.

## Suggested start

- Analysis: `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` sections 3.3 and 5 (`./ui` as
  `dist/ui`, and a fixture Angular app that imports it).
- `plugins/terminal/src/ui/ng-package.json` is in place after the pilot.
- Decide first how the published entry gets `HarnessError`: `terminal-pty.client.ts` imports it from
  `@decaf-ts/harness/shared`, so a consumer without the harness needs that package.
- `tests/unit/plugins/plugin-ui-exports.test.ts` loads `./ui` in Node and `GET /plugins/:id/ui/index.js` serves it:
  both change when `./ui` becomes an Angular bundle.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
