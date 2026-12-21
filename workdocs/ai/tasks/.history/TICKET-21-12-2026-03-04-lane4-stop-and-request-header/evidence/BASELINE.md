# Baseline gates — lane4 (tickets 03 and 04)

Base commit: `cf7d325230df8f697295a87bbe5ed4c188410364`
(worktree `/home/demerson/development/pdm/harness/.claude/worktrees/genui`,
branch `task/genui-2f58d598`, 2026-12-21 planner run; another lane committed
`1ef94a4`/`cf7d325` while this planner ran, so the task starts from that HEAD).

## Scoped tests at base — PASS

Command:

```
NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" \
  npx jest --runInBand --testPathPatterns="tests/(unit/core/(session/projections|session/rewind|llm/(token-meter|mock-service))|integration/(core/(agent-loop|tool-deadline|workspace/activity-http|ai-fallback-429|ai-provider-transcript-shape|agent/per-request-credential-scope)|server/session-http-routes))\.test\.ts$"
```

Result: `Test Suites: 11 passed, 11 total` / `Tests: 49 passed, 49 total`.
Suites: `integration/core/agent-loop`, `integration/core/agent/per-request-credential-scope`,
`integration/core/ai-fallback-429`, `integration/core/ai-provider-transcript-shape`,
`integration/core/tool-deadline`, `integration/core/workspace/activity-http`,
`integration/server/session-http-routes`, `unit/core/llm/mock-service`,
`unit/core/llm/token-meter`, `unit/core/session/projections`,
`unit/core/session/rewind`.

Additional unit gate for the redaction helper touched by ticket 04:
`npx jest --runInBand tests/unit/core/llm/redaction-security.test.ts` -> `1
passed`, `10 tests passed`.

## Transport suite at base — PRE-EXISTING FAILURE

`tests/integration/frontend/harness-agent-chat-transport.test.ts` does not run
under the base `jest.config.cjs`:

```
Cannot find module '@harness/ui' from 'src/frontend/src/app/transport/harness-agent-chat.transport.ts'
```

`jest.config.cjs` has no `@harness/*` moduleNameMapper entries (only
`src/frontend/tsconfig.json` maps those aliases). With a temporary jest config
adding the five tsconfig aliases (`@harness/ui`, `@harness/files`,
`@harness/slots`, `@harness/gen-ui`, `@harness/agent`) the suite runs:
`Tests: 1 failed, 5 passed, 6 total`. STEP 3 (cancel) passes at base; STEP 4
fails pre-existing:

```
Expected no terminal is invented for a closed stream to be 0 and received 1
```

STEP 4 is outside this task's scope: `HarnessAgentChatTransport.streamClosed`
folds `failureEnvelope(error.message)` through `consume`, whose
`isGraphRunTerminalEventType` check treats it as terminal even though the
caller passed `terminal: null`. Do not fix STEP 4 here; record it in `REPORT.md`
and keep it visible to the reviewer as a known base failure. Adding the
`@harness/*` moduleNameMapper entries to `jest.config.cjs` is part of this task
so the updated transport STEP 3 can run.

`BUG-21-12-2026-10` already lists `frontend/harness-agent-chat-transport` as a
failing suite at base, attributing it to unbuilt plugin workspaces; the actual
error here is the missing alias mapping (and then STEP 4).

## Typecheck at base

- `npx tsc -p tsconfig.json --noEmit` -> exit 0.
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> exit 2 with
  345 errors, all `error TS6059` (`File ... is not under 'rootDir'
  '.../src/frontend'`). Pre-existing at base; no other error code. When
  reviewing frontend changes, ignore TS6059 and check for any other error:
  `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1) | grep "error TS" | grep -v TS6059`.

## Lint at base

`npx eslint src/core/agent/AgentLoopService.ts src/core/tools/ToolRegistry.ts
src/core/tools/Tool.ts src/server/services/SessionsApiService.ts
src/server/controllers/sessions.controller.ts
src/frontend/src/app/services/harness-api.client.ts
src/frontend/src/app/transport/harness-agent-chat.transport.ts
src/core/llm/redaction.ts` -> `ESLint: No issues found` (exit 0).

## Full suite

Not measured by the planner. Per the flow's Gates rule (shared code with
consumers outside the task), the implementer runs `npm run test:integration`
once at the final head, detached, log in a scratch file, and records the result
and time in `REPORT.md`. The base has known failing suites (see
`BUG-21-12-2026-10`); the rule is no new failure caused by this delivery.

## Delivery hygiene

- `src/frontend/src/environments/environment.ts` is modified in the working
  tree at base (generated `patch-env` output). Never commit it or any other
  lane's file; commit only explicit task paths with `git commit -- <paths>`.
- Other lanes commit concurrently on the same branch; the base commit of this
  task is `cf7d325230df8f697295a87bbe5ed4c188410364` and its diff is scoped to
  the task's `## Files to change` paths plus any flagged path in `REPORT.md`.
