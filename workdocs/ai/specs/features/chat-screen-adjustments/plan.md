# Chat screen adjustments

**Approved**: 2026-12-21 - user: "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The owner's chat-screen review (ai-memory `notes/harness-chat-screen-fixes.md`, 2026-12-21, five
items; screenshots 7-11 not stored in the repository) finds the workspace chat unusable in five
ways:

- The page scrolls instead of the chat: at 1300x920 the Ionic `ion-content` shadow scroller has
  `scrollHeight 980` against `clientHeight 873` (107 px of page scroll) and scrolling it moves the
  composer top from 721 to 614. The chat root is a viewport guess
  (`harness-workspace-chat/theme.ts:47` `h-[calc(100dvh_-_134px)]`) inside the library fullscreen
  page wrapper (`min-h-screen` + `py-7.5`, `AppRoutes.ts:55-66`), so the page overflows and the
  chat leaves a 57-71 px band below the composer. The user has to scroll the page and loses the
  composer; the request is composer fixed at the bottom and scroll only on the chat content.
- The attach-file button draws a copied CSS-mask glyph of the mynaui Plus
  (`/assets/harness/icons/plus.svg`, `harness-workspace-chat/theme.ts:106-107`) instead of the
  Tabler "plus" icon the rest of the harness uses.
- Nothing below the composer shows the working folder, the Local indicator or the git branch;
  the user cannot see where the session works or on which branch.
- Turn activity is not shown: after a real model turn with tools the chat renders the user
  message, an inline tool row and the reply; there is no collapsible "Completed in Ns" header
  above a divider, no "Injected context" group with one row per injection (AGENTS.md,
  runtime-context, skill-catalog, time-context, latest-reminder), no expandable producer body, no
  duration on a reopened session, and a failed turn leaves no durable `turn/end` record.
  `TICKET-21-12-2026-05` holds the archived timer/panel slices (S3a/S3b); the owner item 4 and
  screenshot 9 answer its placement question: placement A, the timer line under the user prompt
  above the divider.
- Chat navigation is missing: long conversations have no rail of short marks one per user message
  and no hover card with the message title and a three-line reply preview to jump between turns.

Who pays: every workspace chat user. When this ships the composer and footer stay fixed at the
bottom while only the transcript scrolls; the attach button uses the Tabler plus; the footer
shows the folder, Local and the git branch; each turn shows its live/settled duration, a
collapsible injected-context group (each row opening its monospace body) and tool rows before the
reply, live and after reopening, with failed turns durable; and a rail of marks previews and
jumps to each user message.

## Shape

This reuses the shared session projection layer for the turn fold (one pure rule set for live
and reopened turns), the existing `DcfChatTelemetryComponent` for the timer and panel
(`chat-telemetry` was the owner's named component), the existing `DcfChatToolComponent` row for
tool calls, the existing workspace registry and the existing lazily imported
`@decaf-ts/integrations/devops/git` `GitService` for the branch, and the existing chat components
for the composer/footer; only the chat navigation rail is a new shared component. The rules that
change an outcome (turn duration/status/entries, injected-context labels, branch resolution,
navigation previews) run in `src/shared/session/projections.ts`, `src/core/agent/AgentLoopService.ts`
and the angular components, reachable from `tests/unit` and the browser walks.

1. `AppRoutes` (exists) + `WorkspacePageModel` (exists) mount `HarnessWorkspaceChatComponent`
   (exists) in the continuation `main` slot; the workspace route's page wrapper becomes
   height-constrained so the chat root fills the shell main region.
2. `HarnessWorkspaceChatComponent` (exists) lays out the chat root `h-full min-h-0`: the
   `DcfChatConversationComponent` (exists) transcript is the only vertical scroller, the
   `DcfChatComposerComponent` (exists) and a new footer row stay fixed below; its attach slot
   renders `DcfChatAttachmentInputComponent` (exists) without the workspace `glyph` override so
   `DcfChatIconComponent` (exists) draws the Tabler `plus`.
3. The footer row reads the active workspace from `WorkspaceService` (exists); on workspace change
   `WorkspaceService` calls `GET /workspaces/:workspaceId/branch` -> `WorkspaceController`
   (exists) -> `WorkspaceRegistry` (exists) branch read -> `GitService` (exists, lazy import).
4. `AgentLoopService` (exists) appends `system/message` carrying the new sections field (door 1),
   appends and emits a failed turn-end payload (door 2), and emits live agent frames carrying the
   timestamp field (door 3); `SseBridgeService` (exists) forwards them to the client.
5. History `GET /sessions/:id/events` and the live frames normalize into `projectSessionTurns`
   (door 4) in `src/shared/session/projections.ts`, exported from `@decaf-ts/harness/shared`;
   `WorkspaceService` (exists) holds the active session's turns for the chat.
6. `HarnessWorkspaceChatComponent` (exists) renders each turn's `DcfChatTelemetryComponent`
   (exists, door 5, `variant="turn"`) between the user message and the assistant message: the
   header button and divider, the collapsible injected-context group with expandable bodies,
   then the existing `DcfChatToolComponent` (exists) rows and the `DcfChatMessageComponent`
   (exists) reply.
7. `HarnessWorkspaceChatComponent` (exists) derives `ChatNavigationItem[]` from the transcript
   and mounts `DcfChatNavigationComponent` (door 6) in the trailing gutter; its `navigate`
   output scrolls the matching user message into the transcript viewport.
8. out: the browser renders the fixed composer, footer, turn activity and rail; reopening reads
   the durable log and the same fold shows the same durations and rows.

```mermaid
flowchart TD
    R["AppRoutes / WorkspacePageModel (exists)"] -->|1| CHAT["HarnessWorkspaceChatComponent (exists)"]
    CHAT -->|2| CONV["DcfChatConversationComponent (exists)"]
    CHAT -->|2| COMPOSER["DcfChatComposerComponent (exists)"]
    CHAT -->|2| ATTACH["DcfChatAttachmentInputComponent (exists)"]
    ATTACH -->|2| ICON["DcfChatIconComponent (exists)"]
    CHAT -->|3| WSV["WorkspaceService (exists)"]
    WSV -->|3| WCTRL["WorkspaceController (exists)"]
    WCTRL -->|3| WREG["WorkspaceRegistry (exists)"]
    WREG -->|3| GIT["GitService (exists)"]
    LOOP["AgentLoopService (exists)"] -->|4| SSE["SseBridgeService (exists)"]
    LOOP -->|5| FOLD["projectSessionTurns (door 4)"]
    SSE -->|5| FOLD
    FOLD -->|5| WSV
    CHAT -->|6| TEL["DcfChatTelemetryComponent (door 5)"]
    CHAT -->|6| TOOL["DcfChatToolComponent (exists)"]
    CHAT -->|6| MSG["DcfChatMessageComponent (exists)"]
    CHAT -->|7| NAV["DcfChatNavigationComponent (door 6)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `turn/end.status` gains `"failed"` (AD-008); `system/message.payload` gains `sections`; live agent frames gain `ts`; a workspace gains a branch read (`GET /workspaces/:workspaceId/branch`) |
| stored data | additive payload fields on newly appended events only (`system/message.sections`, failed `turn/end`) - no backfill; old logs without `sections` fall back to one `System prompt` row |
| readers | workspace chat transcript and turn panel (`harness-session-transcript.ts`, `HarnessWorkspaceChatComponent`), `turnTracking.ts`, `SessionStatsFold`, `SessionQueryService` and SDK/CLI turn consumers branch on `turn/end` status; `WorkspaceService` footer and rail; `harness-event-mapping.ts` live fold |

```mermaid
erDiagram
    SessionEvent ||--o{ PromptSection : "system/message carries"
    SessionEvent ||--o{ TurnProjection : "turn/start and turn/end bound"
    TurnProjection ||--o{ TurnPanelEntry : "folds"
```

New: `PromptSection` entries on `system/message` (door 1), the `failed` status on `turn/end`
(door 2) and the live frame `ts` (door 3); no new table or persisted entity.

```mermaid
stateDiagram-v2
    [*] --> live : turn/start
    live --> completed : turn/end done
    live --> stopped : turn/end cancelled
    live --> failed : turn/end failed or later turn/start
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:workspaceId/branch` | none | `{ branch: string or null }` | 200; 404 unknown workspace | anyone (API auth guard applies when a bearer token is configured, as on every workspace route) |

No other route changes; `GET /workspaces` and `GET /workspaces/:id/status` keep their shapes.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. `system/message` payload sections | `{ message: LlmMessage; sections?: Array<{ name: string; text: string }> }` appended by `AgentLoopService`, `text` the rendered section text the model received; the fold emits one `context` entry per section | parsing the concatenated `message.content` in the UI - loses producer names and breaks on prompt text containing the markers; a new `context/injection` event per section - a new event type, extra rows and replay ordering |
| 2. durable failed turn | in the `AgentLoopService.runTurn` catch: append and emit `turn/end` `{ turnId, agentId, sessionId, status: "failed", steps, finishReason: "error", usage, error: { name, message } }` then rethrow | client-only failure envelope - a reopened session shows nothing (`BUG-08-12-2026-04`; AD-008) |
| 3. live frame timestamp | `emit(type, payload, ts)` -> frame `{ sessionId, turnId, ts, ...payload }` with the appended event's `ts` (or `Date.now()` for emit-only frames) | client receive time - live and reopened durations of the same turn differ |
| 4. shared turn fold | `export function projectSessionTurns(events: readonly SessionEvent[], options: ProjectSessionOptions): SessionTurnProjection[]`; `SessionTurnProjection` with fields `turnId: string`, `inputId?: string`, `startedAt: number`, `endedAt?: number`, `durationMs?: number`, `status` one of `"live"`, `"completed"`, `"stopped"`, `"failed"`, `error?: { name?: string; message: string }`, `model?: string`, `provider?: string`, `usage: TokenUsageBuckets`, `steps: number`, `entries: TurnPanelEntry[]`; `TurnPanelEntry` with `kind` one of `"input"`, `"system"`, `"context"`, `"skills"`, `"reasoning"`, `"tool"`, `"usage"`, plus `seq: number`, `title: string`, `text?: string`, `data?: unknown` | frontend-only fold next to `sessionTranscript` - the server, SDK and CLI cannot reuse it and `tests/unit` cannot reach it (AD-009) |
| 5. `chat-telemetry` turn variant | `variant = input<"strip" or "turn">("strip")`, `turn = input<ChatTelemetryTurn or null>(null)`, `theme = input<Partial<IChatTelemetryTheme>>()` merged with `mergeTheme`; `ChatTelemetryTurn` fields `status` one of `"live"`, `"completed"`, `"stopped"`, `"failed"`, `startedAt: number`, `durationMs?: number`, `entries: TurnPanelEntry[]`, `error?: string`; `'strip'` renders today's DOM byte for byte | a new `chat-turn-timer` component - the owner named `chat-telemetry` as the component |
| 6. shared chat navigation API | new `DcfChatNavigationComponent` (`ngx-decaf-chat-navigation`, exported from `@harness/agent`) with `items = input<ChatNavigationItem[]>([])`, `activeId = input<string or null>(null)`, `navigate = output<string>()`; `ChatNavigationItem = { id: string; title: string; preview: string }` | a workspace-only inline rail - not reusable by other chat surfaces and bypasses the shared chat component area (binding decision 7) |
| 7. branch endpoint | `GET /workspaces/:workspaceId/branch` -> 200 `{ branch: string or null }`, 404 unknown workspace | adding `branch` to every `WorkspaceView` of `GET /workspaces` - a git probe per workspace on every list; reading `.git` in the client - the path is server-side only |

Nothing else in this change is hard to reverse: layout/theme classes, footer row, rail component
inputs, timer copy keys and translated labels.

## Criteria

### S1: Chat fills the main region and only the transcript scrolls (P1)

The workspace chat fills the shell main region; the transcript is the only vertical scroller and
the composer and footer stay fixed.

**Acceptance Criteria**

1. The workspace chat root (`[data-testid="workspace-chat"]`) SHALL fill the shell main region:
   its bounding-box bottom equals `[data-testid="root-shell-main"]` bottom within 1 px at
   1300x920 and at 390x844.
2. WHILE the transcript has more content than its viewport, `[data-slot="transcript"]` SHALL be
   the only vertically scrollable element in the chat screen: the Ionic `ion-content` shadow
   `.inner-scroll` and `[data-testid="root-shell-main"]` have `scrollHeight == clientHeight`, and
   `[data-slot="transcript"]` has `scrollHeight > clientHeight` with computed `overflow-y: auto`.
3. WHEN the user scrolls the transcript to its top and to its bottom THEN the composer and footer row SHALL
   keep the same bounding box (within 1 px) and stay inside the viewport.
4. WHILE the window is 390x844 with a long transcript THEN the invariants of AC 1-3 SHALL hold:
   no page scroll, the transcript scrolls, the composer and footer are visible, and
   `document.scrollingElement.scrollWidth <= innerWidth`.
5. WHEN the session has no messages THEN the greeting SHALL still render in the conversation area
   and the composer SHALL sit at the bottom of the chat region with no page scroll.

### S2: Attach-file button draws the Tabler plus (P1)

The attach-file control uses the library Tabler plus icon instead of the copied mask glyph.

**Acceptance Criteria**

6. The attach-file button (`[data-action="attach"]`) SHALL render `ngx-decaf-chat-icon`
   `name="plus"` resolving to the library Tabler `tabler-plus` symbol at 14 px, and SHALL NOT
   render an element with a CSS mask of `/assets/harness/icons/plus.svg`.
7. The attach button SHALL keep its translated accessible name
   (`harness.workspace.composer.attach`: "Attach a file" / "Anexar um arquivo"), visible
   tooltip/title, 28 px target and click-to-pick behaviour (choosing a file stages the attachment
   pill).

### S3: Composer footer with folder, Local and branch (P1)

Below the composer one compact row shows the working folder, the Local indicator and the git
branch.

**Acceptance Criteria**

8. WHEN a workspace is active THEN below the composer the chat SHALL render one footer row in
   this order: folder icon + the workspace folder name (active workspace `title`), laptop icon +
   "Local", branch icon + the current git branch; muted foreground; 13 px text, 14 px icons,
   8 px icon-to-label gap and 20 px between the three items (measured from owner screenshot 8);
   row height at most 24 px with a 12 px top margin under the composer card.
9. WHEN the branch name does not fit on one line THEN the branch label SHALL stay on one line and
   truncate with an ellipsis keeping the first and last segments (shape
   `spec/harness-ui...and-elements`) while `title` and the accessible name hold the full branch
   name, with no layout shift.
10. IF the active workspace is not a git repository or its branch cannot be read THEN the system SHALL
    omit the branch item (folder and Local remain) and SHOW no error banner, toast or console
    error.
11. WHEN the active workspace changes THEN the footer SHALL update to the new folder name and
    branch; switching session inside the same workspace keeps the same footer.
12. WHEN a client calls `GET /workspaces/:workspaceId/branch` THEN the server SHALL return `200`
    with `{ branch: string | null }` where `branch` equals `git rev-parse --abbrev-ref HEAD` for
    the workspace path (`"task/genui-2f58d598"` for this worktree) or `null` when the path is not
    a git repository; IF the workspace id is unknown THEN `404`.
13. The footer SHALL use the library Tabler folder, device-laptop and git-branch glyphs (14 px)
    and a translated "Local" label in both catalogues (en `Local`, pt `Local`); the branch label
    SHALL carry the translated accessible name ("Branch" / "Branch").

### S4: Turn activity - timer header, injected context, tool rows (P1)

Each turn renders a collapsible timer header above a 1 px divider; its panel lists the turn's
injected context, and the turn's tool rows and reply follow in the same disclosure style.

**Acceptance Criteria**

14. WHEN a turn has both `turn/start` and `turn/end` THEN the chat SHALL render between the user
    message and the assistant reply a button 28 px high, 14 px muted text turning to the
    foreground on hover in 100 ms, 8 px padding-bottom over a 1 px divider spanning the message
    column, with a chevron and the settled label "Completed in Ns" (en) / "Concluído em Ns"
    (pt); the duration is `max(1000, endedAt - startedAt)` floored to seconds without leading
    zeros (`400 ms -> 1s`, `3400 ms -> 3s`, `65000 ms -> 1m 5s`, `3720000 ms -> 1h 2m`).
15. WHILE the turn runs the header SHALL read "Working for Ns" (en) / "Trabalhando há Ns" (pt),
    updated every 1000 ms; the changing seconds SHALL NOT be announced; a visually hidden
    `role="status" aria-live="polite"` region SHALL announce "Working" once at start and
    "Completed", "Stopped" or "Failed" once at the end.
16. WHEN a turn ends cancelled or stopped THEN the header SHALL read "Stopped"; WHEN a turn fails
    THEN it SHALL read "Failed" and the error block with its message and Retry SHALL show under
    the divider; IF the failed turn carries no error message THEN the block SHALL read the
    translated "The turn ended without a result."
17. WHEN a turn has no `turn/start` timestamp THEN no timer SHALL render for it and its messages
    SHALL render as today.
18. WHEN the user activates the timer header THEN the system SHALL toggle (`aria-expanded` /
    `aria-controls`) a panel under the divider listing the turn's injected context: a collapsible
    "Injected context" group (en) / "Contexto injetado" (pt) with one row per injection in log
    order - instruction files by display name (for example `AGENTS.md`), the runtime sections
    grouped as `runtime-context`, the time section as `time-context`, a skill catalog update as
    `skill-catalog` when the turn records one, and the latest reminder as `latest-reminder` when
    the turn records one; each row reads "Injected context · <producer>" (pt
    "Injeção de contexto · <producer>").
19. WHEN the user activates an injection row THEN the row SHALL expand to a body card with a
    header `<producer> · loaded` (pt `<producer> · carregado`) and a monospace, scrollable,
    focusable panel (max-height 141 px, `overflow: auto`, `tabindex="0"`) holding the exact
    injected text (for `AGENTS.md` the file content the model received); a second activation
    SHALL collapse the body.
20. IF a turn's system message was recorded without per-section metadata THEN the panel SHALL
    show a single "System prompt" row with the recorded system message text (older logs).
21. The turn's tool calls SHALL render in the same disclosure-row style between the injected
    context group and the reply, each with icon, label, target, chevron and expandable
    arguments/result or diff (the existing tool row), and the assistant reply text SHALL follow
    them.
22. WHEN the user reopens a session THEN every past turn SHALL show the same duration (from the
    durable `turn/start` and `turn/end` `ts`, within 1 s of the live value) and the same
    injected-context and tool rows as it showed live.
23. WHEN a turn fails on the server THEN the durable session log SHALL hold a `turn/end` event
    with `status: "failed"`, `finishReason: "error"` and `error.message`, the live SSE stream
    SHALL deliver the same frame, and a turn followed by a new `turn/start` without `turn/end`
    SHALL project as `failed` with no error message; a healthy turn after a failed one SHALL NOT
    mark the failed turn interrupted.
24. Every live agent SSE frame SHALL carry `ts` equal to the appended durable event's `ts` when
    the event is appended (or `Date.now()` for emit-only frames), so the live duration matches
    the reopened duration within 1 s.
25. The timer and panel SHALL operate from the shared pure fold
    `projectSessionTurns(events, options)` exported from `@decaf-ts/harness/shared`, whose
    `SessionTurnProjection` carries `turnId`, `inputId?`, `startedAt`, `endedAt?`, `durationMs?`,
    `status`, `error?`, `model?`, `provider?`, `usage`, `steps`, `entries`.
26. The fold `projectSessionTurns` SHALL map `turn/end` status `done -> completed`,
    `cancelled -> stopped`, `failed -> failed`, an unclosed tail `live`, and a `turn/start` that
    replaces an unclosed turn `failed` with no error; entries SHALL list `input`, one `context`
    row per `system/message.payload.sections` entry (titles mapped as in AC 18, `text` the
    rendered text), a `context` row for `context/latest-reminder`, a `skills` row for
    `skills/catalog-update`, reasoning rows, `tool` rows (name, arguments, result or error) and
    a `usage` row (input, output, cache read, cache write, model, provider) in log order.
27. The timer header and every row/body control SHALL be keyboard operable (Tab focuses,
    Enter/Space activates), show a visible focus ring, and respect `prefers-reduced-motion` (no
    hover or chevron transitions).
28. WHILE the palette changes every timer, divider, row and body surface SHALL use the
    `--dcf-harness-*` tokens with text contrast at least 4.5:1 in `.dcf-palette-dark` and in light;
    at 390 px width labels SHALL NOT wrap and the page SHALL NOT scroll horizontally.
29. The component `chat-telemetry` (`ngx-decaf-chat-telemetry`) SHALL render its `'strip'` variant byte for
    byte as today when `variant` is absent or `'strip'`, and the `'turn'` variant for the timer
    header, divider, panel, injected-context group and expandable rows; its `theme` input SHALL
    merge over the default theme.

### S5: Chat navigation rail (P1)

A rail of short marks beside the chat previews each user message and its reply, and jumps to the
message when activated.

**Acceptance Criteria**

30. WHEN at least two user messages exist and the chat gutter is at least 48 px THEN the chat SHALL show
    a vertical rail of short horizontal marks in the trailing gutter, one mark per user message, fixed
    10 px pitch, marks 20 x 2 px (inactive 60% scale, active full width in the foreground colour); the
    rail SHALL hide when fewer than two user messages exist, when the gutter is narrower than 48 px,
    and at 390 px width.
31. WHEN the pointer hovers a mark or keyboard focus reaches it THEN the system SHALL show a
    preview card to the left of the rail (300 px wide, max-height 100 px, padding 10 px 12 px,
    elevated surface, 14 px radius): the user message title on one line truncated with an
    ellipsis (13 px medium) and, 4 px below, the reply preview clamped to three lines (12 px
    muted); the card SHALL hide when the pointer leaves and focus leaves; an empty reply SHALL
    show only the title.
32. WHEN the user activates a mark THEN the transcript SHALL scroll the matching user message
    into view at the top of the transcript scroller and the mark SHALL become active
    (`aria-current="true"`); the active mark SHALL track the user message at the top area of the
    transcript while scrolling; hovering or focusing a mark SHALL NOT change the active mark.
33. The rail SHALL render every mark as a `button` with a translated accessible name naming its position and
    title ("Jump to message N: <title>"), full keyboard operation (Tab, Enter, Space), a visible
    focus ring, and `prefers-reduced-motion` respected for preview and scroll motion.
34. WHILE a new user message arrives and its reply streams THEN the rail SHALL add the matching
    mark and update its title and preview from the live transcript; the count and width hiding
    rules of AC 30 SHALL follow the live state.
35. The rail SHALL be a reusable shared component `ngx-decaf-chat-navigation`
    (`DcfChatNavigationComponent`, exported from `@harness/agent`) with
    `items = input<ChatNavigationItem[]>([])`, `activeId = input<string | null>(null)` and
    `navigate = output<string>()`; `ChatNavigationItem` is
    `{ id: string; title: string; preview: string }`.

## Out of scope

| Excluded | Why |
| --- | --- |
| approval dock above the composer | open `TICKET-21-12-2026-06` |
| rollback and fork actions on the assistant row | open `TICKET-21-12-2026-07` (owner question Q2) |
| tool schemas and request/header snapshot in the panel | open `TICKET-21-12-2026-04` |
| queued-message persistence | open `TICKET-21-12-2026-08` |
| library (`@decaf-ts/for-angular`) source changes | read-only from this repository; changes stay in `src/ui` and `src/frontend` |
| sidebar, settings, branding and route-menu surfaces | other specs; not part of the five items |
| lazy history paging for the navigation rail | the workspace chat loads the durable session log as today |
| nested subagent transcript rendering | child sessions are not linked from the parent log today |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| timer placement | placement A: "Completed in Ns" header under the user message and above the 1 px divider, with the reply below | owner note item 4 and screenshot 9 answer `TICKET-21-12-2026-05`'s open question; AD-007 | y |
| tool rows in the turn | tool calls stay inline in the assistant message below the injected-context group, in the same disclosure style, not duplicated in the panel | keeps the delivered S4 rows and avoids showing each call twice | n |
| injected context labels | instruction files by display path (`AGENTS.md`), the runtime sections grouped as `runtime-context`, session time as `time-context`, latest reminder as `latest-reminder`, skill catalog update as `skill-catalog`; old logs show one `System prompt` row | our prompt assembly splits what the reference draws as one runtime context; the labels match the owner screenshot shape | n |
| panel default state | the timer header toggles the panel; the inject-context group starts expanded when the panel opens; each injection body starts collapsed | archived AC 25/26 toggles the panel on activation; screenshot 9 shows the group open and screenshot 10 shows one body open | n |
| duration format | `max(1000, endedAt - startedAt)` floored to seconds: `3s`, `1m 5s`, `1h 2m` | archived S3 AC 20; AD-007 | y |
| branch source | new additive `GET /workspaces/:workspaceId/branch` using the lazily imported `GitService` already used by `BranchCoordinator`; no new dependency or plugin | the workspace registry and branch coordination live in harness core; the projects plugin's `defaultBranch` is not the current branch | n |
| "Local" label | translated static label ("Local" in en and pt) beside the laptop icon | every registered workspace is a local server folder; the label marks the local workspace mode | n |
| layout scope | the height/scroll fix applies to the workspace chat route's page wrapper and chat root; other pages keep their current wrapper | the defect is on the workspace chat; the library page template is read-only | n |
| branch truncation | keep the first and last segments with a middle ellipsis and the full name in `title`/aria-label | matches the reference shape `spec/harness-ui...and-elements` in owner screenshot 8 | n |
| nav rail side | trailing (right) gutter, preview card to the left of the mark | owner screenshot 11 shows the card left of the marks; "on the side of the chat" | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the owner screenshots and note; where the harness prompt assembly has
no one-to-one producer (it splits runtime sections), the rows follow the grouping in Assumptions.

## Sources

- ai-memory `notes/harness-chat-screen-fixes.md` (owner, 2026-12-21) - binding - the five items and the owner rules (reuse existing components; README updates)
- owner approval 2026-12-21: "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" - binding
- `workdocs/ai/artifacts/TICKET-21-12-2026-05-per-turn-timer-and-its-panel-spec-slices.md` - binding for S4 scope (S3a/S3b); its placement question is answered by owner item 4 (placement A)
- `workdocs/ai/specs/STATE.md` AD-007, AD-008, AD-009 - active decisions for the turn timer, the durable failed turn and `projectSessionTurns`
- owner screenshots 7 (chat screen), 8 (footer row), 9 (turn activity), 10 (expanded injection), 11 (chat navigation), 2026-12-21, not stored in the repository - binding
- the owner's orchestrator-style reference application (read-only, never named in repository files) - binding for the chat navigation behaviour
