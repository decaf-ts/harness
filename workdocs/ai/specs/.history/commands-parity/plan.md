# Commands parity

**Approved**: 2026-12-21 - user: "commands-parity, hooks-parity, skills-parity e workspace-files-tab-parity pode aprovar" (team mode: plan review waived; verification is the team reviewer's)

The owner approved the plan without answering the open questions one by one: the recommended option of
each is applied. On the API part the owner said: "as que eu aprovei, sim, sao coisas novas", so the API
slices are delivered too. Rebased on HEAD `01f5fe3` the same day; `REPORT.md` `## Drift` lists each correction.

## Problem

The harness has a host command plane but the product chat does not use it. Today:

- `CommandDispatcherService` (`src/server/services/CommandDispatcherService.ts`) joins `command`
  contributions with handlers registered by `ctx.registerCommand`
  (`src/plugins/contributions/context.ts:1149`). It is reachable through `GET /commands`,
  `POST /commands/:id/dispatch` (`src/server/controllers/commands.controller.ts`) and
  `POST /sessions/:id/commands` (`src/server/controllers/sessions.controller.ts:260-284`).
- The only registered command is the demo `dummy.echo` (`plugins/dummy/src/shared/plugin.ts:52`).
  The core already owns the domains dsh exposes as commands - `GoalService`
  (`src/core/goal/GoalService.ts:218-402`), `PlanModeService` (`src/core/plan/PlanModeService.ts:308`),
  `PermissionPresetService` (`src/core/interaction/PermissionPresetService.ts`) and
  `CompactionService.compact` (`src/core/session/CompactionService.ts:273`) - but none of them is a
  command. There is no feedback domain and no session export.
- The slash popover `DcfChatSlashCommandsComponent` (`src/ui/agent/components/chat-slash-commands/`)
  is mounted only inside `DcfAgentChatComponent`, which the frontend does not render. The live chat,
  `harness-workspace-chat.component.html` (the `<ngx-decaf-chat-composer>` block), renders `ngx-decaf-chat-composer` with no slash
  menu, so typing `/` sends the text to the model. `harness-api.client.ts:1677-1700` has
  `listCommands` and `dispatchCommand`, and nothing calls them.
- The popover filters by plain prefix, has one flat list, no sections, no glyphs, no localized
  titles and no localized aliases. It only inserts the name into the draft.
- The dispatcher records `command/dispatch`, `command/result` and `command/error`
  (`CommandDispatcherService.ts:293-348`). The command descriptor carries no input hint, no
  attachment flag and no first-party identity. A handler returns an untyped value instead of a
  success or error outcome. `PARITY.md` §1 lists `command/*` as dropped, which no longer matches
  the code.

The DeepSeek harness (dsh) has `packages/interaction/commands` (the host registry),
`packages/client/ui-commands` (the `/` menu and its dispatch kinds),
`packages/goal/command-goal`, `packages/compaction/command-compact`,
`packages/feedback/command-feedback`, `/plan` from `plan/plan-mode`, `/permission` from
`interaction/permission-presets`, `/model` and `/export` from `session-query/session-log-export`.
Reference: `/home/demerson/development/saaskit/harness/upstream/packages/` and
`docs/subsystems/commands.md`, plus the menu snapshot
`snapshots/web/lifecycle-chrome/command-menu.expected.md`.

Who pays: every chat user. No first-party action can be taken without a model turn. `/compact`
and `/goal` text costs tokens and is interpreted by the model instead of run. Feedback has nowhere
to go. The owner request (2026-12-21) asks for commands "equal in functionality and appearance" to
dsh. The source gives no other evidence.

When this ships, typing `/` or pressing the composer `+` button in the workspace chat opens the
dsh command menu. Its Add section holds File, Goal, Plan and Feedback, and its Commands section
holds Compact, Permission, Model and Export. Each row runs the command without a model message,
and the outcome is shown in the conversation.

## Shape

This reuses `CommandDispatcherService`, `CommandRegistry`, the `command` contribution catalogue,
the existing core domain services, the composer's model selector and approval selector, and
`DcfChatSlashCommandsComponent` (evolved, not forked). Parsing, alias resolution, menu matching and
ordering, dispatch-kind resolution and every command grammar are pure functions, tested in
`tests/unit` (backend) and in `*.spec.ts` beside the `src/ui` file (client).

1. The user types `/` or presses `+` in `harness-workspace-chat` (exists). The composer reports the
   slash query and the menu opens.
2. `DcfHarnessCommandDirectoryService` (new, `src/ui/agent/services/`) holds the per-session
   catalogue fetched by `GET /sessions/:id/commands` (door 2). It is invalidated on the
   `plugin.catalog` SSE channel (`GET /catalog/stream`, exists, no client consumer today) and on
   reconnect. It reaches the server through the `AGENT_COMMAND_TRANSPORT` injection token and its
   `AgentCommandTransport` interface (new, beside `AGENT_CHAT_TRANSPORT` in
   `src/ui/agent/tokens/agent-chat.tokens.ts`; the wire types come from `src/shared/commands`), never
   through `harness-api.client.ts`: `src/ui` does not import `src/frontend`. `src/frontend` provides the
   token with `HarnessAgentCommandTransport` (new, `src/frontend/src/app/transport/`) over
   `harness-api.client.ts`. A new conversation has no server session before its first send: there the
   catalogue comes from `GET /commands`, and a dispatch creates the session first (AC 39).
3. `DcfChatSlashCommandsComponent` (exists) renders the sections, rows and fuzzy matches.
   `resolveCommandKind` (new) picks one of four kinds per row:
   - `popupSelect`: Model and Permission open `DcfHarnessCommandPopupSelectComponent` (new,
     `src/ui/agent/components/harness-command-popup-select/`).
   - `action`: File and Plan run a client callback.
   - `leadingInput`: Goal and Feedback with text keep the claim in the draft.
   - `execute`: Compact and Export run at once.
4. An `execute` or a submitted `leadingInput` goes to `POST /sessions/:id/commands` (exists,
   extended) and then to a new line entry point of `CommandDispatcherService` (exists, extended). It parses the line
   with `parseCommand` (new, `src/shared/commands`) and resolves the name or alias. It checks
   attachments, appends `command/run` (door 1), runs the handler, then appends `command/done`
   (door 1).
5. The first-party handlers live in a new built-in bundle, `src/plugins/builtin/commands.bundle.ts`,
   with the grammars in `src/plugins/commands/handlers/`. They call the existing domain services:
   - `goal` calls `GoalService`.
   - `plan` calls `PlanModeService.set`.
   - `compact` calls `CompactionService.compact`.
   - `permission` calls `PermissionPresetService`.
   - `feedback` appends `feedback/record` (door 3).
   - `export` returns a download reference to `GET /sessions/:id/export` (door 4).
6. Out: the HTTP response `{ commandId, result: { kind, text?, sourceEventSeq? } }`. `projectSessionCommands` (new,
   in `src/shared/session/projections.ts`) folds `command/run` and `command/done` into one command row.
   The visible transcript is built by `sessionTranscript`
   (`src/ui/harness/workspaces/harness-session-transcript.ts`) and `agentChatMessagesFromUI`
   (`src/ui/agent/services/AgentChatService.ts`), so both carry the row to the screen. The chat stream is
   open only during a turn: after a dispatch `WorkspaceService` re-reads the history and appends the row.

```mermaid
sequenceDiagram
    participant C as harness-workspace-chat
    participant D as DcfHarnessCommandDirectoryService
    participant M as DcfChatSlashCommandsComponent
    participant S as SessionsController
    participant X as CommandDispatcherService
    participant H as commands.bundle handler
    participant L as SessionLogService
    C->>M: 1. slash query or + press
    M->>D: 2. catalogue for session
    D->>S: 2. GET /sessions/:id/commands
    M->>M: 3. match, section, resolve kind
    C->>S: 4. POST /sessions/:id/commands {line}
    S->>X: 4. execute(session, line, attachments)
    X->>L: 4. append command/run
    X->>H: 5. handler(invocation)
    H-->>X: 5. {kind, text, sourceEventSeq}
    X->>L: 4. append command/done
    X-->>C: 6. CommandExecution
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `CommandDescriptor` gains `name`, `definitionId?` and `input?: { hint, attachments? }`. `id` stays the plugin contribution id. The `dummy.echo` id keeps working. |
| domain | A handler result is now `{ kind: 'success', text?, sourceEventSeq? }` or `{ kind: 'error', text }`. A legacy handler that returns another value is wrapped as `success` with its redacted JSON as `text`. Who branches on it today: `plugins/dummy`, `tests/unit/server/command-dispatcher-service.test.ts`, `tests/integration/server/task-routing-commands.test.ts`. |
| stored data | New events `command/run` and `command/done` replace `command/dispatch`, `command/result` and `command/error` for new writes. Old rows stay in the log and, as today, no projection shows them. Nothing is migrated (append-only log). |
| readers | The transcript projection (command row), `PARITY.md` §1 (the `command/*` row moves from dropped to ported), the audit plugin (`plugins/audit`, reads core events), and `GET /commands` consumers (`harness-api.client.ts`, `src/ui/harness/command-palette`). |

```mermaid
erDiagram
    Session ||--o{ SessionEvent : "logs"
    SessionEvent ||--o| SessionEvent : "command/done pairs command/run by commandId"
    SessionEvent ||--o| SessionEvent : "command/done.sourceEventSeq names a domain event"
```

New: event types `command/run`, `command/done` and `feedback/record`, and the `command/done` to
domain-event reference. One-way constraints: `commandId` unique per session (door 1).

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Menu : "/" typed or + pressed
    Menu --> Closed : Escape or Shift+Tab
    Menu --> Popup : Enter/Tab on popupSelect row
    Menu --> Claimed : Enter/Tab/Space on leadingInput row
    Menu --> Running : Enter on execute row
    Menu --> Closed : action row runs its callback
    Popup --> Closed : option accepted or Escape
    Claimed --> Running : Send
    Running --> Closed : command/done success
    Running --> Claimed : command/done error (draft kept)
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /sessions/:id/commands` | path `id` | `CommandDescriptor[]` sorted by name, with `name`, `description`, `definitionId?` and `input?` | `200`, `404` unknown session | `RemoteMethodGuard` (same as every sessions route); others get its denial |
| `POST /sessions/:id/commands` (extended) | `{ line: string, attachments?: CommandSubmitAttachment[] }`. The legacy `{ commandId, args }` body is still accepted, with its present response and statuses | `{ commandId, result: { kind, text?, sourceEventSeq? } }`, kind `success` or `error`; here `commandId` is the invocation UUID of door 1 | `200` settled (success or error), `400` bad syntax, oversize line or bad attachment shape, `403` command still registered by a disabled plugin, `404` unknown session or command (disabling a plugin normally removes its commands), `409` no handler, `504` timeout | `RemoteMethodGuard`; others get its denial |
| `GET /sessions/:id/export` | path `id` | `application/zip`, `Content-Disposition: attachment` with the OD-7 file name | `200`, `404` unknown session, `413` over the export cap | `RemoteMethodGuard`; others get its denial |
| `POST /sessions/:id/feedback` | `{ category?: FeedbackCategory, description?: string }` | `{ seq }` | `201`, `400` unknown category or description over 8000 chars, `404` unknown session | `RemoteMethodGuard`; others get its denial |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Command lifecycle events | `command/run { commandId, name, definitionId?, rawInput? }` before the handler. `command/done { commandId, result: { kind, text?, sourceEventSeq? } }` after settlement. `commandId` is a UUID unique per session. `rawInput` is omitted when the definition has `recordInput: false`. `POST /commands/:id/dispatch` and the legacy body write the same events and keep answering the command id in `commandId`. | Keeping `command/dispatch/result/error`: three rows for one invocation, no pairing id and no `sourceEventSeq`, so the transcript cannot fold one row or link a domain event. |
| 2. Command descriptor wire shape | `{ id, name, description, definitionId?, input?: { hint: string, attachments?: boolean }, pluginId?, enabled, available }`. `name` matches `^[a-z][a-z0-9-]{0,31}$`: the contribution declares it, or the server derives it from `id` (lowercase, each run of other characters becomes `-`: `dummy.echo` is `dummy-echo`). | Name derived from `label` on the client: renames would break aliases and drafts that reload a claim. |
| 3. Feedback event | `feedback/record { category?: 'task-result' \| 'instruction-following' \| 'product-interaction' \| 'service-stability' \| 'resource-cost' \| 'security-privacy-permission' \| 'other', description?: string, source: 'command' \| 'dialog' }`. It is never projected to the model (`messageRole` unset). | A free-text category: dsh files every surface under one fixed taxonomy, and the ids become a reporting key. |
| 4. Export archive layout | ZIP root `session.jsonl` (the event log, secrets redacted), `subagents/<id>.jsonl`, `attachments/<sha256>`. Built with `fflate`, an optional peer dependency (plus a dev dependency for the harness tests) loaded lazily by dynamic import; without it the route answers 501 and `/export` shows the install message while boot and every other route work. Owner amendment 2026-12-22: it is never a runtime dependency. | Hand-written ZIP writer: a format with CRC and streaming that a dependency already proves. JSON-only download: dsh users get a ZIP that carries attachments. |
| 5. First-party definition ids | `harness.command.goal`, `.plan`, `.feedback`, `.compact`, `.permission`, `.model`, `.export`. The client picks the localized face by id. | Selecting by name: a plugin that shadows `compact` would inherit first-party copy and aliases. |
| 6. Command attachment reference | `CommandSubmitAttachment` is `{ id: string }`, the id answered by `POST /attachments`. The client uploads, then dispatches. | Inline file bytes: a second upload path with its own limits. The metadata that messages send today (`{ id, name, mime, size }` with a local id): the server cannot read the file from it. |

- Nothing else in this change is hard to reverse.

## Criteria

S1 to S5 below group the criteria. The delivery slices are S1 to S6 of `checks.md`, in another order; the AC
numbers join the two.

### S1: Host command registry parity (P1)

The dispatcher parses a slash line, resolves it, records one paired lifecycle and returns a typed
outcome.

**Acceptance Criteria**

1. WHEN `POST /sessions/:id/commands` receives `{ line: "/goal ship it" }` THEN the system SHALL
   run the `goal` handler with `rawInput` `" ship it"` (separator kept) and SHALL NOT append any
   `user/message` or start a turn
   - `/goal` gives `rawInput` `""`. `/goal   x` gives `"   x"`. `/GOAL x` resolves to `goal`
     (names are lowercase).
2. IF the line is not a slash command THEN the system SHALL return `400` `CommandValidationError`
   and append nothing. A slash command has a leading `/` and a name that matches
   `^[a-z][a-z0-9-]{0,31}$`.
   - `hello` gives 400. `/` gives 400. `/9x` gives 400. `/a/b` gives 400.
3. IF the name resolves to no command THEN the system SHALL return `404` `UnknownCommandError` and
   append nothing
4. WHEN a known command runs THEN the system SHALL append `command/run` before the handler and
   `command/done` after it, both with the same `commandId`. A thrown or aborted handler SHALL settle
   as `{ kind: 'error' }` with a redacted message.
5. WHERE a definition sets `recordInput: false` the system SHALL omit `rawInput` from
   `command/run`
6. WHEN a handler returns `{ kind: 'success', sourceEventSeq: n }` THEN the system SHALL persist
   `n` on `command/done` only when event `n` exists in the same session and is not a `command/*`
   event. Otherwise it SHALL drop the field.
7. IF attachments come with a command that does not declare them THEN the system SHALL settle `{ kind: 'error', text: 'This command does not accept attachments.' }` before
   the handler runs, and SHALL write no attachment. A command declares them with
   `input.attachments: true`.
8. WHEN `GET /sessions/:id/commands` is called THEN the system SHALL return the effective
   descriptors sorted by `name`, without a handler, without commands of disabled plugins, and with
   `input` as declared
9. WHEN a typed token is an alias (`en` and `pt` spellings, door 5) THEN the system SHALL resolve
   it to the first-party definition by `definitionId`. An exact registered name SHALL win over an
   alias.
   - `/compactar` resolves to `compact`. A plugin command named `compactar` wins over the alias.
10. IF a legacy handler returns a non-`CommandResult` value THEN the system SHALL wrap it as
    `{ kind: 'success', text: <redacted JSON, max 8000 chars> }`. `dummy.echo` keeps working.

### S2: Command menu appearance and navigation (P1)

The workspace composer opens the dsh menu with its sections, row faces, fuzzy matching and keys.

**Acceptance Criteria**

11. WHEN the user types `/` or presses `+` THEN the system SHALL open the same command menu. The
    `/` counts only at the start of the workspace composer draft. The menu is a `role="listbox"`
    overlay the width of the composer.
12. WHILE the query is empty the menu SHALL show the section `Add` with `File`, `Goal`, `Plan` and
    `Feedback`, then the section `Commands` with `Compact`, `Permission`, `Model` and `Export`, in
    that order. Plugin rows follow, sorted by name. Each row shows a glyph, a localized title and a
    description, and shows `/name` as an alias when the title differs from the name.
13. WHEN the query is non-empty THEN the menu SHALL drop the section headings. It SHALL keep rows
    whose name, title or alias contains the query as an ordered, case-insensitive subsequence, with
    prefix matches first.
    - `co` gives Compact before fuzzy-only hits. `cpt` matches Compact. `xyz` gives the
      empty line `No matching commands`.
14. WHILE the menu is open, `ArrowDown`/`ArrowUp` SHALL move the highlight with wrap-around,
    `Enter` and `Tab` SHALL accept the highlighted row, `Escape` and `Shift+Tab` SHALL close it and
    return focus to the composer, and `aria-activedescendant` SHALL name the highlighted option
15. WHEN the user opens the menu THEN the system SHALL show it as in the dsh menu snapshot
    `/home/demerson/development/saaskit/harness/upstream/snapshots/web/lifecycle-chrome/command-menu.expected.md` (structural capture), with
    dsh menu geometry: rows 6px radius, the `MenuSurface` popover shadow from `DESIGN.md`, and
    light and dark pairs

### S3: Dispatch kinds and outcomes (P1)

Every row does what its kind says, and its outcome lands in the conversation.

**Acceptance Criteria**

16. WHEN the user accepts `Model` or `Permission` THEN the system SHALL open a popup select over
    the composer. Its search input is focused on desktop, it filters rows locally, and its
    highlight opens on the current value. Accepting an option SHALL apply it through the existing
    model selector and approval selector state and close the popup. The draft is kept.
17. WHEN the user accepts `File` THEN the system SHALL open the attachment picker of
    `ngx-decaf-chat-attachment-input`. WHEN the user accepts `Plan` THEN the system SHALL toggle
    plan mode through the `plan` command and show `Plan mode on` or `Plan mode off`.
18. WHEN the user accepts `Goal` or `Feedback` THEN the system SHALL replace the trigger token with
    a command claim chip in the draft that shows the input hint. Send SHALL dispatch the line
    instead of a message.
    - Goal is claimed by Enter, Tab, a click, or Space after `/goal`. Feedback is claimed by Space after
      `/feedback`; accepted bare from the menu it opens the dialog of AC 29, as in dsh.
19. WHEN the user accepts `Compact` or `Export` THEN the system SHALL dispatch at once and clear
    the trigger token
20. WHEN `command/done` arrives with `success` THEN the transcript SHALL show one command row
    (`/name`, raw input and result text). WHEN it names `sourceEventSeq` THEN the row SHALL render
    the linked domain event's presentation instead of `text`.
21. IF the outcome is `error`, or the request fails, THEN the system SHALL show a transient toast
    with the error text and keep the draft, the claim and the attachment cards
22. IF the user sends attachments with an undeclared command THEN the composer SHALL show the toast `This command does not accept attachments.` and SHALL NOT send the request
23. WHEN a command line is typed in full and sent (for example `/compact`) THEN the system SHALL
    dispatch it as a command and SHALL NOT send it as a model message
24. IF the typed name resolves to no catalogue row THEN Send SHALL show `Unknown command: /<name>`
    and keep the draft. The line is never downgraded to a prompt.
39. WHILE the conversation has no session on the server yet, the menu SHALL list the commands of
    `GET /commands`, and a dispatch SHALL create the session before it posts the command. Opening the
    menu alone SHALL NOT create a session.

### S4: First-party commands (P1)

The seven dsh commands run against the existing core services with dsh grammar and copy.

**Acceptance Criteria**

25. WHEN `/goal` runs THEN the system SHALL follow the dsh grammar:
    - bare `/goal` shows the current goal (objective, phase, rounds and cap, next commands), or
      usage when there is none.
    - `/goal <objective>` creates the goal.
    - `/goal edit <objective>` edits it.
    - `/goal pause`, `/goal resume` and `/goal clear` call `GoalService`.
    - control words count only when they are the whole input.
    - `/goal pause after verification` creates that objective.
    - `/goal pause` with no goal gives an error result with no mutation.
26. WHEN `/goal <objective>` succeeds with attachments THEN the system SHALL append one user
    message with the blocks in order and the text `Reference attachments for the goal objective.`.
    Any other sub-command with attachments SHALL return an error before any mutation.
27. WHEN `/compact` runs on an idle agent THEN the system SHALL call
    `CompactionService.compact({ reason: 'manual' })` and report the replaced item count and the
    estimated tokens saved
    - `/compact x` gives `Usage: /compact (no arguments)`.
    - No compactable history gives `No compactable history yet.`.
    - A mid-turn agent gives `Compaction is unavailable because this process has an active
      compaction, or the agent is not idle.`.
28. WHEN `/feedback <text>` runs THEN the system SHALL append `feedback/record` with the trimmed
    text and `source: 'command'`. It SHALL answer `Feedback recorded for session {sessionId}`.
    - Whitespace-only text gives `Feedback text is required. Usage: /feedback <text>`.
    - `/feedback /plan felt slow` records that literal text.
29. WHEN a bare `/feedback` is accepted from the menu or sent THEN the system SHALL open the
    feedback dialog. It holds the 7 categories and an optional description, and every field is
    optional. Submit SHALL `POST /sessions/:id/feedback` and show a toast, with no command row.
30. WHEN `/plan` runs THEN the system SHALL toggle `PlanModeService` for the session and return the
    new state. `/plan on` and `/plan off` SHALL set it.
31. WHEN `/permission <preset>` runs THEN the system SHALL apply that preset through
    `PermissionPresetService`. An unknown preset SHALL give an error result listing the valid ids.
    A bare invocation opens the popup (AC 16).
32. WHEN `/model <id>` runs THEN the system SHALL select that model for the session through the
    model selector's state. An unknown id SHALL give an error result. A bare invocation opens the
    popup (AC 16).
33. WHEN `/export` runs THEN the browser SHALL download `GET /sessions/:id/export` with the OD-7 file name. The archive holds `session.jsonl` with secrets redacted, one
    `subagents/<id>.jsonl` per subagent child, and the attachments.

### S5: Security and bounds (P1)

Every new path is bounded and never reaches the model or the filesystem outside its confinement.

**Acceptance Criteria**

34. IF a command line is over the bounds THEN the system SHALL return `400` and append nothing.
    The bounds are 8000 characters and 10 attachments per command.
35. WHEN a command result or `rawInput` is persisted or returned THEN the system SHALL pass it
    through `redactSecrets`/`redactDeep`
    - `/feedback key sk-abc123...` stores the redacted marker, never the key.
36. IF the export would exceed 200 MiB uncompressed THEN the system SHALL return `413` before
    writing any byte. Attachment paths SHALL be content hashes, never user paths, so no entry
    escapes the archive root.
37. WHEN a handler runs THEN the system SHALL bound it by the clamped timeout (default 10 s, max
    30 s). `compact` declares its own 120 s bound, and a timeout settles `command/done` as error.
38. The system SHALL never include `command/*` or `feedback/record` events in the model request
    (`deriveMessages` output)

## Out of scope

| Excluded | Why |
| --- | --- |
| IM chat commands (`experimental/im-session-commands`: `/stop`, `/clear`, `/new`, `/status`, `/help`) and their config (`allow`, `admins`, `passthrough`, `resettable`, `locale`, `retentionMs`) | The harness has no IM channel. They are the only dsh command settings, so they come with an IM feature. |
| Skills as slash commands | Skills spec (touch point: `DcfHarnessCommandDirectoryService` accepts contributed rows, and a skill provider may register `command` contributions). |
| Hooks on command lifecycle | Hooks spec (touch point: `command/run` and `command/done` on the EventBus are the hook events). |
| Agent-scoped command shadowing (dsh `ctx.commands` child contexts) | One agent per harness session today. Recorded as an open decision. |
| Session header "Copy Session as Markdown" and "Download session log" menu items | Session header UI, not the command plane. Only `/export` is in scope. |
| `native-command` (open files in desktop apps) | It belongs to the open-with plugin spec (`workdocs/ai/specs/features/open-with-plugin/`). |
| Desktop CLI command installation (`apps/desktop/src/command-*`) | Electron carrier, not built yet (binding decision 1). |
| Command palette (`src/ui/harness/command-palette`) changes | It keeps reading `GET /commands`. Its new fields are additive. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Settings for commands | No settings screen. dsh's web commands have none: `command-feedback` "needs no configuration", and `ui-commands`, `command-goal` and `command-compact` declare no config. The only dsh command config is the IM plugin, which is out of scope. | Owner rule: settings follow dsh, and dsh has none here. The goal round cap belongs to the goal domain. | plan approved, not individually |
| Alias locales | `en` and `pt` spellings (the harness ships `en.json` and `pt.json`, no `zh`). pt: `objetivo`, `plano`, `feedback`, `compactar`, `permissao`, `modelo`, `exportar`. | dsh pairs en with its second shipped locale. | plan approved, not individually |
| Event names | Replace `command/dispatch/result/error` with `command/run` and `command/done` for new writes. Old rows still project. | dsh shape and the one-row fold. | plan approved, not individually |
| Export dependency | Add `fflate` as an optional peer dependency (loaded lazily; dev dependency for the harness tests) | dsh uses it, and streaming ZIP with CRC is not worth hand-writing; a consumer installs it only when using export (owner amendment 2026-12-22). | plan approved; amended by the owner on 2026-12-22 |
| Compact timeout | `compact` overrides the 30 s host cap with 120 s | The basic strategy builds its summary without the LLM, but a strategy may call one, and long histories take time to read. | plan approved, not individually |
| Menu placement | The `+` button replaces the stand-alone attach button, and File moves into the menu | dsh composer: "The composer's `+` button and a typed `/` open the same menu". | plan approved, not individually |

**Open questions: none** - the recommended option of each was applied on the approval of 2026-12-21:

- OD-1: aliases in `en` and `pt`. `zh` only if the harness ships it.
- OD-2: `command/dispatch`, `command/result` and `command/error` are no longer written.
- OD-3: `fflate` is an optional peer dependency (marked optional in `peerDependenciesMeta`, plus a dev dependency for the harness tests), never a runtime `dependency`; the server loads it lazily by dynamic import, and without it `GET /sessions/:id/export` answers 501 and `/export` shows the message to install `fflate`. Owner amendment 2026-12-22.
- OD-4: agent-scoped command shadowing is deferred until a session hosts more than one agent.
- OD-5: no commands settings section.
- OD-6: `compact` has a 120 s bound above the 30 s host cap.
- OD-7: the export file is `harness-session-<id>.zip`.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Command aliases in `en` and `zh` | Aliases in `en` and `pt` | y - AD-044 (proposed in `REPORT.md` `## State entries`): OD-1, recommended option applied on the plan approval, not confirmed individually |
| The export downloads `dsh-session-<id>.zip` | `harness-session-<id>.zip` | y - AD-045 (proposed in `REPORT.md` `## State entries`): OD-7, recommended option applied on the plan approval, not confirmed individually |

Not confirmed yet: for `/feedback <text>` dsh also answers a second line, `Anonymous user: {userId}.` AC 28
fixes a one-line answer and the harness has no such id, so the build follows AC 28. It was found in the
rebase and is flagged in `REPORT.md` `## Decision`.

## Sources

- `/home/demerson/development/saaskit/harness/upstream/docs/subsystems/commands.md` - binding -
  registry contract, invocation, result, descriptor, parse view.
- `upstream/packages/interaction/commands/src/{index,builtin,types}.ts` - binding - parse,
  lifecycle events, built-in identities and aliases.
- `upstream/packages/client/ui-commands/README.md` and `src/client/*` - binding - menu sections,
  kinds, fuzzy match, keys, popup select, attachment refusal.
- `upstream/packages/goal/command-goal/README.md`, `compaction/command-compact/README.md`,
  `feedback/command-feedback/README.md`, `session-query/session-log-export/README.md` - binding -
  grammar and copy of each command.
- `/home/demerson/development/saaskit/harness/upstream/snapshots/web/lifecycle-chrome/command-menu.expected.md` (and `-fuzzy`, `-zh`) -
  binding - menu structure.
- `upstream/packages/experimental/im-session-commands/README.md` - non-binding - out of scope, cited
  for its settings.

Placement (owner rule 2026-12-21, `harness-ui-components`): the command plane is product core and
no plugin owns it, so the new client pieces live in the core `src/ui/agent` entry (`@harness/agent`):

| Piece | Path | Class |
| --- | --- | --- |
| Slash menu (exists, evolved) | `src/ui/agent/components/chat-slash-commands/` | `DcfChatSlashCommandsComponent` (kept) |
| Popup select (new) | `src/ui/agent/components/harness-command-popup-select/` | `DcfHarnessCommandPopupSelectComponent` |
| Feedback dialog (new) | `src/ui/agent/components/harness-feedback-dialog/` | `DcfHarnessFeedbackDialogComponent` |
| Command claim chip (new) | `src/ui/agent/components/harness-command-claim-chip/` | `DcfHarnessCommandClaimChipComponent` |
| Catalogue (new) | `src/ui/agent/services/harness-command-directory.service.ts` | `DcfHarnessCommandDirectoryService` |
| Workspace chat (exists) | `src/ui/harness/workspaces/harness-workspace-chat/` | kept |

The feedback dialog posts `POST /sessions/:id/feedback` through the same `AGENT_COMMAND_TRANSPORT`
token and is built on `DcfHarnessModalComponent`. Each new component and service is exported from
`src/ui/agent/index.ts`, the barrel that `public-api.ts` re-exports. `src/frontend/tsconfig.spec.json`
and the `test` target of `src/frontend/angular.json` list `src/ui/agent` specs one by one today: add
the folders of this spec to both. The general glob brings failures of other areas
(`BUG-22-12-2026-11`) and lands with `TICKET-20-12-2026-04`.

## Skills

- `harness-plugin` (repo) - the first-party commands are a built-in bundle using
  `command` contributions plus `registerCommand`.
- `harness-ui-components` (repo) - placement and naming: a plugin owns its UI in
  `plugins/<id>/src/ui`; product-core UI lives in `src/ui` (here the core `src/ui/agent` entry, since no
  plugin owns the command plane); new classes are `DcfHarness<Name><Type>`, existing names are kept;
  server access through an injection token.
- `decaf-angular-consumer` (repo) - the workspace chat screen and the library-first rule.
- `decaf-angular-component` (repo) - the popover (existing), popup select, claim chip and feedback
  dialog in `src/ui/agent/components/`, each with a mandatory `theme.ts`.
- `decaf-angular-styling` (repo) - Tailwind tokens, `dark:` pairs, `dcf-` prefix, and the
  menu geometry from `DESIGN.md`.
- `decaf-angular-testing` (repo) - the `*.spec.ts` beside each component.
- `decaf-angular-renderer` (repo) - the transcript command row reuses the renderer's linked event
  presentation.
- `frontend-design` (global) - the visual pass against the dsh menu.
- `angular` (global) - signals, standalone components, keyboard handling.
- `accessibility-audit` (global) - listbox, `aria-activedescendant`, the dialog focus trap, WCAG
  2.2 AA.
- `typescript` (global) - the `CommandResult` discriminated union and the parser.
- `security-check` (global) - the new routes, redaction, the export size cap and archive paths.
- `vitest` / jest - not loaded. The repo runs jest and `bin/vite-runner.mjs`, and the checks name
  them.
