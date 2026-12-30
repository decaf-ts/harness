---
author: claude/neutron-1m
session: 1e16e4bf-935a-4694-a2fc-08f3956cf5be
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: the office sandbox passes the whole server environment to the document program

- Found during: round-2 review of `BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (child process environment audit, command-environment round 2)
- Severity: high (a program that opens and converts documents given by the model receives the provider keys, `DATABASE_URL` and every other variable of the server)
- Status: open

## Symptom

`ProcessOfficeSandboxRunner.run` starts the office engine (LibreOffice by default) through the `@decaf-ts/integrations` `ProcessManager` with `env: this.env`. The plugin bundle builds the runner without `env` (`plugins/office/src/backend/bundle.ts:80-90`), so `this.env` is always `undefined`. `ProcessManager` then spawns with `spec.env ? { ...process.env, ...spec.env } : process.env` (`node_modules/@decaf-ts/integrations/lib/cjs/process/ProcessManager.cjs:108`): the engine gets the complete server environment.

The office tools (`office_convert`, `office_recalculate`) run the engine on documents supplied by the model, so the model chooses the input bytes and the output program reads the server keys and can print them into the engine output or into the produced document. Reproduced with a fake provider key in the server environment: the started program sees it.

## Cause

1. `plugins/office/src/backend/services/OfficeSandbox.ts:190`: `const manager = new integrations.ProcessManager();`
2. `plugins/office/src/backend/services/OfficeSandbox.ts:193-203`: `manager.run({ argv, owner: "harness-office", cwd: scratch, env: this.env, ... })`.
3. `plugins/office/src/backend/services/OfficeSandbox.ts:166`: `this.env = options.env`; the bundle (`plugins/office/src/backend/bundle.ts:80-90`) never passes `env`, so it is `undefined`.
4. `ProcessManager.cjs:108`: no `env` (or a partial one) means the whole `process.env` is inherited.

## Suggested fix

Give the engine a whole environment built from the core builder: `env: isolatedEnvironment()` of `src/backend/core/tools/childEnvironment.ts` (the shell allowlist; every other server name `undefined`, which `spawn` drops), plus the explicit variables the engine needs, if any. The office plugin package cannot import core by value; it receives the builder in the plugin context, `ctx.commandEnvironment.isolatedEnvironment` (capability `services`, which the manifest of the office plugin already declares; the builder is no longer in `ctx.llmCore`). With entries of its own: `isolatedEnvironment(childEnvironment({ ... }))`. `childEnvironment()` alone does not close it, because `ProcessManager` spreads what it gets over `process.env`. Then drop the entry from `ACCEPTED` in `tests/unit/structure/child-environment.test.ts`. Do not use the name filter of the terminal plugin.

Test: a fake `FAKE_PROVIDER_API_KEY` and `DATABASE_URL` in the server environment, a fake engine executable that prints its environment, and an `office_convert` call; the printed environment must have `PATH` and `HOME` and neither fake variable.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
