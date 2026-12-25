# DcfHarnessWorkspacesChatComponent

`ngx-decaf-harness-workspaces-chat` is the chat region of the Workspace page: it places
`ngx-decaf-harness-chat` (`plugins/chat`, see its README) and binds it to the workspace. It builds the
`HarnessChatHost` from `WorkspaceService`, the workspace API and the router, starts the page data load,
and projects the approval selector and the microphone seat at the end of the composer and the footer
below it. Its host element keeps its default display, as before the split.

## New conversation row

Before the first message, the chat is empty and the page projects one row into
`[chatComposerHeader]`, in the strip behind the composer card:

- **Workspace selector** (`workspace-composer-workspace-trigger`): shows the active workspace title
  and opens a dropdown of `page.workspaces()` above the card; choosing one calls
  `WorkspaceService.selectWorkspace`, which starts the selected workspace's empty conversation and
  clears the text written in the previous one (the owner's build does the same; switching back does
  not restore it). An explicit workspace switch is different from the worktree move of the first
  send, which keeps the draft id, draft map, name draft and draft scope.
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
when the checkbox is checked. The busy flag covers the inspection and the creation, so a second send
is refused, and every await checks that the workspace and the fresh conversation are still the same;
when they moved on, nothing is sent, the draft stays, and any worktree the provider just created is
discarded (only a clean one it made; never one that existed or has changes) through
`NewSessionIsolationProvider.discard`. A slash command that adopts the session first ends the fresh
state, so the command and later messages stay in the same folder. While isolating, the composer
notice shows the creating status and ignores another send; a failure shows the provider's reason in
the notice (kept across a workspace-list refresh), keeps the draft, sends nothing, and a later
unchecked send proceeds in the current folder. Without git, or with the plugin off, no worktree
choice is offered. A conversation change during creation throws
`harness.workspace.composer.conversationChanged`, not the "cannot be created" copy. After the
creation ends, focus returns to the composer text area.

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

## Gotchas

- The workspace chat reads branding through `HarnessPreferencesService` provided by the host app
  (`HARNESS_PREFERENCES_API` bound to `HarnessApiClient`).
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
- The live frame sink is registered from `HarnessAgentChatTransport` through
  `WorkspaceService.recordLiveFrame`; it folds only durable `session/event` frames (deduplicated
  by sequence) so durable-only rows (`latest-reminder`, `skill-catalog`) appear live exactly as
  after reopening; non-durable agent frames are ignored by the turn fold.
- Turn telemetry attaches to the opening user message by the turn's durable `inputId` (user
  messages keep the durable payload id in `sessionTranscript`), falling back to input text and
  nearest timestamp for live messages with client ids; messages without `turn/start` keep
  rendering with no timer.
