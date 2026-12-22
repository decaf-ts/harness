---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The tokens-css guard fails when dist/client2 has not been built

## Context

Found on 2026-12-21 while reviewing BUG-21-12-2026-19. It is not caused by that change.

## Symptom

`[C1]` and `[C10]` of `tests/unit/frontend/harness-ui/tokens-css.test.ts` fail with:

```
ENOENT: no such file or directory, open '<repo>/dist/client2/browser/styles.css'
```

Reproduce: with no `dist/client2`, run
`NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts`.
After `cd src/frontend && npx ng build harness-client`, the same tests pass.

## Cause

The two tests read the compiled stylesheet (`COMPILED_CSS_REL`, line 11), but nothing in the test or
its Jest run builds it. `dist/` is ignored by Git, so a clean checkout, or a checkout whose `dist` was
cleaned, always fails. This also explains why BUG-21-12-2026-19 saw C1 and C10 fail only in a
temporary worktree. A stale build makes the tests check old CSS without a warning.

## Where to start

Decide between building the client before this suite, or moving the two compiled-CSS checks to a gate
that runs after the build. A silent skip would hide a real regression.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
