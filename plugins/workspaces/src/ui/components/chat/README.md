# DcfHarnessWorkspacesChatComponent

`ngx-decaf-harness-workspaces-chat` is the chat region of the Workspace page: it places
`ngx-decaf-harness-chat` (`plugins/chat`, see its README) and binds it to the workspace. It builds the
`HarnessChatHost` from `WorkspaceService`, the workspace API and the router, starts the page data load,
and projects the approval selector and the microphone seat at the end of the composer and the footer
below it. Its host element keeps its default display, as before the split.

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
