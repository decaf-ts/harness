---
author: claude-code/DeepSeek-V4.1-Flash-2
session: e25bd6b7-d066-4a61-94fe-f03eb9f67137
date: 2026-12-17
---

# BUG: structure test walks `node_modules` under `src/frontend2`

## Context

Found on 2026-12-17 while measuring the consumer gate `tests/unit/structure/src-boundaries.structure.test.ts` for the CORS origin fix (branch `refactoring`, commit `079985d`). Out of scope for that task; the failure already exists at the base commit.

## Symptom and evidence

At commit `079985d`, with dependencies installed under `src/frontend2/node_modules` (git-ignored by `src/frontend2/.gitignore`):

```
NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"
```

gives 15 passed and 1 failed:

```
● src-boundaries structure › C25 src contains no test or spec files outside the Angular app
    expect(received).toEqual(expected) // deep equality
    - Expected  - 1
    + Received  + 523
    - Array []
    + Array [
    +   "src/frontend2/node_modules/@angular/cli/node_modules/zod/src/v3/tests/all-errors.test.ts",
    +   ...
```

`walk()` (`tests/unit/structure/src-boundaries.structure.test.ts:52-63`) recurses into every directory under `src` without skipping `node_modules`, and C25's filter (lines 203-209) excludes only the `src/frontend/` prefix, not `src/frontend2/`. Any checkout with `src/frontend2` dependencies installed fails the test.

## Suggested fix / starting point

Skip `node_modules` entries inside `walk()` (`tests/unit/structure/src-boundaries.structure.test.ts:55-57`) so ignored dependency trees are never scanned; check whether C25 should also exclude the `src/frontend2/` Angular app tree for consistency with `src/frontend/`.

---

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
