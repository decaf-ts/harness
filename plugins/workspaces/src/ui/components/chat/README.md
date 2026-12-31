# DcfHarnessWorkspacesChatComponent

`ngx-decaf-harness-workspaces-chat` is the chat region of the Workspace page: it places
`ngx-decaf-harness-chat` (`plugins/chat`, see its README) and binds it to the workspace. It builds the
`HarnessChatHost` from `WorkspaceService`, the workspace API and the router, starts the page data load,
binds the goal strip to `WorkspaceService.goal` and its edit, pause, resume and clear verbs, and projects
the approval selector and the microphone seat at the end of the composer and the footer
below it. Its host element keeps its default display, as before the split.

## Goal strip

`WorkspaceService.goal` is the open conversation's goal with its process-local activation, or `null`, and
never another conversation's goal. It is read from `GET /sessions/:id/goal` on session open, after a
command transcript refresh, on a live `goal/change` or `turn/end` frame, when a turn ends and on the
quiet approval poll (`1.5 s`); no new connection opens. Edit, pause, resume and clear call the
compare-and-set goal routes with the shown goal's id and revision, update the signal from the answer and
re-read the goal after a rejection. The strip itself is the chat plugin's
`ngx-decaf-harness-chat-goal-bar`; the Workspace page only supplies the signals and verbs.

## Turn triggers

Goal rounds and scheduled deliveries arrive as non-human `user/message` sources. `WorkspaceService`
projects them through `sessionTranscript` live and on reload; the chat plugin draws them as
collapsible turn-trigger notices (`Continuing goal`, `Automation task`) instead of user bubbles. The
recorded message and model transcript stay unchanged, so export, fork and rewind keep working from
the same durable events.

## New conversation row

Before the first message, the chat is empty and the page projects one row into
`[chatComposerHeader]`, in the strip behind the composer card:

- **Workspace selector** (`workspace-composer-workspace-trigger`): shows the active workspace title
  and opens the shared menu (`ngx-decaf-harness-menu`) of `page.workspaces()`; choosing one calls
  `WorkspaceService.selectWorkspace(id, true)`, which opens the empty conversation of that workspace
  and moves there what was written: text, a chosen command, attachments and chips. The old
  conversation is left empty. Any other change of conversation moves nothing: what was written and not
  sent waits in its conversation (`takeComposerDraft`) until that conversation is archived, deleted, sent or
  emptied, and also survives a browser reload in `localStorage` (see "Unsent drafts after a reload"). The
  worktree move of the first send keeps the conversation itself, with
  its id, chips and model. Above six workspaces the menu is searchable (`workspace-composer-workspace-search`,
  the `harness.workspaces.list.searchPlaceholder` text as its label and placeholder): the field is focused on
  opening, filters without regard to case, says when nothing matches, takes arrows, Enter and Escape (focus
  returns to the trigger), and the current workspace is marked and pointed from the start. Six or fewer show
  no field. The menu caps at 320 px with only the rows scrolling under the fixed field. It opens upwards
  (`placement="top"`) and flips below when there is no room above; its box matches the branch selector
  (border, shadow, radius, 32 px rows and the search field with its magnifier).
- **Branch seat** (`chat-region.footer.branch`): the git plugin's existing branch selector, moved
  from the old footer into the row; the slot keeps its original name, never copied.
- **Worktree seat** (`chat-region.composer.worktree`): the git plugin's checkbox
  `ngx-decaf-harness-git-worktree-toggle`, at the far end of the row; with git off or disabled the
  seat is empty and the row holds only the workspace selector.

The row is hidden once the conversation has a message; the footer below the composer returns in its
place. The row and the footer are inside the same `@container` as the composer and use
`--dcf-chat-width`; the row wraps to two lines on a narrow page without changing the strip overlap.

Worktree choices come from the registered `NewSessionIsolationProvider`
(`currentNewSessionIsolation`). `WorkspaceService` reads `available` and `defaultEnabled` (`autoIsolate`)
for the active workspace, keeps the checkbox choice for that conversation only (also when the list
is read again), and on the first message isolates through the provider before creating the session
when the checkbox is checked. The busy flag covers the inspection and the creation and belongs to that
conversation: a second send is refused there, and leaving frees the composer at once, even when git
never answers. A first message whose conversation was left is not sent, also when the user comes back
before git answers; what was written stays, and a worktree the provider just created is discarded (only
a clean one it made; never one that existed or has changes) through `NewSessionIsolationProvider.discard`.
When the page of the worktree cannot be opened, the user is back in the previous workspace, with the
draft, before the worktree is discarded. A slash command that adopts the session first ends the fresh
state, with or without a tab of its own, so the command and later messages stay in the same folder.
Coming back to the tab of a conversation without a message offers the worktree again, with the choice
made by hand. While isolating, the composer notice shows the creating status; a failure shows the
provider's reason in the notice (kept across a workspace-list refresh), keeps the draft, sends nothing,
and a later unchecked send proceeds in the current folder. Without git, or with the plugin off, no
worktree choice is offered. Any message whose conversation is left before it goes, also one that waits
for a change of the approval mode, throws `harness.workspace.composer.conversationChanged`. After the
creation ends, focus returns to the composer text area only when it was there or nowhere: a user who
went to type somewhere else keeps it.

## Unsent drafts after a reload

The unsent text of each conversation is kept under `dcf-harness-workspace-draft:<workspaceId>:<conversationId>`
(`workspace-draft-state.ts`). The workspace is part of the key, so the unstarted conversation of a workspace
(`<workspaceId>:`) and an unsent `+` tab of its own id never share a text, and a text never appears in another
conversation. The registered composer reports the conversation it is showing (`WorkspaceComposer.conversation`),
and that conversation is the draft key in memory and in storage, even when the page has already selected another
conversation before the effect redraws. `WorkspaceService.noteComposerDraft` receives every change from the chat
(`host.draftChanged`), writes after a 300 ms pause (`DRAFT_WRITE_DELAY_MS`) and flushes at `pagehide` and
`visibilitychange` hidden;
200 KB stays a single write. A send, an emptied draft, or the `session-removed` notice (deleted or archived)
removes the stored text. `WorkspaceService` never clears the stored text on a tab that did not edit it, and a
stored record with a later `updatedAt` wins over an older pending write, so one tab does not erase what the
other typed; a malformed stored value is treated as no record and the next save overwrites it. The stored
record is `{ text, updatedAt, command? }`; `command` is the claim token of a leading-input command chip
(for example `/goal`). Restoring a record with `command` (or a legacy plain line opening with a
leading-input `/command`) rebuilds the chip and puts the arguments back in the textarea once the command
catalogue resolves the row; removing the chip tells the host the draft changed, stores the arguments as
plain text and a bare claim leaves nothing stored. The behaviour follows the reference (`ui-conversation`:
`dsh.conversation.<sessionId>` and the `draft.ts` snapshot): one draft per conversation, persisted on edit,
no cross-tab listener; a tab opened later reads the latest stored text and each tab keeps its own live
composer until it edits again. At most `WORKSPACE_DRAFT_LIMIT` (100) conversation texts are kept; the
oldest are pruned first. Deleting a workspace removes its stored drafts and attachment marks, both from
the list's delete success and from the `workspace-removed` notice (`WorkspaceService.forgetWorkspaceDrafts`).
Storage failures (quota, private mode, broken storage) are swallowed and the composer keeps working.
Secret inputs (the approval secret form and a question marked `secret`) are never part of the composer
draft and are never stored. Attachments are browser-owned and cannot be stored: an unload with attachments
marks the conversation (`dcf-harness-workspace-draft-attachments:<workspaceId>:<conversationId>`), and the
next open consumes the mark and shows the kit's error notice (`getNgxToast().error`) with
`harness.workspace.composer.attachmentsUnavailable`. Restored `@path` mentions are coloured again once the
workspace index loads for the restored text.

## Footer

The same chat is served on the `/orchestration/<workspaceId>` address: the pane service writes
`/orchestration` there (keeping the `view` query parameter and dropping `task`), `workspaceOfUrl`
reads both paths, and the conversation of the lead is the same object as in the Workspace. Between
`/workspace` and `/orchestration` the leave guard still asks about unsaved files.

Below the composer one 24 px row with 12 px top margin shows muted 13 px text and 14 px Tabler
icons: folder icon + the active workspace `title`, and, when `WorkspaceService.branch()` has one,
git-branch icon + the current branch; items sit 12 px apart, and the branch seat cancels its own
horizontal padding so it looks as far from its neighbours as they are from each other. The branch
label is middle-truncated keeping the leading segment and the ends of the final segment
(`spec/harness-ui...and-elements`); the full branch stays in `title` and the `Branch: <name>`
aria-label. A non-git workspace or an unreadable branch omits the branch item without surfacing an
error.

The open session adds up to three counters: turns (`ti-brand-speedtest`), input tokens
(`ti-arrow-up`) and output tokens (`ti-arrow-down`); a zero counter is hidden. Their labels are
`Turns: N`, `Input: N` and `Output: N` (`Turnos`, `Entrada`, `Saída` in Portuguese); the numeric
value repeats only when the composer's content box is narrower than 723 px (the outer column is
755 px, since the composer's `px-4` pads 16 px each side), the width below which the labels no
longer fit on one line with a 24-character branch and counts such as `279.6K`. The full text
(`Turns: N`, `Input tokens: N`, `Output tokens: N`) stays for screen readers and as the item
`title`.

The open session also adds a next-message estimate (`id: "estimate"`, `ti-coin`) when
`HarnessWorkspaceApi.nextCallCost(sessionId, provider, model)` answers `known` with an amount:
label `harness.workspace.footer.estimate` with the money. It is read once on opening a session
and when the model changes, and again when a turn ends, never on a timer; it is absent with no
session or model, when the answer is unknown or fails, and an answer that arrives after a turn
started is dropped (the next one is read when it ends).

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

## Conversation of an asked agent

The host `openTalk(taskId)` opens a read-only window over the Workspace page. It reads
`GET /tasks/:id` through `HarnessUiApi.task(id)`, takes the `sessionId`, `kind` and
`agentProfileId` of the task and mounts the `workspace.conversation` slot screen
(`components/chat/conversation.registry.ts`) with `{ sessionId }`. The window is
`ngx-decaf-harness-modal` `size="large"`, `data-testid="workspace-talk-window"`, with no footer; its title is
the name of the agent, from `HARNESS_CHAT_AGENTS` or the profiles `HarnessUiApi.agents()` gives, else the
translated `harness.workspace.tools.openTalk`. An older answer never replaces a newer one. Reading the task
shows a spinner; a task without a conversation or a failed reading shows the danger `ngx-decaf-alert`
`harness.workspace.tools.openTalkFailed` with Try again (`harness.workspace.common.retry`), which reads once
more. The window has no composer and writes nothing: its only requests are readings. Escape, its close button
and another conversation on the page close it, and focus returns to the button that opened it (the modal's
return focus).

## Gotchas

- The router keeps the page of a workspace behind the page opened over it, so more than one of these
  components can be alive: only the one whose address is the open workspace lends its composer to
  `WorkspaceService`, answers a focus request, takes an inserted or dictated text and shows a kept draft. The
  composer of the others is closed, so a text never goes to the conversation being opened over them.
- A conversation begun here remembers its workspace (`WorkspaceService.workspaceOf`), also before its first
  message and in a worktree: its tab opens it there, and a command creates its session there.
- The library empties every form field when a navigation starts. The component puts the draft back in
  the text area when the navigation ends, is cancelled or fails.
- The workspace chat reads branding through `HarnessPreferencesService` provided by the host app
  (`HARNESS_PREFERENCES_API` bound to `HarnessApiClient`).
- The conversation window keeps the slot `workspace.conversation`; never mount the agents plugin screen here directly and never add a composer or a write to it.
- Do not regress `data-testid="workspace-chat"`, `workspace-composer`, `workspace-composer-row`,
  `workspace-composer-workspace-trigger`, `workspace-composer-workspace-menu`, `workspace-footer`,
  `workspace-footer-folder`, `workspace-footer-branch` and `data-nav-id`; the workspace walks
  select them.
- `[chatComposerHeader]` and `[chatComposerNotice]` wrappers must stay outside `@if`; put the
  condition inside them, or Angular stops projecting the node when the condition flips.
- The strip behind the card uses existing tokens through `color-mix`, no new colour, border or
  shadow; the focus border belongs to the composer card only.
- The route-scoped layout rules in `global.scss` depend on the `[data-testid="workspace-chat"]`
  hook; removing it re-enables the library page wrapper's `min-h-screen` padding and page scroll.
- The page follows a turn through `HarnessSessionFollower` (`Session` item of the updates entry,
  `{ hidden: true }`): it reads `GET /sessions/:id/history?after=<last seq>` on each change, hands
  each durable event once and each text piece once (the text found in `partial` included), and
  folds them into run envelopes. The live frame sink is registered from `HarnessAgentChatTransport`
  and the GenUI action follower through `WorkspaceService.recordLiveFrame`; it folds only durable
  `session/event` events (deduplicated by sequence) so durable-only rows (`latest-reminder`,
  `skill-catalog`) appear live exactly as after reopening; non-durable agent frames are ignored by
  the turn fold.
- Turn telemetry attaches to the opening user message by the turn's durable `inputId` (user
  messages keep the durable payload id in `sessionTranscript`), falling back to input text and
  nearest timestamp for live messages with client ids; messages without `turn/start` keep
  rendering with no timer.
