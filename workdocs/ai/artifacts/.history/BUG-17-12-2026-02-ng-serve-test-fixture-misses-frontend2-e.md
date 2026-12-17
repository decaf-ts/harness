---
author: claude-code/DeepSeek-V4.1-Flash-2
session: e25bd6b7-d066-4a61-94fe-f03eb9f67137
date: 2026-12-17
---

# BUG: `ng-serve` test fixture misses the `frontend2` environments directory

## Context

Found on 2026-12-17 while measuring the baseline of `tests/unit/bin/ng-serve.test.ts` for the CORS origin fix (branch `refactoring`, commit `079985d`). Out of scope for that task; the failure already exists at the base commit.

## Symptom and evidence

At commit `079985d`, running the suite:

```
NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts"
```

gives 15 passed and 1 failed:

```
● ng-serve.mjs › feeds a moved API port to the frontend patch
    expect(received).toBe(expected) // Object.is equality
    Expected: 0
    Received: 1
      505 |     const result = runServe(project);
    > 507 |     expect(result.status).toBe(0);
      at Object.<anonymous> (tests/unit/bin/ng-serve.test.ts:507:27)
```

Cause: `prepareProject` (`tests/unit/bin/ng-serve.test.ts:115-140`) creates only `src/frontend/src/environments` in the temp repository. That test runs `runServe(project)` without `--no-patch`, so `bin/ng-serve.mjs` calls `patchEnv(envFile, ...)`, and `patch-env.mjs` writes `environment.ts` for both `frontend` and `frontend2` (`bin/patch-env.mjs:20-22`). The `frontend2` path does not exist in the temp repo, `writeFileSync` throws `ENOENT`, and the launcher exits 1.

## Suggested fix / starting point

Create `src/frontend2/src/environments` alongside `src/frontend/src/environments` in `tests/unit/bin/ng-serve.test.ts` `prepareProject` (line 117), or derive the directories from `bin/patch-env.mjs`'s output list so the fixture cannot drift again.

---

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
