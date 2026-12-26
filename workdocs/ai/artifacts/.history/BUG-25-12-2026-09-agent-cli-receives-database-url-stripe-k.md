---
author: claude/neutron-1m
session: 1e16e4bf-935a-4694-a2fc-08f3956cf5be
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "wontfix"
---

# BUG: treating the agent CLI as a model command — the CLI receives `DATABASE_URL`, `STRIPE_KEY` and `DB_PASS`

- Found during: round-2 review of `BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (child process environment audit, command-environment round 2)
- Severity: medium-high (the CLI process that answers the model's conversation receives variables of the server that are neither harness configuration nor provider keys)
- Status: open

## Symptom

The agent CLI started by the providers plugin (`plugins/providers/src/cli/backend/processes.ts:81-89`) receives the environment built by `inheritedEnvironment(process.env, llm)` (`plugins/providers/src/cli/backend/CliService.ts:375`, `plugins/providers/src/cli/backend/environment.ts:27-45`). That function drops the harness's own variables (`X__Y`, `HARNESS_*`, `ENCRYPTION_KEY`) and the model providers' keys (by name and by matching value), and keeps every other variable on purpose: `DATABASE_URL`, `STRIPE_KEY`, `DB_PASS`, `REDIS_URL` and any other server variable of the host reach the CLI and everything it starts.

**Owner decision recorded here:** keeping the user's own tokens (`GH_TOKEN`, `NPM_TOKEN`, and similar) in the CLI environment is deliberate — `git` and `npm` inside the CLI use them. The leak is that the same rule also forwards non-token server variables such as `DATABASE_URL`, `STRIPE_KEY` and `DB_PASS`; changing that is a question for the owner.

## Cause

1. `plugins/providers/src/cli/backend/CliService.ts:375`: `inherited: inheritedEnvironment(process.env, this.dependencies.llm)`.
2. `plugins/providers/src/cli/backend/environment.ts:27-45`: only harness variables and provider keys are removed; every other server name is kept.
3. `plugins/providers/src/cli/backend/processes.ts:81-89`: `spawn(command, args, { cwd, env: request.env, ... })` passes that map as the complete environment of the CLI.

## Suggested fix

Needs the owner's decision on which variables the CLI must keep (the user's tokens today, by name or by an explicit list) while withholding the rest of the server environment. Whatever list the owner chooses, build it through one builder (the core `childEnvironment()` allowlist plus the explicit token names, or an `isolatedEnvironment`-style map over a chosen environment) instead of inheriting `process.env` minus a denylist. Test with fake `DATABASE_URL`, `STRIPE_KEY`, `DB_PASS` and a user token in the server environment, a fake CLI that prints its environment, and the CLI turn; the token must be seen, the three server variables must not.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**

## Decision of the owner

2026-12-24: the product is never worse than the competition. The reference starts its agent CLIs with the whole environment of the server, so nothing changes here.
