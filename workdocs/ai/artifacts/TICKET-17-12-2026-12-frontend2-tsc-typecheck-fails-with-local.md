---
author: claude/neutron
session: cf9bcb38-797b-40b6-a611-a64e398c3928
date: 2026-12-17
---

# frontend tsc typecheck fails with local TypeScript 5.8.3

Found while verifying the home page task (2026-12-17), running the documented
check from `src/frontend`: `npx tsc -p tsconfig.app.json --noEmit`.

## What is missing

A single working typecheck command for `src/frontend` with the checked-in
config and installed dependencies.

## What currently happens

- `src/frontend/node_modules/.bin/tsc` is TypeScript **5.8.3**, which rejects
  `"ignoreDeprecations": "6.0"` in `src/frontend/tsconfig.json:5` with
  `TS5103: Invalid value for '--ignoreDeprecations'`.
- Root `node_modules/.bin/tsc` is TypeScript **6.0.3**; it accepts the config but
  then fails with `TS6059` (`rootDir` expects all files under
  `src/frontend`, yet `@decaf-ts/harness/shared` maps to `src/shared/*`). Adding
  `--rootDir ..` on the CLI makes it pass cleanly.

## Suggested fix

Align the frontend TypeScript version with the root (or drop the `baseUrl` /
`downlevelIteration` deprecations), and fix `tsconfig.app.json` (`rootDir` /
project references) so the documented `npx tsc -p tsconfig.app.json --noEmit`
works without CLI overrides.

The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a
team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
