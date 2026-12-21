# HarnessWorkspaceChatComponent

`ngx-decaf-harness-workspace-chat` is the chat region of the Workspace page. It projects the
shared `AgentChatService` transcript into the library chat conversation/message components,
renders per-turn activity between each user message and its reply, mounts the chat navigation
rail in the trailing gutter and hosts the chat composer with the workspace footer below it.

## Layout

- The root is a `@container` flex column that fills its parent (`h-full min-h-0`); the viewport
  subtraction was removed. The workspace route's page wrapper is height-constrained in
  `src/frontend/src/global.scss` (scoped by the chat root) so `ion-content` does not scroll and
  the chat root bottom matches the shell main bottom.
- `ngx-decaf-chat-conversation` is the only vertical scroller; the composer block and footer are
  `shrink-0`. The transcript column is centred at `max-w-3xl` (768 px) and the composer card at
  `max-w-[768px]`.

## Footer

Below the composer one 24 px row with 12 px top margin shows muted 13 px text and 14 px Tabler
icons: folder icon + the active workspace `title`, laptop icon + translated "Local", and, when
`WorkspaceService.branch()` has one, git-branch icon + the current branch. The branch label is
middle-truncated keeping the leading segment and the ends of the final segment (`spec/harness-ui...and-elements`);
the full branch stays in `title` and the `Branch: <name>` aria-label. A non-git workspace or an
unreadable branch omits the branch item without surfacing an error.

## Turn activity

`WorkspaceService.turns` folds durable history and live SSE frames through
`projectSessionTurns` (`@decaf-ts/harness/shared`). The component maps the Nth user message to
the Nth turn and renders `ngx-decaf-chat-telemetry variant="turn"` after that user message,
between the user bubble and the assistant messages. The telemetry header/panel shows the timer,
injected context rows (one per `system/message.sections` entry plus latest-reminder and skill
catalog rows; old logs fall back to one "System prompt" row), and the failed-turn error block
with Retry wired to the existing `retryFailedTurn()`. Tool rows stay in the assistant message
(`groupTools` + `ngx-decaf-chat-tool variant="row"`) below the injected-context group and the
reply follows. Turns without a `turn/start` render no timer.

## Attach button and composer

The composer passes the attachment-input theme override without a `glyph` slot, so the shared
`ngx-decaf-chat-attachment-input` renders its fallback `ngx-decaf-chat-icon name="plus"`
(Tabler `tabler-plus`) at 14 px; the translated label, title, 28 px target and file staging stay
unchanged. The `@` file picker, attachment pill, context meter, model selector, approval
selector, mic button, queueing while running and error block are unchanged.

## Chat navigation

The component derives `ChatNavigationItem[]` from `messages()` (one per user message; title is
the normalized user text, preview is the following assistant reply text), marks each user
message wrapper with `data-nav-id`, and mounts `ngx-decaf-chat-navigation` with
`activeId = activeNavigationId()` and `(navigate)="handleNavigateToMessage($event)"`. Navigation
scrolls `[data-slot="transcript"]` so the target message is at the top (reduced motion aware);
a scroll listener tracks the user message in the transcript top area as the active mark. Items
and previews update live while a reply streams.

## Branding readers

The empty-session greeting injects the root `HarnessPreferencesService` (`src/ui/harness/settings`):
a non-empty `branding.heroHeadline` replaces the translated `harness.workspace.greeting.title` as
the greeting title, and a non-empty `branding.heroBadge` renders through the greeting's `badge`
input (empty or whitespace-only values render neither override). The workspace greeting theme
override carries the badge styling with harness tokens. Saving branding text in Settings updates
the signals, so the readers update without a reload.

## Gotchas

- The workspace chat reads branding through `HarnessPreferencesService` provided by the host app
  (`HARNESS_PREFERENCES_API` bound to `HarnessApiClient`).
- Do not regress `data-testid="workspace-chat"`, `workspace-composer`, `workspace-footer`,
  `workspace-footer-folder`, `workspace-footer-local`, `workspace-footer-branch` and
  `data-nav-id`; the workspace walks select them.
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
