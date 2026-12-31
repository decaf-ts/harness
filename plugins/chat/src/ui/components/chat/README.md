# DcfHarnessChatComponent

`<ngx-decaf-harness-chat [host]="host">`, from `@decaf-ts/harness-chat/ui`. The chat of any page: the conversation, the
composer, the `/` command menu, the `@` file search, the approvals and their secret form, the attachments, the message
queue, the turn rail and the resizable column.

## What the page gives

`host` is a `HarnessChatHost` (`host.ts`): signals with the state of the conversation and one method per action. The
chat reads nothing else of the page. Messages, running state and errors come from `AgentChatService`, which the
application provides with `provideHarnessChat`.

| Member | Use |
|:--|:--|
| `catalogScope` | the command catalogue is loaded again when it changes |
| `loadFileSettings` | `null` keeps the `@` search closed |
| `loadFileIndex` | the files of a session, or of the default place without an id |
| `openTalk` (optional) | opens the conversation in which an asked agent works, with the task id of the row; absent: the action is not drawn |
| `openProviders` | the link of the missing-provider message and of the model selector |
| `modelSeat` (optional) | `"agent"` disables the model selector while the open conversation has an agent profile, `"none"` hides the selector (a room); absent or `"choose"` leaves it as before |
| `emptyText` (optional) | text key of an empty conversation, translated by the greeting title in place of the greeting; absent is the greeting (the hero headline still applies when absent) |
| `goal` | the open conversation's goal with its activation, or `null` |
| `editGoal`, `pauseGoal`, `resumeGoal`, `clearGoal` | the goal strip's verbs; each rejects with the server reason on failure |
| `draftChanged` (optional) | called on every user or composer change of the open draft (including cleared/sent as empty), so the page can keep its text across reloads |

## Places for the page

- `[chatComposerHeader]`: the strip behind the composer card, above it (the new-conversation workspace, branch and worktree row).
- `[chatComposerNotice]`: inside the composer card, above the prompt (worktree status and error).
- `[chatComposerEnd]`: end of the composer (approval selector, microphone).
- `[chatFooter]`: below the composer.

```html
<ngx-decaf-harness-chat [host]="chatHost">
  <div chatComposerHeader class="contents">...</div>
  <div chatComposerNotice class="contents">...</div>
  <ng-container chatComposerEnd>...</ng-container>
  <ng-container chatFooter>...</ng-container>
</ngx-decaf-harness-chat>
```

Keep the projected wrappers outside `@if`: an Angular projected node inside a conditional does not
reach the matching `ng-content` when the condition flips. Put the condition inside a stable
wrapper.

The host element is `display: contents`: the section fills the container of the page, which gives it its height.

## Boxes above the composer

Every box that opens above the composer goes through the one dock box of the chat (`theme.dockStack`
and `theme.dockBox` in `theme.ts`; `data-testid="workspace-composer-dock"`): the `@` file picker, the
`/` command menu, the command popup select, the question dock, the approval dock with its escalation
warning, the PIN or credential form and the goal bar. A new box takes the look with no style of its
own: the dock box owns the surface (the same classes as the new-conversation strip, `composerStrip`),
the rounded top corners, the straight bottom, the composer-radius overlap and the `dockEnter` /
`dockLeave` rise (`dcf-dock-rise`, 200 ms ease-out, none under reduced motion) and fade; the inner
component drops its own card, radius, background and animation through the `theme` or `className` it
takes. Each box overlaps the one below it (or the composer card when the new-conversation strip is
hidden) by its negative bottom margin, which its empty bottom padding absorbs, so stacked boxes have
no gap and only the lowest touches the composer card; the card stays in front with its own corners.
Card boxes (`theme.dockBox`: question, approval, PIN or credential form, goal bar) give 16 px at the
sides and 12 px at the top to clear the 20 px corners; list boxes (`theme.dockBoxList`: `@` picker,
`/` commands, command popup) give a smaller comfortable 12 px at the sides and 8 px at the top; both
keep 12 px of empty bottom padding above the composer line (`pb` is the 20 px radius plus 12 px).
The new-conversation strip keeps its present height and look. Boxes scroll inside vertically only,
never horizontally, keep their action buttons at the right and let the text wrap whole. The `@` or
`/` box does not re-animate while the person types to filter it.

## Goal strip

Above the composer stack (and above the new-conversation strip) the chat draws
`ngx-decaf-harness-chat-goal-bar` (`../goal-bar/README.md`) in a dock box with `host.goal()` and the
host's four goal verbs; its dock theme override strips the inner card. It shows nothing while loading,
absent, complete or just cleared (`shownChange` hides its dock box too); otherwise it shows the phase
label (`Ongoing Goal`, `Inactive Goal`, `Paused Goal`, `Blocked Goal`), the wrapped objective and the
edit, clear and pause/resume actions. It owns the inline edit draft and error, single-flights actions and
hides the cleared goal until the new projection arrives. The message box, the new-conversation row and
the waiting messages keep their layout: the strip is one item of `theme.dockStack` inside the composer
column.

## Turn triggers

A recorded `user/message` whose durable `source.kind` is not `user` (a goal round, a scheduled
delivery, a wake or message of a team task, or another producer) is a turn-trigger notice
(`workspace-turn-trigger`), not a user bubble. `sessionTranscript` carries the source kind in
`metadata.trigger`; `agentChatMessagesFromUI` keeps it in `AgentChatMessageView.trigger`. The
collapsed row shows the source glyph and translated title (`Continuing goal`, `Automation task`,
`Report of the team` for `task`, generic `Execution requested`), the message clock and a chevron;
expanding it shows the explanation (`This notification triggered this response.`) and the
recorded model-facing content in a scrollable focusable block. The raw content stays in the session
log and the model transcript unchanged, and the message keeps its user role for turn telemetry,
navigation, fork and rollback. Goal, schedule, export, fork and rewind data stay as recorded; only
the transcript presentation changes, live and after reload. Texts live in `message.trigger.*` (en/pt).

## Author of an answer

A message whose `author` is set (an agent's answer in a room) draws the meta row with the avatar, the author name
(`[roleLabel] = author.name`) and the hour, and, with `author.taskId` and `host.openTalk`, the `Open the conversation`
button (`chat-message-open-talk`). A message without `author` keeps `[showMeta]="false"` and `[avatar]="'none'"`:
no name, no avatar, no button. The greeting of an empty conversation uses `host.emptyText` when present.

## Parts

- `chat.component.ts`: transcript, composer submission, approvals, navigation rail and column width.
- `../../services/slash.controller.ts`: the `/` commands.
- `../../services/at-file.controller.ts`: the `@path` mentions.
- `../../services/question.controller.ts`: the question of the agent in the dock.
- `testing.ts`: a chat with a host written for the specs.

## Behaviour

The sections below that name the server or the workspace service describe what the Workspace page does behind the host.

## Layout

- A conversation without messages (`host.transcriptLoading()` finished and no rendered message)
  centres the greeting and the composer stack in the chat region (`rootEmpty`, `justify-center`);
  the greeting renders only in that state, and the page hides its footer row. When the first
  message is sent the composer settles to its usual bottom place with a short
  `dcf-chat-composer-settle` motion (its keyframes live in `src/frontend/src/global.scss` so Angular
  does not rename them; none under `prefers-reduced-motion`), the page brings back
  its footer and removes the composer strip; the prompt keeps focus. An opening conversation whose
  transcript is still loading renders no empty layout, so an existing conversation does not flash.
- The composer stack (`composerStack`) keeps the strip, the dock boxes and the card at the same width. The strip
  (`composerStrip`) and every dock box (`dockBox`) share one surface: existing tokens (light `--dcf-harness-bg-2`,
  dark mixed toward the page with `color-mix`, no new colour), no border and no shadow. Only their top corners take the composer radius; the bottom is
  square and runs behind the next box or the card, so nothing of the strip shows below or outside the card. The
  card wrapper overlaps the strip by `composerCardOverlap` (`-mt-[var(--dcf-harness-radius-chat-composer)]`,
  one badge radius) and paints the card (`composerCard` / `harnessWorkspaceComposerTheme.root`)
  with its own surface, border and four rounded corners in front; when the strip is hidden the last dock box
  overlaps the card instead through its negative bottom margin. The strip and the boxes show behind the top
  corners; the card's focus border covers only the card. The strip holds only the page's
  row, vertically centred in its visible part with equal padding above and below (the bottom
  padding includes the overlap hidden behind the card); the row items are centred between
  themselves. A wrapped row grows the strip and the card stays below it with the same overlap.
- The root is a `@container` flex column that fills its parent (`h-full min-h-0`); the viewport
  subtraction was removed. The workspace route's page wrapper is height-constrained in
  `src/frontend/src/global.scss` (scoped by the chat root) so `ion-content` does not scroll and
  the chat root bottom matches the shell main bottom.
- `ngx-decaf-harness-chat-conversation` is the only vertical scroller; the composer block and footer are
  `shrink-0`. The transcript column, the composer card and the footer are centred at 768 px.
- A `ShellResizeHandleComponent` on each side of the column drags all of them together (the approval
  dock stays 24 px narrower), from 640 px up to the region minus 96 px (never under 768 px). The width goes to the
  `--dcf-chat-width` variable of the root and to `localStorage` `dcf-harness.chat.width`; a narrower
  region shrinks it without overwriting it. A region under 832 px has no handles. A handle has no line on the
  column: it shows a short soft glow (`glow`) on hover, drag and keyboard focus.

## Turn activity

Behind the host, the workspace service works like this: `turns` folds durable history and live SSE frames through
`projectSessionTurns` (`@decaf-ts/harness/shared`). The component maps the Nth user message to
the Nth turn and renders `ngx-decaf-harness-chat-telemetry variant="turn"` after that user message,
between the user bubble and the assistant messages. The telemetry header/panel shows the timer,
injected context rows (one per `system/message.sections` entry plus latest-reminder and skill
catalog rows; old logs fall back to one "System prompt" row). Tool rows stay in the assistant message
(`groupTools` + `ngx-decaf-harness-chat-tool variant="row"`) below the injected-context group and the
reply follows. Turns without a `turn/start` render no timer.

## Failed turn

One failed turn has one failure row (`workspace-error-turn`, `role="alert"`) in the place of the answer: the
title, the reason in a scrollable focusable block and one Retry. The rows come from `../../helpers/failed-turns.ts`:

- What the reply said before it failed stays above the row, live too (`splitFailedReplies`).
- A turn belongs to the message its `inputId` names, not to the nearest one: a schedule writes user messages in the
  middle of a turn. A failure row carries that id (`inputId` of `AgentChatMessageView`).
- A cancelled turn has no failure row; the turn line says `Stopped`. The end of a turn stopped here may never be
  read, and the log then looks failed: `AgentChatService.cancel` marks the message (`cancelled`), and the mark wins.
- Stop asks the server and waits: until the turn ends there the row and the button say `Stopping…`
  (`AgentChatService.stopping`), and a second click asks nothing. Without a confirmation (a refusal, or 10 s with no
  answer) the banner says so, the turn stays as running and Stop can be used again.
- Escape twice within 500 ms, with the focus inside the chat and nothing waiting for the user, is Stop
  (`services/stop-shortcut.ts`).
- A failed turn that only the session log knows gets the row as well (`withFailedTurns`), once nothing runs.
- Without a reason the row says `harness.workspace.turn.error_unknown`.
- Retry sends again the message that opened that turn. The last turn is replaced; an older one goes as a new
  message through `host.sendMessage`, so the turns after it stay on the screen. A turn whose message was never stored
  has no Retry.
- The top banner (`workspace-chat-error`) is hidden only while the last failure row has the same text, also with a
  command after it. Another error, such as a refused Retry, shows in it.

## Attach button and composer

The composer passes the attachment-input theme override without a `glyph` slot, so the shared
`ngx-decaf-harness-chat-attachment-input` renders its fallback `ngx-decaf-harness-chat-icon name="plus"`
(Tabler `tabler-plus`) at 14 px; the translated label, title, 28 px target and file staging stay
unchanged. The `@` file picker, attachment pill, context meter, model selector, approval
selector, queueing while running and error block are unchanged.

## Composer microphone seat

The page projects the seat in `[chatComposerEnd]`; with no
plugin in it, that is the always-disabled `ngx-decaf-harness-chat-mic-button`. A plugin may take
the seat through the `chat-region.composer.microphone` slot (`composer-mic.registry.ts`): while
the entry's plugin is active the entry component is mounted in its place (host context inputs as
in the branch seat), and with no entry, with the plugin off or on a failed load the disabled
button stays. The voice plugin registers its working mic button here.

When the composer is 468 px wide or less the approval selector shows only its icon, with the
current mode in a tooltip.

While the component in the seat sets `workspaceComposerMicExpanded` (it records), the page sets
`composerEndExpanded` in its host and the row is its own: the plus, context meter, model and approval selectors are hidden with a class, not
destroyed, so their state stays. Send and Stop of a running agent stay visible.

A text that arrives later goes through `DcfHarnessComposerInsertService`: `captureInsertion()` takes
the caret first and `insert(text, at)` puts the text there. A draft changed meanwhile gets it at the
present caret; another open conversation gets nothing and `insert` returns `false`. Only the chat the host
says is on screen (`isOpen`) lends its caret and takes a text, once, when its composer is free.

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
- **Live GenUI action replies.** `GenuiActionEvents` (root signal carrier in `@decaf-ts/harness-core/ui/common`)
  publishes an accepted `POST /genui/actions` response (`accepted: true`). For the active session
  the workspace service follows the conversation through `HARNESS_SESSION_FOLLOWER` (the
  conversation follower over the `Session` item of the updates entry, from the last durable sequence
  the page has), records each durable event through `recordLiveFrame`, appends only the durable
  messages of the latest action turn on `turn/end` (keeping the existing live messages so block and
  part identity, interaction state and per-block provenance stay intact, and earlier normal turns
  are not re-projected) and closes the follower; switching session or destroying closes it.
- **Approval dock.** The oldest pending approval interaction of the active session
  (the workspace service: `pendingApproval`, refreshed quietly on session change, after answers, on
  turn finish and by a quiet poll) renders above the composer in a dock box
  (`data-testid="workspace-approval-dock"`, full composer-column width) with a vertical scroll
  (`dockScroll`) around the escalation warning and `ngx-decaf-terminal-approval`
  from `@decaf-ts/for-angular/terminal`. "Always allow" is hidden (`disableAlways`), because the server records
  one call; the free text ("Tell the model what to do instead") denies with that text as the reason on Enter. One click (or
  Enter) on Allow or Deny decides: the card's Confirm button is hidden. Nothing is typed unless the server refuses with
  401; then `GET /approvals/access` says what to ask (the PIN, or a token the operator configured), a box appears and its
  submit sends the same decision again. The PIN goes with that call only and is never stored. Decisions post
  `POST /terminal/interactions/:id/answer`, remove the dock on success and refocus the composer;
  a disabled terminal plugin (404) or failing request renders no dock and logs no console error.
- **Question dock.** A question of the agent (`ask_user` and the `exit_plan_mode` plan review from the core
  `/interactions` routes, and legacy `terminal/question` rows from `GET /terminal/interactions`;
  `host.pendingQuestion`) renders in the same dock
  (`data-testid="workspace-question-dock"`) with `ngx-decaf-terminal-question`. One request is shown at a time: the
  oldest, and the approval when both came together. Submit sends all the answers and Dismiss (or Escape) cancels, through
  `host.answerQuestion` (`POST /interactions/:id/answer` and `/cancel` for core rows, the matching terminal routes
  for legacy rows), with no credential. While it is on its way the card is disabled; a refusal shows a toast and
  keeps what was chosen. A timed-out question closes and its tool row reports it in the chat.
- **Roll back to here / Fork.** Assistant action rows carry both labeled buttons
  (`component.agent.messageActions.rollback`/`.fork`); Roll back is disabled when no later user
  message exists. Roll back asks first, in the harness modal (`../rewind-dialog`, texts
  `rewind.confirm.*`): what is kept, the new session, the archived one and that files are
  not restored. The saved part of a stopped reply is unknown here, so one text covers
  every reply: what was saved is kept, the rest is lost. The quote only names the chosen reply. Any other answer than confirm does nothing; a second click
  while it asks or runs does nothing; a session, reply or run that changed meanwhile rolls nothing back. Fork is not
  destructive and does not ask. Roll back then reads the session log and calls `POST /sessions/:id/rewind` with the first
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

The empty-session greeting injects the root `HarnessPreferencesService` (`plugins/core/src/ui/preferences`):
a non-empty `branding.heroHeadline` replaces the translated `harness.workspace.greeting.title` as
the greeting title, and a non-empty `branding.heroBadge` renders through the greeting's `badge`
input (empty or whitespace-only values render neither override). The workspace greeting theme
override carries the badge styling with harness tokens. Saving branding text in Settings updates
the signals, so the readers update without a reload.

## Workspace `@path` mentions

Known workspace `@path` tokens in the composer draft are coloured links in the highlight layer of
`ngx-decaf-harness-chat-composer`; they make no chip. Editing the text removes them like any word.
Clicking a file mention still opens it in the Files tab through the file opener registered on
`DcfHarnessComposerInsertService`; folder mentions are not file tabs. The sent text is unchanged
(`@path`) and every sent surface that draws it — the user message, history and a queued-message
row — renders file and folder mentions as the same typed coloured link in
`--dcf-harness-color-brand-primary-shade`, no chip, with long paths wrapping; clicking or
activating a sent file mention opens it in the Files tab. A quoted path keeps its quotes as the
message box shows it. Skill tokens and message attachment chips keep their pill.
Only paths present in the loaded index or picked from the `@` menu count; an `@unknown` typed by
hand stays plain text. A draft restored through the controlled `value` (reload or conversation
switch) gets its colours back once the session index loads:
`DcfHarnessChatAtFileController` loads the index when the draft has an `@` token. Paths with
whitespace or `@` are written in the quoted form (`@"my docs/"`, `@"space file.md"`) by the menu,
the Files tab Add to chat action, the draft parser and the server mention expansion; paths with a
quote or a control character are left out of the `@` menu (`canMentionPath`). The picker sits in a
dock box of the composer stack (the chat column width) so Browse stays reachable at 390 px.

The same `@` menu shows the callable agents above the files, filtered by call name, name and
description, under the heading Agents (`agents.call.group`) and the heading Files (`agents.call.files`);
with no agents or a failed list the menu is the files list of today, and with Files off the agents stay.
The active row is the best match by name across files and agents (exact, start, inside; a file wins a
tie; description only filters), with only `@` typed it is the first row (the agents group first); the
person's chosen row follows the row when the list changes, and Tab waits for the files while they load
unless the person moved to an agent. The menu reads the agent source again when it opens, keeps the
previous list meanwhile and retries a failed list only on the next open.
Agents come from `HARNESS_CHAT_AGENTS`, whose root source the agents plugin binds while it is on; without
it the source is empty, and the agents plugin refreshes it after create, edit, restore and remove.
Choosing an agent writes `@agent:<call name> `; the known token is marked in the draft and sent message
with the agent name wherever the shared server call rule finds it (parentheses, quotes, bold, before an
apostrophe; an unknown or removed agent stays plain text), and a delegated `subagent_spawn` row takes the
agent name from the tool result when present, else from its `agent` argument through the same source
while it runs. In a conversation whose selected model belongs to a provider with `ownTools: true`
(`GET /ai/providers`), the Agents group is left out. Pasting an `@agent:` token carries the pasted-mention
marker and stays plain, as a pasted path does, whatever comes before it; a pasted address such as
`me@x.com` gets no marker.

Chips in the composer row are only attachments: files and images of the + button, paste and drop,
Files tab Add to chat and quotes (`ComposerReference`). A chip's X removes only that attachment and
never changes the text; the text never creates, removes or renames a chip. The same file can be
attached and mentioned at once — both exist and each is removed on its own. On send the attached
block travels with the message and the server deduplicates repeated `@path` tokens into one
`<workspace-reference>` marker, so the content is sent once (a mention only adds the existence
marker, never file content; + attachment content is added once by `AttachmentService`).

## Slash-command plane

- **Menu.** Typing `/` at the draft start or pressing the composer `+` button (`data-testid="workspace-composer-plus"`, `data-action="command-menu"`) opens the same `role="listbox"` menu (`ngx-decaf-harness-chat-slash-commands`) over the composer card. The `+` button replaces the standalone attach button; `ngx-decaf-harness-chat-attachment-input` stays in the page hidden and its picker is opened by the File row. A `/` mid-text never opens the menu.
- **Catalogue.** `DcfHarnessCommandDirectoryService` loads `GET /sessions/:id/commands` for the active session (or `GET /commands` for a new conversation, creating nothing) through `AGENT_COMMAND_TRANSPORT`, reads the merged skill catalog through the optional `AGENT_SKILL_TRANSPORT`, and invalidates on `plugin.catalog` and browser reconnect. Rows are built by `buildCommandMenuRows` (`@decaf-ts/harness-chat/ui`).
- **Custom commands.** A row with the custom `definitionId` is expanded by `AGENT_COMMAND_TRANSPORT.expand` and the prompt is sent as a chat message, so the turn streams live; a refusal toasts the translated reason and keeps the draft.
- **Client commands.** `DcfHarnessClientCommandsService` adds `/name` rows with a popup select or an action; nothing reaches the server. `/context` focuses the context meter.
- **Skills.** User-invocable skills close the menu as the `Skills` section, sorted by name; a skill with `modelInvocable: false` carries the localized `[user only]` description prefix and a host command always wins over a skill of the same name. Accepting a skill row inserts `/<name> ` into the draft and a sent `/skill-name` line posts a chat message through `host.sendMessage` (never the command route), so the server injects the skill instructions.
- **Keys and focus.** Focus stays in the textarea: the composer routes ArrowDown/ArrowUp, Enter/Tab, Escape/Shift+Tab to the menu and mirrors `aria-controls`, `aria-expanded` and `aria-activedescendant` on its native textarea. When the open menu has no match (`No matching commands`, an alias or a hidden skill name typed in full), there is no `aria-activedescendant`: Enter submits the draft (the refusal keeps it) and Tab/Shift+Tab move focus; Shift+Enter still adds a line in a multi-line draft.
- **Dispatch kinds.** File opens the attachment picker; Plan dispatches `/plan` and toasts `Plan mode on`/`Plan mode off`; Model and Permission open `ngx-decaf-harness-chat-command-popup-select` over the composer and apply through `host.selectModel` / `selectApprovalMode` (draft kept); Goal claims the draft with `ngx-decaf-harness-chat-command-claim-chip` (Space after `/goal` does the same); Feedback accepted bare, or a bare `/feedback` sent, opens `ngx-decaf-harness-chat-feedback-dialog` (Space after `/feedback` claims it); Compact, Export and plugin rows execute at once and clear the trigger token.
- **Stored claim.** A draft restored with a command claim (`WorkspaceComposerDraft.command`, or a legacy line opening with a leading-input `/command`) shows the claim chip once the command catalogue resolves the command, with the arguments in the textarea. Removing the chip notifies the host (`draftChanged`) so storage keeps only the arguments as plain text, and removing a bare chip stores nothing.
- **Send routing and outcomes.** A claimed draft dispatches `/<name> [args]` and any line starting with `/` routes as a typed command, also while a turn runs (never queued). Unknown names toast `Unknown command: /<name>` and keep the draft; attachments on a command that does not declare `input.attachments` toast `This command does not accept attachments.` before any request; handler errors or failed requests toast the error and keep draft, claim and attachments; when its conversation was left meanwhile they wait there (`keepDraft`), and a line still waiting is not run in another one. Draft, claim and attachments clear only after a successful settle (`clearOnSend` is off). A first dispatch in a new conversation adopts the chat session id as active, opens its tab and mirrors `?sessionId=`.
- **Transcript rows.** After a successful dispatch `host.refreshCommandTranscript` re-reads the history and appends the new `command` row (`mergeCommandTranscript`) without a reload. Rows show `/name`, raw input, status and result; a linked `feedback/record` shows its description and a linked `session/compacted` shows its covered count and saved tokens. Command rows carry their own `command` part and view role, have no copy/fork/roll-back actions and are not turns in the navigation rail.
- **Model and export.** A successful `/model <id>` mirrors `Model: <provider>/<model>` into `host.selectModel`. `/export` fetches the archive with the client's bearer token through the transport and saves the blob under the server's file name; a command row stays behind.

## Tests

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/chat/*.spec.ts'
```
