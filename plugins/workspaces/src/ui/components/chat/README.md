# DcfHarnessWorkspacesChatComponent

`ngx-decaf-harness-workspaces-chat` is the chat region of the Workspace page. It projects the
shared `AgentChatService` transcript into the library chat conversation/message components,
renders per-turn activity between each user message and its reply, mounts the chat navigation
rail in the trailing gutter and hosts the chat composer with the workspace footer below it.

## Layout

- The root is a `@container` flex column that fills its parent (`h-full min-h-0`); the viewport
  subtraction was removed. The workspace route's page wrapper is height-constrained in
  `src/frontend/src/global.scss` (scoped by the chat root) so `ion-content` does not scroll and
  the chat root bottom matches the shell main bottom.
- `ngx-decaf-harness-chat-conversation` is the only vertical scroller; the composer block and footer are
  `shrink-0`. The transcript column, the composer card and the footer are centred at 768 px.
- A `ShellResizeHandleComponent` on each side of the column drags all of them together (the approval
  dock stays 24 px narrower), from 640 px up to the region minus 96 px (never under 768 px). The width goes to the
  `--dcf-chat-width` variable of the root and to `localStorage` `dcf-harness.chat.width`; a narrower
  region shrinks it without overwriting it. A region under 832 px has no handles.

## Footer

Below the composer one 24 px row with 12 px top margin shows muted 13 px text and 14 px Tabler
icons: folder icon + the active workspace `title`, and, when `WorkspaceService.branch()` has one,
git-branch icon + the current branch, with a 20 px gap between the items. The branch label is
middle-truncated keeping the leading segment and the ends of the final segment (`spec/harness-ui...and-elements`);
the full branch stays in `title` and the `Branch: <name>` aria-label. A non-git workspace or an
unreadable branch omits the branch item without surfacing an error.

The open session adds up to three counters: turns (`ti-brand-speedtest`), input tokens
(`ti-arrow-up`) and output tokens (`ti-arrow-down`); a zero counter is hidden. When the composer
is 468 px wide or less each one shows only icon and value. The full label (`Turns: N`) stays for
screen readers and as the item `title`.

## Turn activity

`WorkspaceService.turns` folds durable history and live SSE frames through
`projectSessionTurns` (`@decaf-ts/harness/shared`). The component maps the Nth user message to
the Nth turn and renders `ngx-decaf-harness-chat-telemetry variant="turn"` after that user message,
between the user bubble and the assistant messages. The telemetry header/panel shows the timer,
injected context rows (one per `system/message.sections` entry plus latest-reminder and skill
catalog rows; old logs fall back to one "System prompt" row), and the failed-turn error block
with Retry wired to the existing `retryFailedTurn()`. Tool rows stay in the assistant message
(`groupTools` + `ngx-decaf-harness-chat-tool variant="row"`) below the injected-context group and the
reply follows. Turns without a `turn/start` render no timer.

## Attach button and composer

The composer passes the attachment-input theme override without a `glyph` slot, so the shared
`ngx-decaf-harness-chat-attachment-input` renders its fallback `ngx-decaf-harness-chat-icon name="plus"`
(Tabler `tabler-plus`) at 14 px; the translated label, title, 28 px target and file staging stay
unchanged. The `@` file picker, attachment pill, context meter, model selector, approval
selector, queueing while running and error block are unchanged.

## Composer microphone seat

The composer's end row draws the always-disabled `ngx-decaf-harness-chat-mic-button`. A plugin may take
the seat through the `chat-region.composer.microphone` slot (`composer-mic.registry.ts`): while
the entry's plugin is active the entry component is mounted in its place (host context inputs as
in the branch seat), and with no entry, with the plugin off or on a failed load the disabled
button stays. The voice plugin registers its working mic button here.

When the composer is 468 px wide or less the approval selector shows only its icon, with the
current mode in a tooltip.

## Model of a conversation

A model is identified by provider and id. `WorkspaceService` chooses it with `startingModel`
(`../model-choice.ts`): an existing conversation takes the one it used; a new one, the last used in the
workspace, else the default of Settings, Workspace. When that one is not offered: the first model of its
provider, then the default, then the first. A pick of the user stands. Choosing a provider in the
selector takes the last model used of it, else its first.

The last used models come from `GET /sessions/last-used-models`, written by the server for each message
of a conversation of the user (not of child sessions or schedules). With an image attached and a model
registered as not reading images, the chat says so below the composer and still sends.

## Chat navigation

The component derives `ChatNavigationItem[]` from `messages()` (one per user message; title is
the normalized user text, preview is the following assistant reply text), marks each user
message wrapper with `data-nav-id`, and, once the session has more turns than the
`turnRailThreshold` workspace setting (default 5, 0 always), mounts `ngx-decaf-harness-chat-navigation` with
`activeId = activeNavigationId()` and `(navigate)="handleNavigateToMessage($event)"`. Navigation
scrolls `[data-slot="transcript"]` so the target message is at the top (reduced motion aware);
a scroll listener tracks the user message in the transcript top area as the active mark. Items
and previews update live while a reply streams.

## Session scope, live actions, approvals and message actions

- **Session scope and reload.** A new workspace chat session is created with the active
  `workspaceId` (`HarnessAgentChatTransport.send` -> `ensureSession`), so the sidebar lists it
  live through the sidebar's `page.sessions()` effect and the reusable sessions list
  `refresh()`. `newSession` mirrors `?sessionId=` in the route, and a first `sendMessage` with no
  active session adopts `chat.sessionId` as active and mirrors the route before sending; a bare
  `/workspace/<id>` route never auto-opens the last session. A URL carrying `?sessionId=` opens
  the session through `openSessionInternal`/`loadTranscript`.
- **Live GenUI action replies.** `GenuiActionEvents` (root signal carrier in `@harness/gen-ui`)
  publishes an accepted `POST /genui/actions` response (`accepted: true`). For the active session
  `WorkspaceService` opens `startEventStream(sessionId)`, folds durable `session/event` frames via
  `recordLiveFrame`, appends only the durable messages of the latest action turn on `turn/end`
  (keeping the existing live messages so block and part identity, interaction state and per-block
  provenance stay intact, and earlier normal turns are not re-projected) and aborts the
  stream; switching session or destroying closes it.
- **Approval dock.** The oldest pending approval interaction of the active session
  (`WorkspaceService.pendingApproval`, refreshed quietly on session change, after answers, on
  turn finish and by a quiet poll) renders above the composer in a translucent dock
  (`data-testid="workspace-approval-dock"`, max-width 744 px) using `ngx-decaf-terminal-approval`
  from `@decaf-ts/for-angular/terminal`. "Always allow" is hidden (`disableAlways`), because the server records
  one call; the free text ("Tell the model what to do instead") denies with that text as the reason on Enter. One click (or
  Enter) on Allow or Deny decides: the card's Confirm button is hidden. Nothing is typed unless the server refuses with
  401; then `GET /approvals/access` says what to ask (the PIN, or a token the operator configured), a box appears and its
  submit sends the same decision again. The PIN goes with that call only and is never stored. Decisions post
  `POST /terminal/interactions/:id/answer`, remove the dock on success and refocus the composer;
  a disabled terminal plugin (404) or failing request renders no dock and logs no console error.
- **Roll back to here / Fork.** Assistant action rows carry both labeled buttons
  (`component.agent.messageActions.rollback`/`.fork`); Roll back is disabled when no later user
  message exists. Roll back reads the session log and calls `POST /sessions/:id/rewind` with the first
  user message stored after the reply, because the log may hold turns the screen does not show; Fork
  calls `POST /sessions/:id/fork` with the assistant message id. A live message keeps its client
  id for rendering, so both requests send its `durableId` (read from the `session/event` frames);
  the reply of a stopped turn is never stored, so both name the user message that opened that turn. Both open the returned child as
  the active session, mirror `?sessionId=` and refresh the sessions list; the fork source stays
  active and listed.
- **Queued composer messages.** Messages queued while a turn runs persist per session under
  `localStorage` key `dcf-harness-workspace-queue:<sessionId>` (JSON `[{ id, text, attachments }]`),
  restore when that session opens, flush one by one when the chat is idle, and the stored key is
  removed when drained or the queue is cleared/workspace switches.

## Branding readers

The empty-session greeting injects the root `HarnessPreferencesService` (`src/ui/harness/settings`):
a non-empty `branding.heroHeadline` replaces the translated `harness.workspace.greeting.title` as
the greeting title, and a non-empty `branding.heroBadge` renders through the greeting's `badge`
input (empty or whitespace-only values render neither override). The workspace greeting theme
override carries the badge styling with harness tokens. Saving branding text in Settings updates
the signals, so the readers update without a reload.

## Slash-command plane

- **Menu.** Typing `/` at the draft start or pressing the composer `+` button (`data-testid="workspace-composer-plus"`, `data-action="command-menu"`) opens the same `role="listbox"` menu (`ngx-decaf-harness-chat-slash-commands`) over the composer card. The `+` button replaces the standalone attach button; `ngx-decaf-harness-chat-attachment-input` stays in the page hidden and its picker is opened by the File row. A `/` mid-text never opens the menu.
- **Catalogue.** `DcfHarnessCommandDirectoryService` loads `GET /sessions/:id/commands` for the active session (or `GET /commands` for a new conversation, creating nothing) through `AGENT_COMMAND_TRANSPORT`, reads the merged skill catalog through the optional `AGENT_SKILL_TRANSPORT`, and invalidates on `plugin.catalog` and browser reconnect. Rows are built by `buildCommandMenuRows` (`@harness/agent`).
- **Custom commands.** A row with the custom `definitionId` is expanded by `AGENT_COMMAND_TRANSPORT.expand` and the prompt is sent as a chat message, so the turn streams live; a refusal toasts the translated reason and keeps the draft.
- **Client commands.** `DcfHarnessClientCommandsService` adds `/name` rows with a popup select or an action; nothing reaches the server. `/context` focuses the context meter.
- **Skills.** User-invocable skills close the menu as the `Skills` section, sorted by name; a skill with `modelInvocable: false` carries the localized `[user only]` description prefix and a host command always wins over a skill of the same name. Accepting a skill row inserts `/<name> ` into the draft and a sent `/skill-name` line posts a chat message through `WorkspaceService.sendMessage` (never the command route), so the server injects the skill instructions.
- **Keys and focus.** Focus stays in the textarea: the composer routes ArrowDown/ArrowUp, Enter/Tab, Escape/Shift+Tab to the menu and mirrors `aria-controls`, `aria-expanded` and `aria-activedescendant` on its native textarea. When the open menu has no match (`No matching commands`, an alias or a hidden skill name typed in full), there is no `aria-activedescendant`: Enter submits the draft (the refusal keeps it) and Tab/Shift+Tab move focus; Shift+Enter still adds a line in a multi-line draft.
- **Dispatch kinds.** File opens the attachment picker; Plan dispatches `/plan` and toasts `Plan mode on`/`Plan mode off`; Model and Permission open `ngx-decaf-harness-chat-command-popup-select` over the composer and apply through `WorkspaceService.selectModel` / `selectApprovalMode` (draft kept); Goal claims the draft with `ngx-decaf-harness-chat-command-claim-chip` (Space after `/goal` does the same); Feedback accepted bare, or a bare `/feedback` sent, opens `ngx-decaf-harness-chat-feedback-dialog` (Space after `/feedback` claims it); Compact, Export and plugin rows execute at once and clear the trigger token.
- **Send routing and outcomes.** A claimed draft dispatches `/<name> [args]` and any line starting with `/` routes as a typed command, also while a turn runs (never queued). Unknown names toast `Unknown command: /<name>` and keep the draft; attachments on a command that does not declare `input.attachments` toast `This command does not accept attachments.` before any request; handler errors or failed requests toast the error and keep draft, claim and attachments. Draft, claim and attachments clear only after a successful settle (`clearOnSend` is off). A first dispatch in a new conversation adopts the chat session id as active, opens its tab and mirrors `?sessionId=`.
- **Transcript rows.** After a successful dispatch `WorkspaceService.refreshCommandTranscript` re-reads the history and appends the new `command` row (`mergeCommandTranscript`) without a reload. Rows show `/name`, raw input, status and result; a linked `feedback/record` shows its description and a linked `session/compacted` shows its covered count and saved tokens. Command rows carry their own `command` part and view role, have no copy/fork/roll-back actions and are not turns in the navigation rail.
- **Model and export.** A successful `/model <id>` mirrors `Model: <provider>/<model>` into `page.selectModel`. `/export` fetches the archive with the client's bearer token through the transport and saves the blob under the server's file name; a command row stays behind.

## Gotchas

- The workspace chat reads branding through `HarnessPreferencesService` provided by the host app
  (`HARNESS_PREFERENCES_API` bound to `HarnessApiClient`).
- Do not regress `data-testid="workspace-chat"`, `workspace-composer`, `workspace-footer`,
  `workspace-footer-folder`, `workspace-footer-branch` and `data-nav-id`; the workspace walks
  select them.
- The route-scoped layout rules in `global.scss` depend on the `[data-testid="workspace-chat"]`
  hook; removing it re-enables the library page wrapper's `min-h-screen` padding and page scroll.
- The live frame sink is registered from `HarnessAgentChatTransport` through
  `WorkspaceService.recordLiveFrame`; it folds only durable `session/event` frames (deduplicated
  by sequence) so durable-only rows (`latest-reminder`, `skill-catalog`) appear live exactly as
  after reopening; non-durable agent frames are ignored by the turn fold.
- Turn telemetry attaches to the opening user message by the turn's durable `inputId` (user
  messages keep the durable payload id in `sessionTranscript`), falling back to input text and
  nearest timestamp for live messages with client ids; messages without `turn/start` keep
  rendering with no timer.
