# DcfHarnessChatToolComponent

`ngx-decaf-harness-chat-tool` renders a tool call with its lifecycle state and optional payload details.
The component owns disclosure presentation; the caller owns tool execution and the supplied data.

## Consumer API

Import `DcfHarnessChatToolComponent` from `@decaf-ts/harness-chat/ui`.

| Member | Kind | Purpose |
| --- | --- | --- |
| `name`, `title` | input signals | Tool name and optional heading override. |
| `state` | input signal | `input-streaming`, `input-available`, `output-available`, `output-error` or `output-denied`. |
| `toolInput`, `toolOutput`, `error` | input signals | Optional serialized payloads and visible error text. |
| `open` | input signal | Initial and externally synchronized disclosure state. |
| `canOpenTalk` | input signal | Draws the conversation action only when the host takes an agent's conversation. |
| `openTalk` | output | Emits the task id of the asked agent whose conversation the host opens. |
| `toggle` | output | Emits the new expanded state once per activation. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | component contract signals | Shared Decaf component values. |

## Rendering and accessibility

- State, tone, status icon, and labels come from the validated `theme.ts` and translated catalog.
- The details action uses `ngx-decaf-button` and `ngx-decaf-icon`; its accessible name,
  expanded state, and controls reference reach the inner button.
- Payload panes use keyboard-scrollable `pre` elements. Errors remain visible when collapsed.
- `NgxMediaService` synchronizes the host palette unless `enableDarkMode` is false.
- Visual styles use Tailwind classes from `theme.ts`; the component stylesheet has no active rules.

## Do not regress

- Keep every upstream state name and the controlled `open`/`toggle` behavior.
- Keep an error visible even while the details disclosure is closed.
- Omit empty panes and the disclosure action when no details exist.
- Keep all defaults under `component.agent.chat_tool` in both catalogs.

## Verification

`tool.component.spec.ts` preserves the 12 upstream behavior tests and adds the eight generic
component checks for signals, theme slots, computed styles, dark palette, library controls,
translated names, focus, and target size. `src/stories/agent/chat-tool.stories.ts` ports all six
upstream stories and includes state and dark mode coverage.

## Row variant

`theme` accepts a partial `IChatToolTheme` merged by `mergeTheme`. `variant="row"` renders the
conversation-body row, in the look of the skill row: a borderless line (`chatLine` of `ui/theme/line.ts`) with a
kind icon, label, target and, right after the text, a chevron that rotates when open. The line opens an
`ngx-decaf-card` named by `aria-controls`, with the title on top and monospace text blocks (`chatBlock`) that
scroll inside a bounded height, chosen by `chatToolKind`: shell commands show the command and then the output,
edit tools show the path and `+N -M` counts and then the removed and added lines, and every other tool (subagent
calls included, whose line shows the agent name from the tool result when present, else the `agent` argument
resolved by `HARNESS_CHAT_AGENTS`, else the input label, then the task and status) shows formatted `Arguments` and then `Result` JSON
through `formatToolValue`. A `task_talk` or `task_code` call is a subagent row too: its line names the asked agent
(of `task_code` without one, the `agent` of its answer) and shows what was asked (`prompt`, else `message`, else
`title`); once it succeeds its status is the translated `harness.workspace.tools.status.asked` ("Asked"), a
refused or failed call shows the translated failed label and the reason in the card. The opened card of a
subagent row whose parsed output carries a text `taskId` and that did not fail ends with the row `bodyActions`,
an `ngx-decaf-button` `data-testid="chat-tool-open-talk"` (`harness.workspace.tools.openTalk`) when the input
`canOpenTalk` is true; it emits that id through `openTalk` and knows nothing else. `subagent_spawn` with an
agent, `task_talk` and `task_code` carry it; a call without a `taskId` or a failed one has no action. A `todo_write` or `todo_read` call that ended well shows its list as a table
(`../plan-table`) in place of the title and the JSON; while it runs, when it fails or when the list cannot be read
whole, the JSON stays. A failed call shows its error in the danger colour at the bottom of the card. Edit
counts come from `chatToolDiff`. Running states show a spinner and the translated running label; failed states show the translated failed label in the danger colour instead of the running label or edit counts. Tool input arguments may be an object or a JSON-encoded string (the durable/live tool-call shape); the row helpers parse the string before reading target path/command, diff lines and subagent fields. The exported
helpers `chatToolKind`, `chatToolTarget`, `chatToolEditPath` and `chatToolDiff` are pure and shared
with the tool-group summary in `chat-message`.


## Workspace turn integration

The workspace chat keeps tool calls inside the assistant message below the turn telemetry panel
and renders each call through `variant="row"` (single calls directly, consecutive calls through
the `chat-message` group). No API change: row expansion, arguments/result panes, diff counts and
failed-state labels are the same contract described above.
