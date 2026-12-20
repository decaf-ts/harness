---
author: claude/opus-5.5
session: 30c6a1f2-0d59-4aa5-9161-999e444fcb82
date: 2026-12-20
---

# BUG: `npm run lint` crashes because `angular-eslint` is not installed

## Found while

Recording the baseline gates of the chat regression-test round
(`workdocs/ai/specs/features/chat-regression-tests`), 2026-12-20, at base `e8e0544`. Also listed as
an out-of-scope finding of the archived `harness-chat-pixel-parity` flow, never filed.

## Symptom

`npm run lint` (`eslint .`) exits 2 before linting any file:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'angular-eslint' imported from .../src/frontend/eslint.config.mjs
```

`src/frontend/eslint.config.mjs:2` imports `angular-eslint`; the package is in neither the root nor
the frontend dependency tree (`src/frontend/node_modules` is a symlink to the root `node_modules`).
ESLint 10 loads the nested config for any run that reaches `src/frontend`, so the documented
`npm run lint` gate cannot run. Scoped runs outside `src/frontend` still work, for example
`npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored`.

## Suggested fix

Add `angular-eslint` (matching the installed `@angular/*` major) to the dev dependencies that own
`src/frontend/eslint.config.mjs`, or drop the nested config's Angular rules. Verify with
`npm run lint` exiting on lint findings rather than on a module error.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
