---
author: claude/neutron-1m
session: 6d096819
date: 2026-12-25
---

# TICKET: `@decaf-ts/integrations` `createCommandSpec` should treat a given environment as the whole environment

Found on 2026-12-25 while implementing the fix for
`workdocs/ai/artifacts/BUG-24-12-2026-15-background-jobs-receive-the-environment.md`.

## What is missing

Installed `@decaf-ts/integrations` 1.8.1, `jobs/command` (`lib/cjs/jobs/command.cjs:83`), starts a
command job with:

```js
env: input.env ? { ...process.env, ...input.env } : process.env
```

The environment the caller gives is added to the one of the server, it does not replace it. A caller
that wants a closed environment must name every variable it does not want with the value `undefined`
so `spawn` leaves it out. The packaged PTY (`pty/session.cjs`) already treats the explicit entries as
additions over its own allowlist, never over `process.env`.

## What stands in its place

`HarnessJobService.createCommandJob` (`src/backend/core/tools/builtin/job.service.ts`) builds the
environment with `isolatedEnvironment()` from `src/backend/core/tools/childEnvironment.ts`: every
name of `process.env` the caller did not give is set to `undefined`, and a caller that gives no
environment gets the shell allowlist instead of the whole server environment. The harness side is
fixed; the package still merges over `process.env` for every other user.

## Starting point

Treat a given `input.env` as the whole environment, as the PTY does, or add an option for it. This
changes the behaviour of other users of the package, so it is a decision of the owner. Then remove the
`undefined` filling from `isolatedEnvironment()` (keep `childEnvironment()` as the default when no
environment is given) and re-run `tests/integration/jobs/job-lifecycle.test.ts` and
`tests/integration/core/tools/command-environment.test.ts`.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
