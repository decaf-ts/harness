---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "fixed"
resolution_note: "22ff705c 8fcb3fe1 60818e5b 2be1e294 63ec2de4 d5ce50d0 f917a224 e766f065 27fc8bfa 78331a19, reviewed"
---

# BUG: background jobs receive the environment of the server

- Date: 24-12-2026
- Found during: security review of commit `f35435f0` (secret answers), claim of its author confirmed in the code and by a run
- Severity: high (an accidental `env` in a job shows the keys of the server to the model and stores them in the session log)
- Status: open

## Symptom

A command started with `job_create` sees every variable of the server process, provider keys included. The same command
started with `shell` does not. The job tool builds a small environment from an allowlist, but that filter has no effect.

The output of a job is only scrubbed for the variables `HARNESS_SECRET_<n>` of its session. A server key printed by a job
goes in clear to the job output, to `tool/result` in the session log and to the model.

## Cause

1. `src/backend/core/tools/builtin/job.tool.ts:318-321` passes `scrubbedEnvironment(DEFAULT_SHELL_ENV_ALLOWLIST)` (plus the
   secret answers of the session) as `env`.
2. `src/backend/core/tools/builtin/job.service.ts:243` gives that input to `createCommandSpec` of `@decaf-ts/integrations`.
3. `node_modules/@decaf-ts/integrations/lib/cjs/jobs/command.cjs:83` (version 1.8.1) starts the process with
   `env: input.env ? { ...process.env, ...input.env } : process.env`. The given environment is added to the one of the
   server, it does not replace it.

`src/backend/server/controllers/jobs.controller.ts:53` (`POST /jobs`) has the same defect.

`shell` is not affected (it calls `spawn` itself). `bash_persistent` and `pty` are not affected: the PTY of the same package
starts from an allowlist (`lib/cjs/pty/session.cjs:52-60`).

## How to reproduce (fake values)

1. Start the server, or a test process, with `FAKE_PROVIDER_API_KEY=fake-server-key-1` in its environment.
2. Run `shell` with `["node", "-e", "console.log('key='+process.env.FAKE_PROVIDER_API_KEY)"]`. Result: `key=undefined`.
3. Run `job_create` with the same `argv`, then `job_output` with `wait: true`. Result: `key=fake-server-key-1`.
   Expected: `key=undefined`.

Reproduced on 24-12-2026 over the code of commit `b395781d`, with the real tools and `ToolRegistry`, without a sandbox runner.
Not run under the sandbox runner.

## Suggested fix

- In the harness, once for both callers: in `HarnessJobService.createCommandJob`, name every variable of `process.env` that
  the caller did not give, with the value `undefined`. `spawn` of Node leaves out a variable whose value is `undefined`:

  ```ts
  const env = {
    ...Object.fromEntries(Object.keys(process.env).map((name) => [name, undefined])),
    ...input.env,
  };
  ```

  A caller that gives no `env` must also get the allowlist, never the whole environment.
- In `@decaf-ts/integrations`: treat a given `env` as the whole environment, as the PTY does, or add an option for it. This
  changes the behaviour of other users of the package, so it is a decision of the owner.
- Test: the three steps above, with the real packaged runner, for `job_create` and for `POST /jobs`. A stand-in for the job
  module does not find this defect.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
