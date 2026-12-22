# Hooks parity

**Approved**: 2026-12-21 - user: "commands-parity, hooks-parity, skills-parity e workspace-files-tab-parity pode aprovar"

API scope, same day, asked whether the API part of the approved specs is ours: "as que eu aprovei, sim,
sao coisas novas". Rebased on `1c0ddee` after approval; what the code contradicted is in `REPORT.md`
`## Decision` and in doors 8 to 12. The approved criteria are unchanged.

## Problem

The harness has no user-configured hooks. Today:

- The core has in-process seams a plugin can listen on: `agent/request` (serial rewrite,
  `src/core/agent/AgentLoopService.ts`, `runTurn`), `tools/pre-execute` (bail channel with a
  `ToolGuardDecision`, `src/core/tools/pipeline.ts:18`), `tools/post-execute`
  (`src/core/tools/pipeline.ts:28`) and `agent/turn-stopping` (notify only,
  same method). They take TypeScript code in an enabled plugin. A user
  cannot attach a shell command to any of them.
- A user who already owns a Claude Code `hooks.json` (or a `.claude/settings.json` whose `hooks` key
  holds the config) or a Codex `hooks.json` cannot reuse it. Formatters, lint gates, "block `rm -rf`"
  guards and context injectors must be rewritten as a harness plugin.
- `agent/turn-stopping` cannot ask for another step, so no Stop gate can force continuation.
- There is no inbound webhook. An external event (a GitHub pull request) cannot start a session.
- `PARITY.md` §1 lists `hook/*` as dropped with its upstream area.

The DeepSeek harness (dsh) has five packages under
`/home/demerson/development/saaskit/harness/upstream/packages/experimental/`:

- `hook-protocol`: matcher (`claude-code` literal-or-regex, `codex` unanchored regex), command
  runner through the shell executor (default timeout 600 000 ms), exit-code/JSON codec (exit 2
  blocks with stderr, any other failure is non-blocking), most-restrictive merge
  (`deny > ask > allow`, sticky `continue: false`, context in hook order) and the log-only
  `hook/invoked` / `hook/result` pair inside an open turn.
- `hooks-claude-code`: config `configPath` (required), `pluginRoot`, `projectDir`,
  `defaultTimeoutMs` (600 000), `stderrSummaryMaxChars` (500). Seven events: `SessionStart`,
  `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStart`, `SubagentStop`.
  `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PROJECT_DIR}` substitution; only `type: "command"` runs,
  `http`, `mcp_tool`, `prompt` and `agent` are skipped with a warning.
- `hooks-codex`: the same engine with the `codex` matcher and five events (no subagent events, no
  `ask`).
- `webhook`: `ctx.webhookRuntime` with `register(rule)` and `dispatch(delivery)`; a trusted rule
  returns `null` or one `WebhookSessionRequest` (`workspacePath`, `title`, `prompt`, `agentPreset`,
  `permissionPreset`, optional `model`) that creates a root session.
- `webhook-github`: one exact `POST` route, config `source`, `path`, `secretEnv`, `maxBodyBytes`
  (all required), body bound, `X-Hub-Signature-256` HMAC verified before JSON parse, `202` without
  waiting.

dsh renders no hook screen. Hooks are configured in `cordis.yml` and appear only as their effects:
a denied tool call carries the hook reason (`snapshots/session/hook-cc-pretool-deny`), a blocked
`PostToolUse` carries the feedback (`hook-cc-posttool-block`).

Claude Code (docs fetched 2026-12-21 through Context7, `/websites/code_claude`, page
`code.claude.com/docs/en/hooks`) defines hooks in settings files with layered scopes (user, project,
local, plugin, policy). A command hook gets the event JSON on stdin (`session_id`,
`transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, event fields such as `tool_name`,
`tool_input`, `tool_use_id`). Exit 2 blocks with stderr; exit 0 with JSON stdout gives structured
control (`hookSpecificOutput.permissionDecision: "deny" | "ask" | "allow"` with
`permissionDecisionReason`, `additionalContext`, `decision: "block"` with `reason`).

Who pays: every user who automates guards or context today. The owner request (2026-12-21) asks
for hooks "equal in functionality and appearance" to dsh and working like Claude Code hooks. The
source gives no other evidence.

When this ships, a user enables hooks in Settings > Hooks, points it at a Claude Code or Codex hook
file, and their command hooks fire on session start, prompt submit, before and after each tool,
at turn stop and on subagent start and stop. A `PreToolUse` hook that exits 2 stops the tool and the
model sees its reason. A GitHub webhook, when configured, starts a session from a signed delivery.

## Shape

This reuses the EventBus seams, `SubprocessService` (argv spawn, owner env, sandbox hook point),
the `sandbox-bwrap` runner when enabled, the configured approval handler (`ApprovalBrokerService`) for `ask`, the redaction used by
`request/header`, the plugin config route `POST /plugins/:id/config` and the settings registry
`plugin-settings.registry.ts`. Config parsing, matching, the codec, the merge and webhook signature
verification are pure functions in the plugin `shared`/`backend` code, tested in `tests/unit`;
the hook points are tested end to end in `tests/integration` with a real child process.

1. A lifecycle moment fires in the core: `agent/created` (exists, `emit`; one per session and process,
   for `SessionStart`), `agent/pre-step` (exists, `waterfall`; it gains `input` on step 0, door 8, for
   `UserPromptSubmit` and for pending context), `tools/pre-execute` (exists), `tools/post-execute`
   (exists), the new `agent/turn-stop-decision` bail channel (door 4), and the `subagent/descriptor` and
   `subagent/end` events on `session/event` (exists).
2. `HookBridgeService` (new, `plugins/hooks/src/backend`) reads the effective config built by
   `loadHookSources` (new): each configured source file is read, parsed by dialect, and kept only
   if its scope is trusted (door 3).
3. `selectHookGroups` (new) picks the matching nonempty groups in config order with the dialect
   matcher.
4. `runHook` (new) runs each command serially through `SubprocessService.run`
   (exists; reached as the service `harness-subprocess`, door 9) as `["/bin/sh", "-c", <command>]` with the event JSON on stdin only, the allowlisted env
   (door 5), the session cwd, the timeout and the output caps.
5. `decodeHookOutput` (new) turns exit code and stdout into `HookOutput`; `mergeHookOutputs` (new)
   folds all outputs.
6. `SessionLogService.append` (exists) records `hook/invoked` then `hook/result` (door 1) inside the
   open turn.
7. Out: the merged outcome is returned to the seam - a `ToolGuardDecision` deny, an approval request for
   `ask`, a `developer/message` with `additionalContext`, a post-tool feedback block, or a stop decision that forces one
   more step.

Webhook path (S5):

1. `POST /webhooks/github/<path>` -> `GithubWebhookController` (new, `plugins/webhook`), let through by the ingress rule (door 10), bounds the
   body, verifies `X-Hub-Signature-256` against the secret env var, parses JSON.
2. `WebhookRuntimeService` (new) freezes the delivery and runs every registered rule of kind
   `github`; it answers `202` at once.
3. A rule returning a session request (`workspacePath`, `title`, `prompt`, `agentPreset`, `permissionPreset`) makes the runtime create a root session through the
   existing session and workspace services and post the prompt as a `user/message` with
   `source.kind: "webhook"` (door 7), appended by `SessionLogService` (exists).

```mermaid
sequenceDiagram
    participant L as AgentLoopService / ToolPipeline
    participant B as HookBridgeService
    participant C as loadHookSources
    participant P as SubprocessService
    participant S as SessionLogService
    participant E as agent/created
    E->>B: 1. agent/created (SessionStart)
    L->>B: 1. seam event (pre-step, pre-execute, stop...)
    B->>C: 2. effective trusted config
    B->>B: 3. selectHookGroups
    B->>S: 6. append hook/invoked
    B->>P: 4. runHook: sh -c command, stdin = event JSON
    P-->>B: 4. exit, stdout, stderr (capped)
    B->>B: 5. decodeHookOutput + mergeHookOutputs
    B->>S: 6. append hook/result
    B-->>L: 7. decision / context / continue
```

```mermaid
flowchart LR
    G[GitHub] -->|1 POST signed| W[GithubWebhookController]
    W -->|401 bad signature| G
    W -->|2 dispatch, 202| R[WebhookRuntimeService - new]
    R -->|3 rule returns request| N[SessionLogService - exists]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `agent/turn-stopping` stays notify-only; a new bail channel `agent/turn-stop-decision` lets a listener return `{ continue: true, reason }` so the loop runs one more step. Who branches today: `plugins/gen-ui` turn-stopping hook (unchanged). |
| domain | `user/message` gains an optional `source` (door 7); no event carries one today. Readers: transcript projection, audit plugin. |
| domain | `agent/pre-step` gains `input` on step 0; `ToolApprovalRequest` and the broker request gain an optional `reason` (door 8). |
| domain | The server lets one signed route past the bearer check and the JSON parser (door 10), and answers 403 to a remote caller on the hooks config route. |
| stored data | New log-only events `hook/invoked` and `hook/result`. Not message-projected. Nothing to migrate. |
| stored data | New plugin config for `@decaf-ts/harness-hooks` and `@decaf-ts/harness-webhook` through the existing plugin config store; a new trust record per workspace (door 3). |
| readers | `deriveMessages` (must ignore `hook/*`), transcript projection (renders a denied tool's hook reason, which already flows as the tool error), audit plugin (reads core events), `PARITY.md` §1 (`hook/*` moves from dropped to ported) and §4.1 (two new plugin rows). |

```mermaid
erDiagram
    Session ||--o{ SessionEvent : "logs"
    SessionEvent ||--o| SessionEvent : "hook/result pairs hook/invoked by handlerId"
    Workspace ||--o{ HookTrust : "trusts project hook file by sha256"
    HookSource }o--|| PluginConfig : "listed in"
```

New: `hook/invoked`, `hook/result` events; `HookTrust` record; `HookSource` entries in plugin
config; webhook config. One-way constraints: `handlerId` unique per turn (door 1); trust keyed by
workspace path plus file sha256 (door 3).

**UI placement** (owner rule 2026-12-21, `harness-ui-components`): each settings section belongs to
the capability of its new plugin (door 6), so it lives in that plugin's `ui/`, not in `src/ui`:

| Piece | Path | Class | Import |
| --- | --- | --- | --- |
| Hooks settings section (new) | `plugins/hooks/src/ui/components/harness-hooks-settings/` | `DcfHarnessHooksSettingsComponent` | `@decaf-ts/harness-hooks/ui` |
| Webhook settings section (new) | `plugins/webhook/src/ui/components/harness-webhook-settings/` | `DcfHarnessWebhookSettingsComponent` | `@decaf-ts/harness-webhook/ui` |

- The field validators that disable `Save` (AC 19, AC 34) and the 400 the server returns for the same
  input are one pure function per plugin in `plugins/<id>/src/shared`: `ui/` imports `../shared`,
  never `../backend`.
- Each component reaches the server through an injection token: the transport interface in
  `plugins/<id>/src/shared`, the token and the default HTTP client in `plugins/<id>/src/ui/transport/`
  (hooks: `GET /hooks/sources`, `POST`/`DELETE /hooks/trust`, the plugin config route; webhook: the
  plugin config route). The client takes the API base as input, never from `src/frontend`.
- Wiring, copied from the `terminal` plugin (`harness-ui-components`, "Wiring a plugin `ui/`"), with no
  type shim: the `@decaf-ts/harness-<id>/ui` path to `plugins/<id>/src/ui/public-api.ts` in
  `src/frontend/tsconfig.json`, `src/frontend/tsconfig.spec.json` and
  `src/frontend/src/app/plugins/tsconfig.browser-app.json` (plus its `include` and `exclude` globs); the
  spec glob in `src/frontend/tsconfig.spec.json` and in the `test` target of `src/frontend/angular.json`;
  an `@source` line in `src/frontend/src/tailwind.css`; `src/ui` excluded in the plugin `tsconfig.json`;
  Angular packages as optional peers; `./ui` in `package.json` serving the `shared` build.
  `plugin-settings.registry.ts` imports the components; `/settings/:plugin` already serves both sections.
- Every string of both sections is in `en.json` and `pt.json`, under `settings.hooks` and `settings.webhooks`.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /hooks/sources` | `workspace?` | `{ sources: [{ id, scope, dialect, path, status: loaded/untrusted/missing/invalid, events: string[], skipped: number, sha256?, workspace?, commands?: string[] }], settings }` | `200`, `403` remote caller | local UI only (`RemoteMethodGuard`); remote callers get 403 |
| `POST /hooks/trust` | `{ workspace, sourceId, sha256 }` | `{ trusted: true }` | `200`, `400` stale sha256, `404` unknown source, `403` remote caller | local UI only |
| `DELETE /hooks/trust` | `{ workspace, sourceId }` | `{ trusted: false }` | `200`, `404`, `403` remote caller | local UI only |
| `POST /plugins/@decaf-ts%2Fharness-hooks/config` (exists) | hooks settings | `PluginStatus` | `200`, `400` invalid field, `403` remote caller | local UI only |
| `GET /webhooks/settings` | - | `{ settings, rules: string[] }`, never a secret value | `200`, `403` remote caller | local UI only |
| `POST /webhooks/github/<path>` | raw JSON body, `X-Hub-Signature-256`, `X-GitHub-Delivery`, `X-GitHub-Event` | empty | `202`, `400` missing header or non-object JSON, `401` bad signature, `404` webhook disabled or other path, `413` over `maxBodyBytes`, `415` not `application/json`, `503` secret env unset | anyone holding the shared secret; the rest get 401 |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1 `hook/*` events | `hook/invoked { turnId, handlerId, event, matcher?, command, source }`; `hook/result { turnId, handlerId, exitCode: number or null, durationMs, decision: allow/deny/ask/block/none, continue?: false, reason?, stderrSummary?, timedOut?: true }` - dsh field names | a single `hook/run` event: loses the dsh pairing and the in-flight record when a hook hangs |
| 2 Hook config is the Claude Code / Codex file, verbatim | `{ "hooks": { "<Event>": [{ "matcher": "Bash", "hooks": [{ "type": "command", "command": "...", "timeout": 30 }] }] } }` or the bare event map | a harness-owned hook schema: breaks "reuse your existing hooks.json", which is the point |
| 3 Project-scope trust | `HookTrust { workspace, sourceId, sha256, trustedAt }` in the plugin's fs store; a project file runs only while its current sha256 equals the trusted one | trusting project files by default (Claude Code behaviour after the workspace trust dialog): a cloned repo would run arbitrary commands on first turn |
| 4 Stop seam | bail channel `agent/turn-stop-decision` payload `{ turnId, sessionId, steps, finishReason }`, listener returns `{ continue: true, reason }`; the loop appends `reason` as a `developer/message` and runs one more step, at most `maxStopContinuations` (default 3) per turn | mutating `agent/turn-stopping`: it is notify-only and gen-ui relies on that |
| 5 Hook process env | allowlist `PATH HOME USER LANG LC_ALL TERM TMPDIR SHELL` + `CLAUDE_PROJECT_DIR` + `CLAUDE_PLUGIN_ROOT` + `HARNESS_SESSION_ID` + user-listed `envPassthrough` names; never `HARNESS__*`, `*_KEY`, `*_TOKEN`, `*_SECRET`, `*PASSWORD*` even if listed | passing `process.env` (dsh's "scrubbed but overridable"): leaks provider keys to any hook |
| 6 New packages | `plugins/hooks` (`@decaf-ts/harness-hooks`) and `plugins/webhook` (`@decaf-ts/harness-webhook`, GitHub adapter inside), both off by default, added to `build:plugins` | one package for both: a user who wants local hooks would also load an HTTP ingress |
| 7 Webhook source kind | `user/message.source = { kind: 'webhook', provider, sourceId, deliveryId, ruleId }` | free-text marker in the prompt: not filterable, forgeable |

| 8 Core seam additions (rebase) | `agent/pre-step` payload gains `input?: LlmMessage` (step 0 only, before the message is committed); a listener that throws ends the turn as `failed` with its message. `ToolApprovalRequest` and `ApprovalRequest` gain `reason?: string`. The door 4 payload also carries `continuations: number`, its answer may carry `maxContinuations?: number` (the loop uses 3 when absent) | `agent/request`: it runs after `user/message` is committed, so a blocked prompt would reach the model on the next turn |
| 9 Core services for plugins | the base bundle provides `SubprocessService` under the key `harness-subprocess`, built on `ProcessManager` with the sandbox policy, `timeoutMs: 600_000`, `maxOutputBytes: 2 MiB` (it keeps half as head, so the first 1 MiB is exact); it also provides `harness-redaction`, `{ scrub(text): string }` over `scrubSensitivePatterns`, the redaction of `request/header` | a plugin copy of the sandbox checks: two places to keep fail-closed |
| 10 Webhook ingress | only `POST /webhooks/github/<one segment>` skips the bearer checks (REST guard and plugin gateway) and the body parsers; the Host guard stays; the plugin answers 404 while off | a public flag any plugin may set on a route: it would let every plugin drop authentication |
| 11 Tool names | a matcher is tested against the harness tool name and its Claude name: `shell`, `bash_persistent`, `job_create`, and `pty` with action `write` -> `Bash`; `fs_write` -> `Write`; `fs_edit`, `str_replace`, `apply_patch` -> `Edit`; `fs_read` -> `Read`; `glob` -> `Glob`; `grep` -> `Grep`; `web_fetch` -> `WebFetch`; `web_search` -> `WebSearch`. `tool_name` is the Claude name when there is one; `tool_input` keeps the arguments and gains `command` (`argv` joined with spaces, an argument with any character outside `A-Za-z0-9_@%+=:,./-` single-quoted; `data` for `pty`) or `file_path` (absolute; `apply_patch` runs the matching hooks once per touched file and merges the results) | the harness name alone, as dsh does with its own `bash`: a `Bash` guard from an existing file would never run, silently |
| 12 Context message | `developer/message { turnId, message: { id, role: 'user', content } }`, appended to the log at the next `agent/pre-step` | wire role `developer`: the DeepSeek API, the default provider, lists only `system`, `user`, `assistant`, `tool` and `latest_reminder` |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Hook protocol core (P1)

The shared engine behaves like dsh `hook-protocol` for both dialects.

**Acceptance Criteria**

1. WHEN a source file is a settings object with `hooks` or a bare event map THEN `parseHookConfig` SHALL return the same groups for both; unknown events SHALL be dropped before group parsing;
   handlers with `type` `http`, `mcp_tool`, `prompt` or `agent` SHALL be skipped and counted in
   `skipped`
   - `{ "hooks": { "PreToolUse": [...] } }` and `{ "PreToolUse": [...] }` give equal groups;
     `{ "Notification": [...] }` gives no group and no error
2. WHEN matching in `claude-code` mode THEN a pattern of letters, digits, `_` and `|` SHALL match
   as exact alternatives, any other pattern as an anchored-free regex; absent, `""` and `"*"` SHALL
   match everything; in `codex` mode every pattern SHALL be an unanchored regex; an invalid regex
   SHALL be a non-match with a warning, never a throw
   - `Edit|Write` matches `Write`, not `WriteFile`; `mcp__.*` matches `mcp__x__y`; `[` matches
     nothing
3. WHEN a hook exits 2 THEN the decoded output SHALL be `block` with stderr (trimmed) as the
   reason; WHEN it exits 0 with JSON stdout THEN `decision`, `reason`, `continue`,
   `hookSpecificOutput.permissionDecision`, `permissionDecisionReason` and `additionalContext` SHALL
   be read; exit 0 with non-JSON stdout SHALL be `none`; any other exit, a spawn failure or a
   timeout SHALL be non-blocking `none` with a warning
4. WHEN several hooks match THEN they SHALL run serially in config order and merge with
   `deny > ask > allow`, the first `continue: false` sticky, `additionalContext` joined in hook
   order with `\n`
5. WHEN a hook runs inside a turn THEN `hook/invoked` SHALL be appended before spawn and
   `hook/result` after, sharing `handlerId` (door 1); `stderrSummary` SHALL be capped at
   `stderrSummaryMaxChars` (default 500); `SessionStart` SHALL append no `hook/*` event
6. WHEN `${CLAUDE_PROJECT_DIR}` or `${CLAUDE_PLUGIN_ROOT}` appear in a command THEN they SHALL be
   replaced with the session cwd (or `projectDir` when set) and `pluginRoot`, each
   single-quoted for the shell
7. The protocol SHALL never write event data into the command string; event data SHALL reach the
   process only as stdin JSON
   - a `tool_input.command` of `"; rm -rf ~"` reaches the hook as JSON and is never interpreted by
     the shell

### S2: Claude Code and Codex event bridges (P1)

Each supported event fires at its moment and its outcome changes the run as dsh does.

**Acceptance Criteria**

8. WHEN a session is created THEN `SessionStart` hooks SHALL run detached with payload
   `{ session_id, transcript_path: "", cwd, hook_event_name: "SessionStart", source: "startup" }`
   and their JSON `additionalContext` SHALL be added to the next request as a `developer` message
9. WHEN a user message enters a turn THEN `UserPromptSubmit` hooks SHALL run with `prompt`; a
   `block` SHALL end the turn before any LLM call with the reason shown as a system notice and the
   prompt not sent; `additionalContext` SHALL be added to that request
10. WHEN a tool is about to run THEN `PreToolUse` hooks matched on the tool name SHALL run with
    `tool_name`, `tool_input`, `tool_use_id`; `deny` or exit 2 SHALL set
    `ToolGuardDecision` deny with the reason as the tool error the model sees; `ask` SHALL route to
    `ApprovalBrokerService` with the reason as the prompt; `allow` SHALL NOT pre-approve
    (dsh behaviour)
11. WHEN a tool has run THEN `PostToolUse` hooks SHALL run with `tool_response` flattened to text;
    `decision: "block"` or exit 2 SHALL append the reason to the tool result the model sees;
    `additionalContext` SHALL reach the next request
12. WHEN a turn is about to stop THEN `Stop` hooks SHALL run on `agent/turn-stop-decision`
    (door 4) with `stop_hook_active` true on a forced continuation; `block` SHALL force one more
    step with the reason, at most `maxStopContinuations` (default 3) per turn, after which the turn
    ends and a warning is logged
13. WHEN a subagent starts or ends THEN the bridge SHALL run `SubagentStart` (context to a live in-process child) and
    `SubagentStop` (observe only) in the `claude-code` dialect; the `codex` dialect SHALL
    register neither
14. IF `HookOutput.updatedInput`, `systemMessage` or `continue: false` is returned THEN the bridge SHALL record it in `hook/result` and log a warning, with no other effect (dsh limitation)
15. WHEN `command/run` or `command/done` is appended (commands-parity spec) THEN no hook SHALL run
    (see OD-3)

### S3: Hooks settings (P1)

Settings > Hooks configures sources, defaults and trust; the server persists them.

**Acceptance Criteria**

16. WHEN the user opens `/settings/hooks` THEN the system SHALL show a section labelled `Hooks`
    with: `Enable hooks` toggle (default off); a sources list where each row shows scope (`User` or
    `Project`), dialect (`Claude Code` or `Codex`), path, status badge (`Loaded`, `Untrusted`,
    `Missing`, `Invalid`), event count and skipped-handler count; `Default timeout (seconds)`
    (default 600); `Stderr summary (characters)` (default 500); `Max stop continuations` (default 3);
    `Environment passthrough` (list of names, default empty); `Project directory` (default empty =
    session cwd); `Plugin root` (default empty)
17. The default sources SHALL be `User · Claude Code · ~/.claude/settings.json` and
    `Project · Claude Code · <workspace>/.claude/settings.json`, both present but inert until
    `Enable hooks` is on
18. WHEN the user adds a source with `Add source` THEN they SHALL choose scope, dialect and path;
    `Save` SHALL `POST /plugins/@decaf-ts%2Fharness-hooks/config` and the list SHALL reload from
    `GET /hooks/sources`; `Remove` on a row SHALL ask `Remove this hook source?` and remove it
19. IF a field is invalid THEN `Save` SHALL stay disabled with the field message, and the server
    SHALL return 400 for the same input
    - timeout 0, over 600 or not an integer; stderr cap under 100 or over 10 000; continuations
      over 10; a passthrough name not matching `^[A-Z_][A-Z0-9_]*$` or matching the door-5 denylist;
      a path containing NUL or not absolute after `~` and `<workspace>` expansion
20. WHEN a project source is `Untrusted` THEN its row SHALL show the file's command list read only
    and a `Trust this file` button; pressing it SHALL `POST /hooks/trust` with the shown sha256; IF
    the file changed since it was shown THEN the server SHALL return 400 and the row reloads
21. WHEN a trusted project file changes on disk THEN its status SHALL become `Untrusted` and none of
    its hooks SHALL run until trusted again
22. WHEN settings are saved THEN the next hook point SHALL use them; sources SHALL be re-read when
    their mtime changes, with no restart
23. The section SHALL show the empty state `No hook sources. Add a Claude Code or Codex hooks file.`
    when the list is empty, a loading state while `GET /hooks/sources` is pending and an error
    banner with `Retry` when it fails

### S4: Security and bounds (P1)

Hooks run arbitrary commands; these rules hold for every hook point.

**Acceptance Criteria**

24. WHILE `Enable hooks` is off the system SHALL spawn no hook process
25. IF a request to `/hooks/*` or the hooks plugin config route comes from a non-local caller THEN the server SHALL return 403
26. The hook process env SHALL contain only the door-5 allowlist plus valid passthrough names
    - with `OPENAI_API_KEY` and `HARNESS__LLM__API_KEY` set in the server env, a hook running
      `env` sees neither; `HARNESS_SESSION_ID` is present
27. IF a hook exceeds its timeout THEN its process group SHALL be killed, `hook/result` SHALL record
    `timedOut: true`, and the run SHALL continue as `none`
28. IF a hook writes more than 1 MiB to stdout or stderr THEN the excess SHALL be discarded and
    decoding SHALL use the first 1 MiB; `additionalContext` SHALL be capped at 10 000 characters
29. WHERE the `sandbox-bwrap` plugin is enabled the hook command SHALL run through the same sandbox
    runner as shell tools
30. The `hook/*` payloads and any logged hook output SHALL pass through the session redaction
    - stderr containing `sk-abc1234567890abcdef` is stored as the redaction marker

### S5: Inbound webhooks (P2)

A signed GitHub delivery can start a session through a trusted rule.

**Acceptance Criteria**

31. WHERE the webhook plugin is enabled with `source`, `path`, `secretEnv` and `maxBodyBytes` the GitHub route SHALL verify `X-Hub-Signature-256` (HMAC-SHA256, constant time)
    before parsing JSON and answer `202` without waiting for rules
32. IF the signature is missing or wrong THEN the server SHALL answer 401; a missing
    `X-GitHub-Delivery` or `X-GitHub-Event`, or a body that is not a JSON object, 400; a body over
    `maxBodyBytes`, 413 before reading further; a non-JSON content type, 415; an unset secret env
    var, 503; and SHALL never log the secret, signature or body
33. WHEN a registered GitHub rule returns a session request THEN the runtime SHALL validate presets (rule registered through `ctx.webhooks.register({ id, kind: 'github', run })`), create the session in that
    workspace and post the prompt as `user/message` with `source.kind: 'webhook'` (door 7); a rule
    returning `null` SHALL do nothing; one rule throwing SHALL be logged and SHALL NOT stop siblings
34. WHEN the user opens `/settings/webhooks` THEN the system SHALL show `Enable GitHub webhook`
    (default off), `Source id`, `Path` (default `/webhooks/github/primary`), `Secret environment
    variable` (default `HARNESS_GITHUB_WEBHOOK_SECRET`, the value itself never shown or stored),
    `Max body (bytes)` (default 1 048 576, range 1 024-26 214 400) and the registered rule ids read
    only; invalid values disable `Save` and the server returns 400 for them

## Out of scope

| Excluded | Why |
| --- | --- |
| The 23 Claude Code events dsh does not support (`PreCompact`, `SessionEnd`, `Notification`, `PermissionRequest`, `PostToolUseFailure`, ...) | dsh parity first. Recorded as OD-2. |
| `http`, `mcp_tool`, `prompt`, `agent` handlers and options `async`, `shell`, `if`, `once`, `statusMessage` | Skipped in dsh with a warning; same here (AC 1). |
| Honouring `updatedInput`, `systemMessage`, run-level halt | dsh limitation (AC 14). |
| Claude Code policy/managed and plugin hook scopes | No policy layer in the harness. User and project scopes cover the use. |
| A hook editor (writing hook commands in the UI) | dsh has none; files stay the source of truth (door 2). OD-4. |
| Hooks on `command/run` / `command/done` | No Claude Code or dsh equivalent; commands-parity names them as the touch point. OD-3. |
| Skills hooks (`InstructionsLoaded`, `reloadSkills`) | Skills spec; touch point: the hook bridge exposes `SessionStart` context only. |
| Webhook providers other than GitHub, and rule authoring in the UI | dsh rules are trusted plugin code; only the GitHub adapter exists. |
| Transcript UI for `hook/*` | dsh renders none; effects show through the tool error and notices. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Reading of "the hooks here" | Claude Code-style command hooks, delivered through dsh's Claude Code (and Codex) bridges | Covers both readings. OD-1. | n |
| Hooks default | Off, opt-in in Settings | Hooks execute arbitrary commands. | n |
| Project files | Run only after explicit per-file trust bound to sha256 | A cloned repo must not run code on first turn. | n |
| Timeout default | 600 s, as dsh and Claude Code command hooks | Parity; editable. | n |
| Event dialect default | Claude Code | Owner names Claude Code. | n |
| Webhook ingress | Same server port, off by default, under `/webhooks/github/<path>` | dsh uses a dedicated listener; one port is simpler locally. OD-5. | n |
| Settings persistence | Existing plugin config store via `POST /plugins/:id/config`; trust records in the hooks plugin fs store | Reuse; no new settings backend. | n |

**Open questions:** none. The owner approved the plan without answering these one by one: the recommended
option of each is applied, not individually confirmed.

- applied - OD-1: "The hooks here" read as Claude Code hooks run through dsh's bridges (recommended),
  versus only dsh native plugin seams. The plan covers both by porting the dsh bridges.
- applied - OD-2: Event set. Recommended: dsh's 7 Claude Code events now; add `PreCompact`,
  `SessionEnd` and `PostToolUseFailure` in a later slice.
- applied - OD-3: No hooks on `command/run` / `command/done` (recommended), versus mapping them to
  Claude Code `UserPromptExpansion`.
- applied - OD-4: No in-app hook editor (recommended, dsh has none), versus a JSON editor in Settings.
- applied - OD-5: Webhook on the main server port (recommended), versus a dedicated listener as in
  dsh.
- applied - OD-6: Stop continuation cap default 3 (recommended; dsh has no cap and documents the loop
  risk), versus no cap for strict parity.
- applied - OD-7: Project-file trust by sha256 (recommended) versus Claude Code's whole-workspace
  trust dialog.
- applied - OD-8: Plugin `ui/` specs run in the Angular runner through the globs of
  `src/frontend/tsconfig.spec.json` and `src/frontend/angular.json`, as `terminal` and `browser` do since
  2026-12-21, until the ng-packagr build of plugin `ui/` entries exists.

## Differences from the source

None - the product matches the source, except for what this plan already departed on when the owner approved
it as a whole: the webhook on the main server port (OD-5), the cap on forced continuations (OD-6), project
files trusted per sha256 (OD-7) and the fixed env allowlist (door 5). None of the four was answered alone;
`REPORT.md` `## State entries` proposes them for `STATE.md`.

Not confirmed: door 11 also matches the Claude tool names. It was added by the rebase, after the approval,
because C10 and door 2 use the matcher `Bash` and this harness names that tool `shell`. It is a question for
the owner in `REPORT.md`.

## Sources

- `upstream/packages/experimental/hook-protocol/README.md`, `src/{matcher,runner,codec,merge,events}.ts` - binding - engine rules, timeout, merge, events.
- `upstream/packages/experimental/hooks-claude-code/README.md`, `src/config.ts` - binding - config fields, seven events, limits.
- `upstream/packages/experimental/hooks-codex/README.md` - binding - codex dialect and five events.
- `upstream/packages/experimental/webhook/README.md`, `webhook-github/README.md` - binding - runtime and GitHub ingress contract.
- `upstream/snapshots/session/hook-cc-pretool-deny`, `hook-cc-posttool-block`, `hook-codex-pretool-block` - binding - recorded effects.
- Claude Code hooks reference, `code.claude.com/docs/en/hooks` via Context7 `/websites/code_claude`, 2026-12-21 - binding - input JSON, exit codes, JSON decisions.
- Owner request 2026-12-21 - binding - "equal in functionality and appearance"; settings rule.
- `workdocs/ai/specs/features/commands-parity/plan.md` - non-binding - sibling; `command/*` touch point.

## Skills

- `harness-plugin` (repo) - both packages are v2 plugins with backend services, controllers and a settings contribution.
- `harness-ui-components` (repo) - placement and naming: a plugin owns its UI, so the settings sections live in `plugins/hooks/src/ui/components/` and `plugins/webhook/src/ui/components/` (`@decaf-ts/harness-<id>/ui`); `DcfHarness<Name><Type>` class names; transport by injection token; wiring after the `terminal` plugin.
- `decaf-angular-consumer` (repo) - settings sections registered in the frontend app (`plugin-settings.registry.ts`, components imported from the plugin `ui` entries) and the library-first rule.
- `decaf-angular-component` (repo) - hooks/webhook settings components in their plugin `src/ui/components/`, each with `theme.ts`.
- `decaf-angular-styling` (repo) - Tailwind tokens, `dcf-` prefix, dark pair for status badges.
- `decaf-angular-pages` (repo) - `/settings/hooks` and `/settings/webhooks` routes and menu.
- `decaf-angular-renderer` (repo) - when the settings are decorated models rendered by `ngx-decaf-renderer`.
- `decaf-angular-testing` (repo) - the `*.spec.ts` for the settings components.
- `typescript` (global) - discriminated `HookOutput` and payload types.
- `security-check` (global) - command execution, env exposure, HMAC ingress.
- `accessibility-audit` (global) - settings form, badges, confirm dialog.
- `frontend-design` (global) - settings section composition, subordinate to the repo skills.
- `playwright-cli` (global) - the settings walk and screenshots.
