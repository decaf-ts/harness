# Hooks parity checks

Build: npx tsc -p tsconfig.json --noEmit; cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0; npx eslint plugins/hooks/src plugins/webhook/src src/core/agent/AgentLoopService.ts src/ui/harness/settings
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/hooks tests/unit/plugins/webhook tests/unit/core/agent/turn-stop-decision.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/plugins/hooks tests/integration/plugins/webhook --runInBand --verbose
Run fe: npm run test:frontend -- 'src/ui/harness/settings/harness-hooks-settings/harness-hooks-settings.component.spec.ts' 'src/ui/harness/settings/harness-webhook-settings/harness-webhook-settings.component.spec.ts'
Plan: workdocs/ai/specs/features/hooks-parity/plan.md

35 checks in 5 slices · 7 one-way doors · 7 open, of which 0 block

## Checks

### S1 - Hook protocol core

**C1** - A settings object with `hooks` and the bare event map parse to equal groups; `Notification` yields no group and no error; `http`, `mcp_tool`, `prompt`, `agent` handlers are skipped and counted (AC 1)
Proof: run unit | ✓ C1 parseHookConfig accepts both shapes and skips non-command handlers

**C2** - `claude-code`: `Edit|Write` matches `Write` not `WriteFile`; `mcp__.*` matches `mcp__x__y`; absent, `""`, `"*"` match all; `codex` treats every pattern as unanchored regex; `[` is a non-match with a warning (AC 2)
Proof: run unit | ✓ C2 matcher modes and invalid regex

**C3** - Exit 2 decodes to `block` with trimmed stderr; exit 0 JSON reads decision, reason, continue, permissionDecision, permissionDecisionReason, additionalContext; exit 0 non-JSON is `none`; exit 1, spawn failure and timeout are non-blocking `none` (AC 3)
Proof: run unit | ✓ C3 decodeHookOutput exit codes and JSON fields

**C4** - Merge: `deny` beats `ask` beats `allow`; first `continue: false` sticks; contexts join in order with `\n`; hooks run serially in config order (AC 4)
Proof: run unit | ✓ C4 mergeHookOutputs precedence and order

**C5** - `hook/invoked` precedes spawn and `hook/result` follows with the same `handlerId`; stderr summary capped at 500 by default; `SessionStart` appends no `hook/*` (AC 5)
Proof: run integration | ✓ C5 hook events pair by handlerId inside the turn

**C6** - `${CLAUDE_PROJECT_DIR}` and `${CLAUDE_PLUGIN_ROOT}` are replaced single-quoted; a cwd containing `'` stays one argument (AC 6)
Proof: run unit | ✓ C6 substituteCommand quotes substituted paths

**C7** - A `tool_input.command` of `"; rm -rf ~"` reaches the hook only as stdin JSON; the command string the shell sees is byte-equal to the configured one after substitution (AC 7)
Proof: run integration | ✓ C7 event data never enters the command string

### S2 - Event bridges

**C8** - `SessionStart` runs detached with the documented payload and its `additionalContext` appears as a developer message in the next request (AC 8)
Proof: run integration | ✓ C8 SessionStart context reaches the next request

**C9** - `UserPromptSubmit` exit 2 ends the turn before any LLM call with the reason as a system notice; JSON `additionalContext` is in that request (AC 9)
Proof: run integration | ✓ C9 UserPromptSubmit blocks and adds context

**C10** - `PreToolUse` on `Bash`: exit 2 or `deny` returns the reason as the tool error the model sees and the tool does not run; `ask` opens an approval with the reason; `allow` still goes through the guard mode; a non-matching matcher runs nothing (AC 10)
Proof: run integration | ✓ C10 PreToolUse deny ask and allow

**C11** - `PostToolUse` `block` appends the reason to the tool result; `additionalContext` reaches the next request; `tool_response` is text (AC 11)
Proof: run integration | ✓ C11 PostToolUse block and context

**C12** - `Stop` `block` forces one more step with the reason and `stop_hook_active: true`; an always-blocking hook stops after 3 continuations with a warning; with no listener the loop behaves as before (AC 12)
Proof: run unit | ✓ C12 turn-stop-decision continues and caps
Proof: run integration | ✓ C12 Stop hook forces continuation up to the cap

**C13** - `SubagentStart` context reaches a live child and `SubagentStop` is observe-only in `claude-code`; the `codex` dialect registers neither (AC 13)
Proof: run integration | ✓ C13 subagent events per dialect

**C14** - `updatedInput`, `systemMessage` and `continue: false` are recorded in `hook/result` with a warning and change nothing else (AC 14)
Proof: run integration | ✓ C14 unsupported outputs are recorded only

**C15** - Appending `command/run` and `command/done` spawns no hook (AC 15)
Proof: run integration | ✓ C15 command events run no hook

### S3 - Hooks settings

**C16** - `/settings/hooks` shows the `Hooks` section with every field and the defaults off, 600, 500, 3, empty, empty, empty (AC 16)
Proof: run fe | ✓ C16 hooks settings render fields with defaults

**C17** - A fresh config lists the user and project `.claude/settings.json` sources, and with hooks off neither runs (AC 17)
Proof: run integration | ✓ C17 default sources are listed and inert

**C18** - `Add source` then `Save` posts the plugin config and reloads `GET /hooks/sources`; `Remove` asks `Remove this hook source?` and removes the row (AC 18)
Proof: run fe | ✓ C18 add save and remove a hook source

**C19** - Timeout 0, 601 and 1.5; stderr cap 99 and 10001; continuations 11; passthrough `lower` and `OPENAI_API_KEY`; a relative path: each disables `Save` with a message and returns 400 from the server; 1, 600, 100, 10000, 10 and `MY_VAR` are accepted (AC 19)
Proof: run fe | ✓ C19 invalid hooks settings disable save
Proof: run integration | ✓ C19 invalid hooks config returns 400

**C20** - An untrusted project source shows its commands and `Trust this file`; trusting with the current sha256 returns 200 and its hooks run; a stale sha256 returns 400 (AC 20)
Proof: run fe | ✓ C20 untrusted source shows commands and trust button
Proof: run integration | ✓ C20 trust binds to the file sha256

**C21** - Editing a trusted project file makes it `Untrusted` and its hooks stop running (AC 21)
Proof: run integration | ✓ C21 a changed project file loses trust

**C22** - A saved setting and an edited source file apply at the next hook point with no restart (AC 22)
Proof: run integration | ✓ C22 settings and sources reload without restart

**C23** - Empty list shows `No hook sources. Add a Claude Code or Codex hooks file.`; pending shows loading; a failed load shows an error banner with `Retry` (AC 23)
Proof: run fe | ✓ C23 hooks settings empty loading and error states

**C24** - The hooks settings section in light and dark matches the existing Settings sections (settings card, form fields, badges) at 1280x800 and 390x844 (AC 16, 20, 23)
Proof: walk - open `/settings/hooks` with one loaded, one untrusted and one invalid source; screenshot light and dark at both widths; compare against `/settings/terminal`

### S4 - Security and bounds

**C25** - With hooks off, a matching `PreToolUse` source spawns no process (AC 24)
Proof: run integration | ✓ C25 disabled hooks spawn nothing

**C26** - A non-local caller gets 403 from `GET /hooks/sources`, `POST /hooks/trust`, `DELETE /hooks/trust` and the hooks plugin config route (AC 25)
Proof: run integration | ✓ C26 hook routes refuse remote callers

**C27** - With `OPENAI_API_KEY` and `HARNESS__LLM__API_KEY` set, a hook running `env` sees neither; `HARNESS_SESSION_ID` and a listed `MY_VAR` are present (AC 26)
Proof: run integration | ✓ C27 hook env is the allowlist

**C28** - A hook sleeping past a 1 s timeout is killed with its process group, `timedOut: true` is recorded and the tool runs (AC 27)
Proof: run integration | ✓ C28 timeout kills the process group and continues

**C29** - 2 MiB of stdout is cut to 1 MiB before decode; `additionalContext` over 10 000 chars is cut to 10 000 (AC 28)
Proof: run unit | ✓ C29 output and context caps

**C30** - With `sandbox-bwrap` enabled, a hook writing outside the workspace fails as the shell tool would (AC 29)
Proof: run integration | ✓ C30 hooks run inside the bwrap sandbox

**C31** - stderr containing `sk-abc1234567890abcdef` is stored as the redaction marker in `hook/result` (AC 30)
Proof: run integration | ✓ C31 hook output is redacted

### S5 - Inbound webhooks

**C32** - A delivery signed with the configured secret returns 202 before the rule settles; signature is checked before JSON parse (a bad signature over invalid JSON gives 401, not 400) (AC 31)
Proof: run integration | ✓ C32 signed github delivery returns 202 first

**C33** - Missing or wrong signature 401; missing delivery or event header 400; array body 400; body over `maxBodyBytes` 413; `text/plain` 415; unset secret env 503; logs contain no secret, signature or body (AC 32)
Proof: run unit | ✓ C33 verifyGithubSignature constant time and header rules
Proof: run integration | ✓ C33 github ingress statuses and silent logs

**C34** - A rule returning a request creates a session whose first `user/message` has `source.kind: 'webhook'` with provider, source, delivery and rule ids; `null` does nothing; a throwing rule does not stop a sibling (AC 33)
Proof: run integration | ✓ C34 webhook rules create sessions and isolate failures

**C35** - `/settings/webhooks` shows the fields with defaults, never shows a secret value, and invalid path or max body disables `Save` and returns 400 (AC 34)
Proof: run fe | ✓ C35 webhook settings render and validate
Proof: run integration | ✓ C35 invalid webhook config returns 400

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /hooks/sources` statuses (2) | 200 C17 · 403 C26 | - |
| `POST /hooks/trust` statuses (4) | 200 C20 · 400 C20 · 404 C20 (unknown source, same test) · 403 C26 | - |
| `DELETE /hooks/trust` statuses (3) | 200 C20 (untrust, same test) · 404 C20 · 403 C26 | - |
| hooks plugin config statuses (3) | 200 C18 · 400 C19 · 403 C26 | - |
| `POST /webhooks/github/<path>` statuses (7) | 202 C32 · 400 C33 · 401 C33 · 404 C33 (disabled) · 413 C33 · 415 C33 · 503 C33 | - |
| one-way doors (7) | 1 hook events C5 · 2 config file shape C1 · 3 trust C20 C21 · 4 stop seam C12 · 5 env C27 · 6 packages C25 C32 · 7 webhook source C34 | - |
| Claude Code events (7) | SessionStart C8 · UserPromptSubmit C9 · PreToolUse C10 · PostToolUse C11 · Stop C12 · SubagentStart C13 · SubagentStop C13 | - |
| Codex events (5) | SessionStart C8 · UserPromptSubmit C9 · PreToolUse C10 · PostToolUse C11 · Stop C12 (each test runs both dialects) | - |
| hook decisions (5) | allow C10 · deny C10 · ask C10 · block C9 C11 C12 · none C3 | - |
| skipped handler types (4) | http C1 · mcp_tool C1 · prompt C1 · agent C1 | - |
| hooks settings fields (8) | enable C16 C25 · sources C17 C18 · timeout C19 · stderr cap C19 · continuations C19 · passthrough C19 C27 · project dir C6 · plugin root C6 | - |
| source statuses (4) | Loaded C20 · Untrusted C20 C21 · Missing C17 · Invalid C24 | - |
| webhook settings fields (6) | enable C35 · source id C35 · path C35 · secret env C35 · max body C35 · rule ids C35 | - |
| bounds (4) | timeout C28 · output size C29 · context size C29 · stop continuations C12 | - |
| startup config: hooks and webhook plugins (2 assemblies) | server bootstrap C25 C32 · test harness C5 | - |

## Swept

- validation: C1, C19, C33, C35
- failure modes: C3, C28, C34 - every hook failure is non-blocking except exit 2
- idempotency: n/a - each hook point is a new run; a redelivered webhook runs rules again, as in dsh
- authorization: C26 (local-only routes), C20/C21 (project trust), C33 (HMAC)
- concurrency: C4 - matching hooks run serially; C8 - SessionStart runs detached and is drained on dispose
- data lifecycle: C5, C31 - `hook/*` are append-only, redacted, never message-projected
- dependency failure: C3, C33 - spawn failure is `none`; unset secret env is 503
- state transitions: C12, C20, C21
- observability: C5 - the paired `hook/invoked`/`hook/result` events are the trace

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none - not built
- **Abandoned:** none
- **Walked:** none - not built
