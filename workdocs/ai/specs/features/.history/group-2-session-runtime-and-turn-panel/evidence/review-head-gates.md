# Review head — gates and regression-test checks

Date: 2026-12-21. Head `5d05518fc366b0b6eef73821088845619f842f96`, base
`cf7d325230df8f697295a87bbe5ed4c188410364`, worktree
`/home/demerson/development/pdm/harness/.claude/worktrees/genui` (branch
`task/genui-2f58d598`). Heavy commands run one at a time, foreground.

## Gates rerun at head

| Gate | Command | Result |
| --- | --- | --- |
| Build | `npm run build` | exit 0 (`Scripts built successfully.`); generated `src/frontend/src/environments/environment.ts` rewritten, left uncommitted |
| Scoped unit/integration (8 suites) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/agent/request-snapshot.test.ts tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-turns.test.ts tests/unit/core/llm/redaction-security.test.ts tests/integration/core/agent-loop.test.ts tests/integration/core/tool-cancel.test.ts tests/integration/server/session-turn-cancel.test.ts tests/integration/server/session-request-header.test.ts --verbose --runInBand` | `Test Suites: 8 passed, 8 total`; `Tests: 45 passed, 45 total` |
| 11-suite baseline consumer list | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" npx jest --runInBand --testPathPatterns="tests/(unit/core/(session/projections\|session/rewind\|llm/(token-meter\|mock-service))\|integration/(core/(agent-loop\|tool-deadline\|workspace/activity-http\|ai-fallback-429\|ai-provider-transcript-shape\|agent/per-request-credential-scope)\|server/session-http-routes))\.test\.ts$"` | `Test Suites: 11 passed, 11 total`; `Tests: 50 passed, 50 total` |
| Transport suite (full) | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/frontend/harness-agent-chat-transport.test.ts --runInBand --verbose` | `Tests: 1 failed, 5 passed, 6 total`; the failure is STEP 4, the known base failure `Expected no terminal is invented for a closed stream to be 0 and received 1` |
| Transport STEP 3 | same with `-t "STEP 3"` | `Tests: 5 skipped, 1 passed, 6 total` (`STEP 3 - Stop calls the server cancel endpoint before settling the local terminal`) |
| Typecheck library/server | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck non-TS6059 | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1) \| grep 'error TS' \| grep -vc TS6059` | `0` |
| Scoped lint | `npx eslint src/core/agent src/core/tools src/core/llm src/server/controllers/sessions.controller.ts src/server/services/SessionsApiService.ts src/shared/session src/frontend/src/app/services/harness-api.client.ts src/frontend/src/app/transport/harness-agent-chat.transport.ts tests/integration/core/tool-cancel.test.ts tests/integration/server/session-turn-cancel.test.ts tests/integration/server/session-request-header.test.ts tests/unit/core/agent/request-snapshot.test.ts tests/unit/core/session/projection-turns.test.ts --no-warn-ignored` | `ESLint: No issues found` |

## Regression-test commits checked at their test commits (git archive copy, node_modules linked)

| Test commit | Command (in archive) | Output | Required |
| --- | --- | --- | --- |
| `24582d4` test(session) | `npx jest tests/integration/core/tool-cancel.test.ts tests/integration/server/session-turn-cancel.test.ts tests/integration/frontend/harness-agent-chat-transport.test.ts --runInBand` | `Test Suites: 3 failed`; tool-cancel 3 failed; session-turn-cancel 2 failed + 1 passed (404 case passes trivially because the missing route is also 404); transport `Cannot find module '@harness/ui'` | fail before implementation: met at suite level |
| `9e8c725` test(agent) | `npx jest tests/integration/core/agent-loop.test.ts tests/unit/core/llm/redaction-security.test.ts --runInBand` | `Test Suites: 2 failed`; 2 tests failed (`records one request/header before each provider call...`, `scrubSensitivePatterns scrubs patterns without clamping`) | fail before implementation: met |
| `9e8c725` test(agent) | `npx jest tests/unit/core/agent/request-snapshot.test.ts tests/integration/server/session-request-header.test.ts --runInBand` | `Test Suites: 2 failed`; request-snapshot `Cannot find module '../../../../src/core/agent/requestSnapshot'`; session-request-header 1 failed | fail before implementation: met |
| `9e8c725` test(agent) | `npx jest tests/unit/core/session/projections.test.ts --runInBand` | `Test Suites: 1 passed`; `Tests: 11 passed, 11 total`, including `✓ applies a request/header payload and prices header.tools` | **NOT met**: the new case passes before implementation (refusing finding) |
| `fb57856` test(session) | `npx jest tests/unit/core/session/projection-turns.test.ts --runInBand` | `Tests: 1 failed, 5 passed, 6 total` (`projectSessionTurns emits a request entry for a request/header event` failed) | fail before implementation: met |

## Probes at head

Request snapshot byte-cap probe (`node` importing `lib/esm/core/agent/requestSnapshot.js`,
`extra` with ten 4000-char fields):

```text
max: 32768, bytes: 40164, overCap: true, truncated: false, omittedMessages: 0
with one message: max: 32768, bytes: 40201, overCap: true, truncated: true, omittedMessages: 1, messagesLeft: 0
```

## Full integration suite

Not re-run by the reviewer (the implementer's detached run was cut off at the
flow's 15-minute gate: 171 PASS / 21 FAIL suite lines, failing suites matching
the unbuilt-plugin list in `BUG-21-12-2026-10`; every scoped/changed-path suite
passes at head). The two-step change pre-commit runs in the archive copies used
`node_modules` linked from the worktree and produced no repo changes.
