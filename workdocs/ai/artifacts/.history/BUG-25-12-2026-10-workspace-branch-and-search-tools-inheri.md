---
author: claude/neutron-1m
session: 1e16e4bf-935a-4694-a2fc-08f3956cf5be
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: workspace branch and file search processes inherit the server environment

- Found during: round-2 review of `BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (child process environment audit, command-environment round 2)
- Severity: low (fixed harness commands that read a branch or search files; the model does not control their argv, but they receive the provider keys and `DATABASE_URL` in their process environment)
- Status: open

## Symptom

Three more places start a process with the whole `process.env` of the server:

1. `src/backend/core/workspace/WorkspaceRegistry.ts:964-974` (`branch`) lazily loads `@decaf-ts/integrations/devops/git` and constructs `GitService({ cwd: root })` with no `env`.
2. `src/backend/core/devops/BranchCoordinator.ts:218-233` constructs `GitService({ cwd: repoPath, gitBinary, env: request.env, timeoutMs })`; `request.env` is a partial override map or absent.
3. `src/backend/core/tools/builtin/glob.shared.ts:110-136` loads the packaged `RipgrepSearch` backend (`createRipgrepSearch` / `new RipgrepSearch()`), used by the workspace file search tools (`glob` and `grep` arguments of the file search backend).

## Cause

1. `node_modules/@decaf-ts/integrations/lib/cjs/devops/git/GitService.cjs:54` starts git with `env: { ...process.env, ...(this.config.env ?? {}) }`. A missing or partial config `env` therefore keeps every other server variable.
2. `node_modules/@decaf-ts/integrations/lib/cjs/fs/search/RipgrepSearch.cjs:163-171` calls `runManagedProcess({ argv: [binary, ...argv], cwd, ... })` with no `env`. `ProcessManager.cjs:108` uses `spec.env ? { ...process.env, ...spec.env } : process.env`, so ripgrep inherits the complete server environment.
3. `WorkspaceRegistry.ts:964-974`, `BranchCoordinator.ts:218-233` and `glob.shared.ts:110-136` pass no whole isolated environment (or no builder-derived one) in either case.

## Suggested fix

- `WorkspaceRegistry.branch`: pass `isolatedEnvironment()` (the allowlist, every other server variable `undefined`) as the `GitService` config `env`. `childEnvironment()` does not work here: `GitService` spreads `process.env` under the config `env`, so every name missing from it comes back.
- `BranchCoordinator`: build the config `env` as `isolatedEnvironment(childEnvironment(request.env))` (the allowlist plus the caller overrides, then every other server variable `undefined`) instead of passing the partial map.
- `glob.shared.ts`: give the search backend an environment through the packaged seam; if `RipgrepSearch` accepts no `env` today, file that gap in `@decaf-ts/integrations` and until then pass one through a wrapper/launcher that clears the environment (same dependency as `BUG-25-12-2026-04`).

Verify with a fake provider key and `DATABASE_URL` in the server environment, a fake `git`/`rg` binary that prints its environment, and a branch read plus a file search; neither fake variable must appear, while `PATH` and `HOME` do.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
