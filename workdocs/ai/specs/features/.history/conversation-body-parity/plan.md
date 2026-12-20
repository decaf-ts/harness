# conversation-body-parity

**Approved**: 2026-12-20 - user: "depois o planner ver o codigo da regiao para copiar com paridade tanto visual quanto funcionalidade" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The conversation body of the workspace chat (`/workspace/:workspaceId`) does not look or behave like the
reference app the owner chose. Today every message is a bordered bubble with an avatar and an uppercase role
label; the timestamp is a raw ISO string (`2026-12-20T01:01:26.378Z`); markdown is printed as source (```` ``` ````,
`**Done**`); tool calls show as dashed JSON cards that stay `queued` until the session is reopened; there are no
hover actions, no copy, no code-block header, no scroll-to-latest button in the reference look, no approval dock
and no greeting. Evidence: `workdocs/ai/reports/conversation-body-shots/our-conversation-body.png` against the
55 reference pictures and `reference/measures.md` in the same folder.

The user also cannot see how long the model took to answer or what it received before answering. The dsh client
shows a per-turn counter ("Completed in 3s") that opens the turn's inputs and thinking; the reference app has no
such piece. A turn that fails leaves no record at all (`BUG-08-12-2026-04`): reopened, it shows the user message
with no answer and no error.

When this ships, a user reading a conversation sees the reference app's layout, typography, markdown and tool
rows, gets copy and the timestamp by hovering or focusing a message without anything shifting, and sees one
turn timer between their prompt and the answer that counts while the model works, settles as "Completed in Ns",
"Stopped" or "Failed", and opens the inputs, prompts, context and thinking used for that turn.

## Shape

This reuses the shared `src/ui/agent` chat components through their theme-input contract (AD-003), the existing
`chat-telemetry` component for the timer (owner: "essa mesmo"), the durable session log the context ring already
reads, and the terminal-plugin interaction endpoints for approvals. The rules that change an outcome - which
events form a turn, its status, its duration, which entries the panel lists, how markdown is parsed - run in pure
functions (`projectSessionTurns` in `src/shared/session/projections.ts`, the markdown parser in
`src/ui/agent/utils/`) that `tests/unit` can reach, never inside templates.

1. user sends -> `WorkspaceService` (exists) -> `HarnessAgentChatTransport` (exists) - posts `POST /sessions/:id/messages`
2. `AgentLoopService` (exists) - appends and emits turn/start ... turn/end; emitted frames now carry the event ts (door 3); a failed turn appends and emits turn/end with status "failed" and an error (door 2)
3. `HarnessTurnFolder` (exists) - maps SSE frames to run envelopes; tool/result now updates the tool part's status and output; a failed turn/end maps to WORKFLOW_FAILED
4. `AgentChatService` (exists) - folds envelopes into messages and roundtrips (live start, finish, status)
5. `WorkspaceService` (exists) - on session open and when a turn ends reads GET /sessions/:id/events and folds it with `projectSessionTurns` (door 1) into turns; the running turn takes its start from the live roundtrip until turn/end lands
6. `HarnessWorkspaceChatComponent` (exists) - renders per turn: the user message with its hover row, `DcfChatTelemetryComponent` (exists) in its turn variant (door 4) above a 1 px rule, then the assistant message through `DcfChatMarkdownComponent` (door 5), tool rows and the error block; the approval dock above the composer reads pending interactions through `HarnessApiClient` (exists)
7. out: the rendered body; clicking the timer toggles its panel; nothing is persisted by the UI

```mermaid
sequenceDiagram
    participant C as HarnessWorkspaceChatComponent
    participant W as WorkspaceService
    participant T as HarnessAgentChatTransport
    participant L as AgentLoopService
    participant F as HarnessTurnFolder
    participant S as AgentChatService
    participant P as projectSessionTurns
    participant M as DcfChatMarkdownComponent
    participant X as DcfChatTelemetryComponent
    participant A as HarnessApiClient
    C->>W: 1. send(prompt)
    W->>T: 1. send
    T->>L: 1. POST /sessions/:id/messages
    L-->>F: 2. frames with ts, failed turn/end
    F-->>S: 3. run envelopes
    S-->>W: 4. messages + live roundtrip
    W->>P: 5. events of GET /sessions/:id/events
    P-->>W: 5. turns
    W-->>C: 6. turns, messages
    C->>X: 6. turn variant per turn
    C->>M: 6. assistant markdown
    C->>A: 6. pending interactions
    C-->>C: 7. rendered body
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `turn/end.status` meant `done` or `cancelled`; it can now be `failed` (with `error`) - `SessionStatsFold.turnsCompleted` (`projections.ts`), `turnTracking.ts` `latestTurnState`, `sessionTranscript` pending flag, `HarnessTurnFolder` and the SDK/ACP turn consumers branch on `turn/end` today |
| stored data | nothing to migrate: old logs have no failed `turn/end`; a turn with `turn/start` and no `turn/end` that is not the last one reads as `failed` with no message (unknown) |
| readers | the workspace chat timer and panel; the context ring (unchanged); `SessionStatsFold` must still count a failed `turn/end` as completed (it closes the turn) |
| live frames | every emitted agent frame gains `ts` (number); additive, SSE consumers ignore unknown fields |

```mermaid
erDiagram
    Session ||--o{ SessionEvent : "logs"
    SessionEvent ||--o| SessionTurnProjection : "folded into"
    SessionTurnProjection ||--o{ TurnPanelEntry : "lists"
```

New: `SessionTurnProjection` and `TurnPanelEntry` (projection only, never stored); `turn/end.status = "failed"` with
`error: { name, message }` (door 2). One-way constraints: the projection shape is exported from
`@decaf-ts/harness/shared` (door 1).

```mermaid
stateDiagram-v2
    [*] --> live : turn/start
    live --> completed : turn/end status done
    live --> stopped : turn/end status cancelled, or client Stop
    live --> failed : turn/end status failed
    live --> failed : a later turn/start arrives first (unknown failure)
    completed --> [*]
    stopped --> [*]
    failed --> [*]
```

## Surface

None - no route is added or changed. The SSE frame shape gains `ts`, and `turn/end` gains a `failed` status
(Landing doors 2 and 3).

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. per-turn projection exported from `@decaf-ts/harness/shared` | `export function projectSessionTurns(events: readonly SessionEvent[], options: ProjectSessionOptions): SessionTurnProjection[]`; `interface SessionTurnProjection { turnId: string; inputId?: string; startedAt: number; endedAt?: number; durationMs?: number; status: 'live' \| 'completed' \| 'stopped' \| 'failed'; error?: { name?: string; message: string }; model?: string; provider?: string; usage: TokenUsageBuckets; steps: number; entries: TurnPanelEntry[] }`; `type TurnPanelEntry = { kind: 'input' \| 'system' \| 'context' \| 'skills' \| 'reasoning' \| 'tool' \| 'usage'; seq: number; title: string; text?: string; data?: unknown }` | a frontend-only fold next to `sessionTranscript`: the server, SDK and CLI could not reuse it and it could not be tested from `tests/unit` |
| 2. durable failed turn | in the `catch` of `AgentLoopService.runTurn`: `append("turn/end", { turnId, agentId, sessionId, status: "failed", steps, finishReason: "error", usage, error: { name, message } })` then `emit` the same, then rethrow | a client-only failure envelope: a reopened session would still show nothing (`BUG-08-12-2026-04`) |
| 3. live frames carry the event time | `emit(type, payload, ts)` -> frame `{ sessionId, turnId, ts, ...payload }` with `ts` of the appended event (or `Date.now()` for emit-only frames) | client receive time: the live and the reopened duration of the same turn would differ |
| 4. `chat-telemetry` per-turn variant | `variant = input<'strip' \| 'turn'>('strip')`, `turn = input<ChatTelemetryTurn \| null>(null)` where `ChatTelemetryTurn = { status: 'live' \| 'completed' \| 'stopped' \| 'failed'; startedAt: number; durationMs?: number; entries: TurnPanelEntry[]; error?: string }`, `theme = input<Partial<IChatTelemetryTheme>>()` merged with `mergeTheme`; `'strip'` renders today's DOM byte for byte | a new `chat-turn-timer` component: the owner named `chat-telemetry` as the component |
| 5. shared markdown renderer | `src/ui/agent/utils/markdown.ts` (`parseChatMarkdown(source): ChatMarkdownBlock[]`, blocks `paragraph, heading, code, quote, list (nested, ordered/unordered), table, hr`, inline tokens `{ type: 'text' | 'code' | 'strong' | 'em', value }` and `{ type: 'link', value, href }`, a link only when `isSafeHref` passes) + `formatTurnDuration(ms): string` in `src/ui/agent/utils/turnDuration.ts` + `ngx-decaf-chat-markdown` (`DcfChatMarkdownComponent`, input `text`, `streaming`) in `src/ui/agent/components/chat-markdown/`; no `innerHTML`, no new dependency | adding `marked`/`markdown-it` as a direct dependency: installs are forbidden in this flow and they emit HTML strings that need `innerHTML` plus a sanitizer |

- Nothing else in this change is hard to reverse: theme overrides, new inputs with defaults that render today's
  DOM, i18n keys and tokens are reversible.

## Criteria

### S1: messages read like the reference (P1)

The column, the user bubble, the plain assistant text and the hover row match the captures.

**Acceptance Criteria**

1. WHEN a user opens a session with a finished turn at 1920x1080 dark THEN the system SHALL show the body in `workdocs/ai/reports/conversation-body-shots/reference/ref-full-rest-1920x1080.png`
2. The message column SHALL be `min(768 px, region - 32 px)` wide, centred in the transcript, with 18 px between turn items and transcript padding 20 px top, 16 px sides, 0 bottom; it SHALL be 768 px at 1920x1080 and at 1280x800 with the right panel closed, and fill the region minus 32 px at 1280x800 with the right panel open (shell width is not changed)
3. The user message SHALL be a right-aligned bubble `w-fit`, `max-width: min(78%, 560px)`, radius 10 px, padding 10 px 12 px, 14 px / 1.55 line height, raised-surface fill, no border, no avatar, no role label
4. The assistant message SHALL be plain text on the page background over the full 768 px column, 14 px / 22.12 px, no bubble, no avatar, no role label
5. IF a message has no `createdAt` or an unparsable one THEN the system SHALL render no timestamp
   - today 14:05 -> `14:05`; yesterday 09:00 -> `Yesterday · 09:00`; 2026-11-02 -> the localized date and time; `"x"` -> nothing
6. WHEN the pointer is over a user message or focus is inside it THEN the system SHALL show its action row (timestamp 11 px muted at 75 %, then a 28x28 copy button, radius 8 px, 8 px gap) by opacity 0 -> 1 in 150 ms ease-out, CSS only, with no change to any element's box (no layout shift), and SHALL hide it again when the pointer leaves and focus is outside
7. WHILE `prefers-reduced-motion: reduce` the system SHALL show and hide the action rows with no transition
8. The assistant action row SHALL sit 28 px high under the message with the copy button always visible on the last turn and the timestamp shown only on hover or focus-within, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-assistant-message-1920x1080.png`
9. WHEN the user hovers a user message THEN the system SHALL show `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-user-message-1920x1080.png`
10. WHEN the user activates a copy button THEN the system SHALL write the message text (assistant: its markdown source) to the clipboard and show the copied state for 2 s; the button's accessible name SHALL be "Copy message" (user) / "Copy message as markdown" (assistant), translated
11. WHEN a user Tabs through the transcript THEN each action button SHALL receive visible focus and its row SHALL be shown, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-keyboard-focus-1920x1080.png`

### S2: markdown renders (P1)

Assistant text renders as formatted markdown, in the reference's type scale.

**Acceptance Criteria**

12. WHEN an assistant message contains markdown THEN the system SHALL render paragraphs (margin 8 px 0), `h1` subtitle size and `h2`/`h3` 14 px semibold with top margins 14 px / 12 px and bottom 6 px / 4 px, ordered and unordered lists nested at least two levels (indent 16 px, item gap 4 px), blockquote (12 px left padding, 1 px left rule, muted colour, margin 10 px 0), inline code (12 px mono, padding 2 px 5 px, radius 4 px, code fill, link-blue text), links (link-blue, pointer, external ones `rel="noopener noreferrer"` `target="_blank"`) and tables (12 px, header 500 weight muted, cells padding 6 px 10 px, 1 px rules), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-full-rest-1920x1080.png`
13. IF a link target is not `http:`, `https:`, `mailto:` or a relative path THEN the system SHALL render the label as plain text
    - a javascript: target -> text; an https target -> link; ./a.md -> link; a data: target -> text
14. WHILE an assistant message streams the system SHALL render the markdown parsed so far, with an unterminated fence rendered as an open code block, and no raw `` ``` `` text
15. The system SHALL render markdown without `innerHTML` and without a new package dependency
16. The system SHALL render each fenced code block as a 768 px card (radius 10 px, 1 px border, code fill, margin 10 px 0) with a header with the language label on the left and, on the right, wrap and copy controls hidden (opacity 0) until the pointer is over the block or focus is inside it, and the code padded 10 px 12 px, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-code-block-1920x1080.png`
17. WHEN the user activates the code copy control THEN the system SHALL copy the code text only and show "Copied" for 2 s; WHEN the user activates wrap THEN long lines SHALL wrap and the control SHALL read pressed (`aria-pressed="true"`)

### S3: the turn timer (P1)

One timer per turn between the prompt and the answer, live then settled, opening what the model received.

**Acceptance Criteria**

18. WHEN a turn starts THEN the system SHALL show, under the user message and its action row and above a 1 px rule that spans the column, a live counter that reads "Working for 1s", "Working for 2s", ... updated every 1000 ms, with the response rendering under the rule, as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-live-counter-3s-1920x1080.png` in the reference app's type and colours
19. WHEN a turn ends with `status: "done"` THEN the timer SHALL read "Completed in" + the duration and a chevron, 28 px high, 14 px muted text that turns to the foreground colour on hover in 100 ms, padding-bottom 8 px over the 1 px rule, as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-turn-finished-with-tools-1920x1080.png`
20. The duration SHALL be `max(1000, endedAt - startedAt)` floored to seconds and formatted without leading zeros
    - 400 ms -> `1s`; 3 400 ms -> `3s`; 65 000 ms -> `1m 5s`; 3 720 000 ms -> `1h 2m`
21. WHEN a turn ends with `status: "cancelled"` or the user stops it THEN the timer SHALL read "Stopped" with no duration
22. WHEN a turn ends with `status: "failed"` THEN the timer SHALL read "Failed" and the error block SHALL show under the rule with the error message and a Retry button, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-error-turn-1920x1080.png`
23. IF a turn has a `turn/start` and another `turn/start` follows it with no `turn/end` between THEN the projection SHALL give it `status: "failed"` with no error message and the error block SHALL read the translated "The turn ended without a result."
24. IF a turn has no `turn/start` timestamp (messages written without turn events) THEN the system SHALL render no timer for it and SHALL still render its messages
25. WHEN the user activates the settled timer THEN the system SHALL toggle a panel under the rule listing, in log order, the turn's entries: "Input" (the user message), "System prompt" (the `system/message` text, collapsed to its first line until opened), "Context injection · latest-reminder" (the reminder text), "Skill catalog" (when updated in the turn), "Thinking" (reasoning text), one row per tool call (name, arguments, result or error) and "Usage" (input, output, cache read, cache write tokens, model and provider), as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-analysis-expanded-inputs-1920x1080.png`
26. WHEN the user activates the live timer THEN the system SHALL toggle the same panel with the entries recorded so far, as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-live-counter-clicked-1920x1080.png`
27. WHEN the user activates a panel row THEN the system SHALL toggle that row's full body (exact text, monospace for tool arguments and results, scrollable at 320 px max height), as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-context-row-clicked-body-1920x1080.png`
28. The timer SHALL be a `button` with `aria-expanded` and `aria-controls` naming the panel; the live seconds SHALL NOT be announced; a visually hidden `role="status"` `aria-live="polite"` region SHALL announce "Working" once at start and "Completed", "Stopped" or "Failed" once at the end
29. IF a turn's panel has no entries THEN the timer SHALL still show its label and SHALL NOT be expandable (no chevron, `aria-expanded` absent)
30. WHEN a session is reopened THEN every past turn SHALL show the same label and duration it showed live (the duration from the durable `turn/start` and `turn/end` `ts`, within 1 s)
31. WHEN a turn fails on the server THEN the session log SHALL hold a `turn/end` event with `status: "failed"`, `finishReason: "error"` and `error.message`, and the live stream SHALL deliver the same frame
32. Every agent frame on the SSE stream SHALL carry `ts` equal to the durable event's `ts` when the event is appended

### S4: tool rows (P2)

Tool calls render as the reference's rows inline in the answer, and they settle live.

**Acceptance Criteria**

33. Each tool call SHALL render as a 20 px row (padding 2 px 4 px 2 px 0, gap 8 px, 14 px text) with an icon by kind, the tool label and target, and a chevron that is hidden until hover and rotates 90 deg and stays visible when open, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-calls-list-open-1920x1080.png`
34. Consecutive tool calls of one step SHALL fold into one summary row "Ran N tool calls" (plus " · M files changed" when an edit tool succeeded), muted, that opens the list, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-worked-group-open-1920x1080.png`
35. WHEN the user opens a `shell`/`bash_persistent`/`pty` row THEN the system SHALL show the command and its output in a code surface, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-command-expanded-1920x1080.png`
36. WHEN the user opens an `fs_write`/`fs_edit`/`str_replace`/`apply_patch` row THEN the system SHALL show the file path and the change as added/removed lines with `+N -M` counts, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-filechange-expanded-1920x1080.png`
37. WHEN the user opens a tool row of any other tool (including `mcp__*`) THEN the system SHALL show its arguments and result as formatted JSON, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-mcp-expanded-1920x1080.png`
38. WHILE a tool call runs the system SHALL show its row with the spinner and the running label, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-running-expanded-1920x1080.png`
39. WHEN a `tool/result` frame arrives THEN the live tool row SHALL change to succeeded or failed with its output without reloading the session
    - result `isError: false` -> succeeded + output; `isError: true` -> failed + error text; no result before `turn/end` -> stays as the last known status
40. The system SHALL render a tool call of the subagent tools as the reference's sub-agent row (22 px, agent name and task, status), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-subagent-expanded-1920x1080.png`, opening its arguments and final result

### S5: live states, empty state and navigation (P2)

Streaming, thinking, greeting, scroll-to-latest and focus match the captures.

**Acceptance Criteria**

41. WHILE a turn runs and no assistant text has streamed THEN the system SHALL show the thinking state in place of the response, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-thinking-no-output-yet-1920x1080.png`
42. WHILE assistant text streams the system SHALL render it under the rule as it arrives, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-live-running-1920x1080.png`, keeping the timer live above it
43. WHEN a session has no messages THEN the system SHALL show the greeting heading in a 672 px column (`max-w-2xl`), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-empty-greeting-1920x1080.png`
44. WHEN the user scrolls more than 48 px above the bottom THEN the system SHALL show a 28x28 round "Jump to latest" button centred 12 px above the transcript bottom (raised fill, 1 px border), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-scroll-away-bottom-button-1920x1080.png`, and activating it SHALL scroll to the bottom and hide it
45. The workspace transcript SHALL show no download toolbar and no outer card border or fill (the page background shows through)
46. The workspace chat SHALL render no reasoning block inline; reasoning SHALL be reachable only through the timer panel "Thinking" row

### S6: approval dock (P3)

A pending tool approval of the open session shows above the composer with its decisions.

**Acceptance Criteria**

47. WHILE the open session has a pending terminal approval THEN the system SHALL show the dock above the composer (744 px, padding 2 px 4 px, translucent surface) with the request text and Deny / Allow once buttons (28 px, 12 px 500 weight, primary filled for Allow once), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-approval-request-1920x1080.png`
48. WHEN the user activates Allow once or Deny THEN the system SHALL post the answer to `POST /terminal/interactions/:id/answer`, remove the dock and keep focus on the composer textarea
49. IF the terminal plugin is not enabled or the request fails THEN the system SHALL show no dock and SHALL NOT log a console error

### S7: light palette and narrow widths (P2)

The same body works in light and at narrow widths.

**Acceptance Criteria**

50. WHEN the palette is light (`.dcf-palette-dark` absent) THEN every surface, text and rule of S1-S6 SHALL use the light value of the same `--dcf-harness-*` token, with text contrast at least 4.5:1
51. WHEN the chat region is 390 px wide THEN the column SHALL fill the region minus 32 px, tables SHALL scroll horizontally inside their block, no label of the timer or the action rows SHALL wrap, and the page SHALL not scroll horizontally

## Out of scope

| Excluded | Why |
| --- | --- |
| Composer | delivered by `harness-chat-pixel-parity` |
| Fast mode, model/effort server delivery | open tickets `TICKET-19-12-2026-01`, `TICKET-20-12-2026-01`, `TICKET-20-12-2026-02` |
| The paused regression-test round (`.claude/worktrees/chat-regression-tests`) | owner: separate round |
| Regression tests for this delivery | owner's flow: deferred to a later round; each check states a proof that round turns into a test |
| Tool schemas and the post-hook request in the timer panel | not recorded in the session log (`SURVEY.md`); needs a `request/header` producer - owner question Q1 |
| A server endpoint to stop a running turn | none exists; Stop stays client-side (`Stopped` label) - ticket |
| Roll back and fork buttons on the assistant action row | owner question Q2 |
| The changed-files card ("1 File Changed", Review) under the answer | no diff-review surface exists in the harness UI - ticket |
| Queued-message and plan states | not captured by the reference capture |
| Nested sub-agent transcript inside the sub-agent row | the child session is not linked from the parent log today - ticket |
| Usage pill and Context tab of dsh | the panel shows the turn's usage; the session Context tab is a separate surface |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Timer label copy | dsh words: "Working for Ns" live, "Completed in Ns", "Stopped", "Failed"; the reference's look (14 px muted, chevron, hover to foreground) | owner: the timer comes from dsh, its look from the reference app; dsh's live word "Deep diving" reads as jargon | n |
| Live counter position | same slot as the settled one (above the rule) instead of dsh's line at the end of the turn | owner: the turn time sits above the line between prompt and response; one slot avoids a layout jump when the turn settles | n |
| The reference's "Worked for 42s" fold | replaced by the timer; tool rows stay inline in the answer | the two pieces sit in the same place and both open the turn's process; the owner asked for the dsh one | y - AD-007 |
| Reasoning in the main timeline | not inline; in the timer panel "Thinking" row | the reference hides it (`SURVEY.md`) and dsh shows it under the turn process | n |
| Failed turn without `turn/end` in old logs | `failed` with no message when a later `turn/start` follows; still `live` when it is the last turn | no durable failure record exists before door 2 | n |
| Markdown subset | CommonMark blocks listed in AC 12 plus GFM tables; no HTML blocks, no images, no footnotes | the capture draws exactly these; raw HTML is a security risk | n |
| Approval dock data | terminal plugin interactions of the open session (`kind: approval`), polled on session open and refreshed from `interaction/event` | the only approval source the harness has (`SURVEY.md`) | n |

**Open questions:**

- Q1 (`open`): record tool schemas and the final request (a `request/header` producer) so the timer panel can show them? Default: not in this delivery; the panel lists what the log records.
- Q2 (`open`): add "Roll back to here" (rewind the next user message, `POST /sessions/:id/rewind` exists) and "Fork" to the assistant action row? Default: copy only in this delivery.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Worked for 42s ›" turn header (reference) | the dsh turn timer ("Completed in 3s") in that place, above a 1 px rule | y - AD-007 |

## Sources

- Owner request (2026-12-20) - binding - pixel and behaviour parity of the chat area with the reference app, hover and non-hover; the dsh turn timer above the line between prompt and response, opening the inputs and thinking; `chat-telemetry` is the component, placed elsewhere
- ![ref-full-rest](../../../reports/conversation-body-shots/reference/ref-full-rest-1920x1080.png) - binding - the 55 reference pictures and `reference/measures.md` in `workdocs/ai/reports/conversation-body-shots/reference/`: every state of S1, S2, S4, S5, S6
- ![dsh-turn-finished](../../../reports/conversation-body-shots/dsh/dsh-turn-finished-with-tools-1920x1080.png) - binding - the 44 dsh pictures and `dsh/measures.md`: placement, states and panel of the turn timer (S3); its colours and font are not binding (the reference's are)
- `workdocs/ai/artifacts/BUG-08-12-2026-04-failed-turn-has-no-turn-end.md` - binding - the failed-turn record (AC 22, 31)
