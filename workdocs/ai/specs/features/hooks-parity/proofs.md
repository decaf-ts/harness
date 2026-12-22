# hooks-parity proofs

**HEAD**: 0ef7687c
**Tree**: dirty - src/ui/agent/components/chat-composer/README.md, src/ui/agent/components/chat-composer/chat-composer.component.spec.ts, src/ui/agent/components/chat-composer/chat-composer.component.ts, src/ui/agent/components/chat-slash-commands/README.md, src/ui/harness/workspaces/harness-workspace-chat/README.md
**Shell**: /bin/sh
**Result**: 63 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ C1 parseHookConfig accepts both shapes and skips non-command handlers` | pass |
| C2 | `run unit / ✓ C2 matcher modes and invalid regex` | pass |
| C3 | `run unit / ✓ C3 decodeHookOutput exit codes and JSON fields` | pass |
| C4 | `run unit / ✓ C4 mergeHookOutputs precedence and order` | pass |
| C5 | `run integration / ✓ C5 hook events pair by handlerId inside the turn` | pass |
| C6 | `run unit / ✓ C6 substituteCommand quotes substituted paths` | pass |
| C7 | `run integration / ✓ C7 event data never enters the command string` | pass |
| C8 | `run integration / ✓ C8 SessionStart context reaches the next request` | pass |
| C9 | `run integration / ✓ C9 UserPromptSubmit blocks and adds context` | pass |
| C10 | `run integration / ✓ C10 PreToolUse deny ask and allow` | pass |
| C11 | `run integration / ✓ C11 PostToolUse block and context` | pass |
| C12 | `run unit / ✓ C12 turn-stop-decision continues and caps` | pass |
| C12 | `run integration / ✓ C12 Stop hook forces continuation up to the cap` | pass |
| C13 | `run integration / ✓ C13 subagent events per dialect` | pass |
| C14 | `run integration / ✓ C14 unsupported outputs are recorded only` | pass |
| C15 | `run integration / ✓ C15 command events run no hook` | pass |
| C16 | `run fe / ✓ C16 hooks settings render fields with defaults` | pass |
| C17 | `run integration / ✓ C17 default sources are listed and inert` | pass |
| C18 | `run fe / ✓ C18 add save and remove a hook source` | pass |
| C19 | `run fe / ✓ C19 invalid hooks settings disable save` | pass |
| C19 | `run integration / ✓ C19 invalid hooks config returns 400` | pass |
| C20 | `run fe / ✓ C20 untrusted source shows commands and trust button` | pass |
| C20 | `run integration / ✓ C20 trust binds to the file sha256` | pass |
| C21 | `run integration / ✓ C21 a changed project file loses trust` | pass |
| C22 | `run integration / ✓ C22 settings and sources reload without restart` | pass |
| C23 | `run fe / ✓ C23 hooks settings empty loading and error states` | pass |
| C24 | `walk - open /settings/hooks with one loaded, one untrusted and one invalid source; screenshot light and dark a` | pass (Walked) |
| C25 | `run integration / ✓ C25 disabled hooks spawn nothing` | pass |
| C26 | `run integration / ✓ C26 hook routes refuse remote callers` | pass |
| C27 | `run integration / ✓ C27 hook env is the allowlist` | pass |
| C28 | `run integration / ✓ C28 timeout kills the process group and continues` | pass |
| C29 | `run unit / ✓ C29 output and context caps` | pass |
| C30 | `run integration / ✓ C30 hooks run inside the bwrap sandbox` | pass |
| C31 | `run integration / ✓ C31 hook output is redacted` | pass |
| C32 | `run integration / ✓ C32 signed github delivery returns 202 first` | pass |
| C33 | `run unit / ✓ C33 verifyGithubSignature constant time and header rules` | pass |
| C33 | `run integration / ✓ C33 github ingress statuses and silent logs` | pass |
| C34 | `run integration / ✓ C34 webhook rules create sessions and isolate failures` | pass |
| C35 | `run fe / ✓ C35 webhook settings render and validate` | pass |
| C35 | `run integration / ✓ C35 invalid webhook config returns 400` | pass |
| C36 | `python3 workdocs/ai/specs/features/hooks-parity/evidence/check_structure.py tree` | pass |
| C37 | `python3 workdocs/ai/specs/features/hooks-parity/evidence/check_structure.py conventions` | pass |
| C38 | `run integration / ✓ C38 a Bash hook runs before the guard allows the shell tool` | pass |
| C38 | `run unit / ✓ C38 Claude tool names map to the harness tools` | pass |
| C39 | `run integration / ✓ C39 the webhook ingress is the only public plugin route` | pass |
| C40 | `run fe / ✓ harness-hooks-settings.component.spec.ts` | pass |
| C40 | `run fe / ✓ harness-webhook-settings.component.spec.ts` | pass |
| C40 | `(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -cE 'harness-(hoo` | pass |
| C41 | `run regression / ✓ gates a managed controller by live state: 404 while disabled, forwards again after enable, ` | pass |
| C41 | `run regression / ✓ 401s a non-reserved plugin route unauthenticated and serves it with the bearer` | pass |
| C41 | `run regression / ✓ stops at maxSteps with a max-tokens turn end and no dangling step` | pass |
| C41 | `run regression / ✓ STEP 7 - guard mode ask allows with an approving handler and denies with a rejecting handle` | pass |
| C41 | `run regression / ✓ allows and denies through the broker and restores the previous handler on dispose` | pass |
| C41 | `run regserver / ✓ executes a tool end-to-end through spawn, bounded output and exit code` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p plugins/hooks/tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p plugins/webhook/tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | pass |
| Build | `npx tsc -p src/frontend/src/app/plugins/tsconfig.browser-app.json --noEmit --rootDir .` | pass |
| Build | `npm --prefix plugins/hooks run build` | pass |
| Build | `npm --prefix plugins/webhook run build` | pass |
| Build | `npx eslint --no-error-on-unmatched-pattern plugins/hooks plugins/webhook src/core/agent/AgentLoopService.ts sr` | pass |

## Output

`Run unit` - exit 0

```

PASS tests/unit/plugins/webhook/settings.test.ts
  webhook settings validation
    ✓ webhook settings defaults match the manifest schema (2 ms)
    ✓ webhook settings validation table (1 ms)

PASS tests/unit/plugins/webhook/signature.test.ts
  webhook signature and headers
    ✓ C33 verifyGithubSignature constant time and header rules (3 ms)

Test Suites: 6 passed, 6 total
Tests:       15 passed, 15 total
Snapshots:   0 total
Time:        1.067 s
Ran all test suites matching tests/unit/plugins/hooks|tests/unit/plugins/webhook|tests/unit/core/agent/turn-stop-decision.test.ts.
```

`Run integration` - exit 0

```
  webhook ingress auth integration
    ✓ C39 the webhook ingress is the only public plugin route (25 ms)

PASS tests/integration/plugins/webhook/webhook.test.ts
  webhook plugin integration
    ✓ C32 signed github delivery returns 202 first (35 ms)
    ✓ C33 github ingress statuses and silent logs (22 ms)
    ✓ C34 webhook rules create sessions and isolate failures (68 ms)
    ✓ C35 invalid webhook config returns 400 (1003 ms)

Test Suites: 7 passed, 7 total
Tests:       27 passed, 27 total
Snapshots:   0 total
Time:        36.273 s
Ran all test suites matching tests/integration/plugins/hooks|tests/integration/plugins/webhook.
```

`Run fe` - exit 0

```
 ✓ |harness-client| ../../plugins/webhook/src/ui/components/harness-webhook-settings/harness-webhook-settings.component.spec.ts > DcfHarnessWebhookSettingsComponent > C35 webhook settings render and validate 161ms
 ✓ |harness-client| ../../plugins/hooks/src/ui/components/harness-hooks-settings/harness-hooks-settings.component.spec.ts > DcfHarnessHooksSettingsComponent > C18 add save and remove a hook source 141ms
 ✓ |harness-client| ../../plugins/hooks/src/ui/components/harness-hooks-settings/harness-hooks-settings.component.spec.ts > DcfHarnessHooksSettingsComponent > C19 invalid hooks settings disable save 75ms
 ✓ |harness-client| ../../plugins/webhook/src/ui/components/harness-webhook-settings/harness-webhook-settings.component.spec.ts > DcfHarnessWebhookSettingsComponent > renders the saved configuration with the plugin off and enables the plugin on save 112ms
 ✓ |harness-client| ../../plugins/webhook/src/ui/components/harness-webhook-settings/harness-webhook-settings.component.spec.ts > DcfHarnessWebhookSettingsComponent > shows loading, error and retry states 107ms
 ✓ |harness-client| ../../plugins/hooks/src/ui/components/harness-hooks-settings/harness-hooks-settings.component.spec.ts > DcfHarnessHooksSettingsComponent > C20 untrusted source shows commands and trust button 111ms
 ✓ |harness-client| ../../plugins/hooks/src/ui/components/harness-hooks-settings/harness-hooks-settings.component.spec.ts > DcfHarnessHooksSettingsComponent > C23 hooks settings empty loading and error states 223ms

 Test Files  4 passed (4)
      Tests  14 passed (14)
   Start at  01:31:32
   Duration  3.07s (transform 2.44s, setup 861ms, import 3.91s, tests 1.06s, environment 1.17s)


vite-runner memory (8 workers): min: 0.6 GB, avg: 2.2 GB, max: 3.7 GB
```

`Run regression` - exit 0

```
    ✓ every package export maps to a source file the plugin compiles (8 ms)
    ✓ the settings model and the environment share the same defaults (2 ms)
    ✓ the frontend configs and Tailwind point at the plugin ui entry (2 ms)
    ✓ the documents describe the plugin-owned terminal ui

PASS tests/unit/structure/ui-specs-run.test.ts
  the default frontend run holds every UI spec
    ✓ matches each spec in the include list of the Angular test target (25 ms)
    ✓ compiles each spec with tsconfig.spec.json (78 ms)

Test Suites: 31 passed, 31 total
Tests:       309 passed, 309 total
Snapshots:   0 total
Time:        8.617 s
Ran all test suites matching tests/unit/core/agent|tests/integration/core/agent-loop.test.ts|tests/unit/core/tools/tool-pipeline.test.ts|tests/unit/core/tools/tool-deadline.test.ts|tests/unit/core/tools/approval-broker.test.ts|tests/unit/plugins/plugin-http-registry.test.ts|tests/unit/plugins/gen-ui|tests/unit/server/rest-auth-guard.test.ts|tests/unit/structure.
```

`Run regserver` - exit 0

```
PASS tests/integration/server/plugin-host-auth-bypass.test.ts
  harness server integration: plugin /host auth (SAA-3590)
    ✓ 401s an unauthenticated plugin route under /host and never returns the handler reply (17 ms)
    ✓ serves the /host plugin route with the configured bearer token (2 ms)
    ✓ 401s an unauthenticated non-reserved plugin route (5 ms)

PASS tests/integration/server/rest-auth-guard-integration.test.ts
  SAA-2867 F-1 integration: REST auth guard protects every non-stream route
    ✓ STEP-1 - GET /plugins and POST /workspaces require the configured bearer token (2291 ms)

Test Suites: 4 passed, 4 total
Tests:       6 passed, 6 total
Snapshots:   0 total
Time:        6.112 s
Ran all test suites matching tests/integration/core/subagent-restart.test.ts|tests/integration/process/subprocess-seam.test.ts|tests/integration/server/rest-auth-guard-integration.test.ts|tests/integration/server/plugin-host-auth-bypass.test.ts.
```

`python3 workdocs/ai/specs/features/hooks-parity/evidence/check_structure.py tree` - exit 0

```
OK
```

`python3 workdocs/ai/specs/features/hooks-parity/evidence/check_structure.py conventions` - exit 0

```
OK
```

`(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -cE 'harness-(hoo` - exit 0

```
(no output)
```
