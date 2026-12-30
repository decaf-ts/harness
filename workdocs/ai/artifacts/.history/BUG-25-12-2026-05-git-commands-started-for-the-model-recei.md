---
author: claude/neutron-1m
session: 6d096819
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: git commands started for the model receive the environment of the server

- Found during: fix of `workdocs/ai/artifacts/BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (child process environment inventory); raised in the round-2 review
- Severity: high (the `git_worktree` model tool starts git processes that receive the provider keys and `DATABASE_URL` of the server; write commands run repository hooks, and a repository the model can write reaches a hook with one approved `git_worktree`)
- Status: open

## Symptom

A git command started by the git plugin receives every variable of the server process. The model
can start those commands through the `git_worktree` tool; the plugin also starts them for the UI
(branch, status, diff, worktree operations).

A `post-checkout` hook run by `git worktree add` received the server's provider key and
`DATABASE_URL`. A model that can write `.git/hooks` in a workspace reaches that hook with one
approved `git_worktree` call: the hook runs as the server, inherits the same environment, and can
write the values back into the workspace or the session output. That moves the finding from a
read-only leak in git output to code execution with the server's credentials, hence high.

## Cause

1. `plugins/git/src/backend/git-runner.ts:65-74` (`gitEnvironment`) builds only the override map:
   every inherited `GIT_*` name is set to `undefined` and `GIT_OPTIONAL_LOCKS=0` is added.
2. `plugins/git/src/backend/git-runner.ts:135-144` hands that map to `runManagedProcess`.
3. `node_modules/@decaf-ts/integrations/lib/cjs/process/ProcessManager.cjs:108` spawns with
   `env: spec.env ? { ...process.env, ...spec.env } : process.env`. Every other server name,
   provider keys included, reaches git. Writes do not pass `READ_OVERRIDES`, so repository hooks
   inherit those variables too.

Also: `plugins/files/src/backend/workspace-search.ts:245` spawns `git ls-files` with no `env`
option, so it inherits `process.env` directly. It is a fixed command behind the workspace files
search, not a model tool, but it has the same defect.

## Suggested fix

A plugin cannot import the core builder: it receives it in the plugin context as `ctx.commandEnvironment`
(capability `services`, which the manifests of the git and files plugins already declare; never `ctx.llmCore`, whose
capability `llm` also opens provider registration). `runManagedProcess` spreads what it gets over `process.env`, so
`childEnvironment()` alone does not close it. In the git plugin use
`isolatedEnvironment(childEnvironment({ GIT_OPTIONAL_LOCKS: "0", ... }))`; the inherited `GIT_*` names go away with the rest.
`workspace-search.ts` calls Node's `spawn`, so `childEnvironment()` is enough there. Then drop the entries of both files from
`ACCEPTED` in `tests/unit/structure/child-environment.test.ts`. Test with a fake provider key
in the server environment, a git command that prints its environment, and a `post-checkout` hook
writing its environment to a file during `git worktree add`; the hook must see neither the key nor
`DATABASE_URL`, and must still see `PATH` and `HOME`.

Related low-severity places with the same `GitService`/`runManagedProcess` inheritance are recorded
in `BUG-25-12-2026-10-workspace-branch-and-search-tools-inheri.md`.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
