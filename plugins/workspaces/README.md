# @decaf-ts/harness-workspaces

Workspaces surface for the decaf harness. The plugin adds the page where a
person browses and switches project workspaces, owns the slots of the Workspace
page and keeps the workspace settings.

## What it does

A **harness workspace** is a folder on the computer that an agent can browse and
work in. It is not an npm workspace and it is not a plugin-loading root. This
plugin contributes the browsing surfaces; the workspace registry, the files API,
and branch coordination live outside it.

## What it contributes

- **Workspaces page** at `/workspaces` — browse, select, and switch the
  workspaces registered to a project.
- **Workspace settings** — the Workspace group of Settings > General and, for `deleteConversations`, `autoArchive` and `archiveRetention`, the card of Settings > Archived conversations; each screen saves only the fields it draws. `GET /workspace-settings` answers every
  field; `PUT /workspace-settings` saves the fields of the body and keeps the others. An invalid field answers 400 with
  a message that starts with it. The values are one row, `harness_workspace_settings`, with no generated route; until it
  exists, the `workspace` group an earlier version kept in the harness settings is copied to it once. The one model is
  `src/shared/models/WorkspaceSettings.ts`; a new option is a field of it, and a default (`DEFAULT_WORKSPACE_SETTINGS`) and a reader in `src/shared/settings.ts`.
  `deleteConversations` (boolean, off by default) allows deleting a conversation for good; the core reads it through
  `harness-workspace-settings.conversationsDeletable()`, and an older row without it reads as off.
  `autoArchive` (off by default) and `archiveRetention` (days as text, `"14"` by default) are the rule of the auto-archive: the core reads them through `harness-workspace-settings.autoArchivePolicy()` at each check, and nothing is deleted.
  The **Default editor** list comes from the open-in-app plugin's `/open-in-app/apps` through its client
  (`@decaf-ts/harness-open-in-app/ui/shell`); it is empty, with no error, while that plugin is off.

- **Checks section of the settings and Checks tab of the right panel** — `/settings/checks` (key `checks`, group
  `agents`, order 55): the stored checks of each workspace with their last result, the setup row, the
  `.harness/checks.json` row (write it, approve its hash), the suggestion window, the edit/add window, Run all, Stop and
  the log preview; the right panel tab `workspaces.checks` (`sidebar.right.pane.tab`, order 120, `hostInputs`
  `workspaceId`) draws the same checks of the folder of the conversation with only Run and See the log, why nothing may
  run, the link to Settings > Checks and the runs of before (10, "Show more", then the scroll, with the title of their
  task); one list component (`plugins/workspaces/src/ui/components/checks/`, read its README) and the section layout
  `src/ui/layout/ChecksLayoutModel.ts` with `src/ui/handlers/checks-section.handler.ts`. The approval of a checks
  file changed by a task stays in the board drawer (`plugins/board`).

- **Session info** — an icon between the two buttons at the end of the top bar, off until a conversation with a first
  message is open, opens a floating box: environment, conversation, cost and what other plugins give.
- **Side menu of the Workspace** — the left part of the Workspace page (`ngx-decaf-harness-workspaces-sidebar`): the
  actions of the side menu (Home, Search, Refresh, New session and the overflow; `@decaf-ts/harness-workspaces/ui/menu`),
  the folder selector or its name, the search box, the Fixadas and Sessões sections, one
  conversation row with its unread mark and its menu (Open in: New window and the installed applications; Pin/Unpin;
  Mark as unread/read; Rename; Fork; Export; Archive; Delete while `deleteConversations` is on), the
  stop-and-archive question, the rename question and the delete-for-good question, put together by
  `ngx-decaf-harness-workspaces-sessions-list` in one workspace or in all of them. The menu rows live in
  `helpers/conversation-menu.ts`, carry their keys (O, N, P, U, R, F, E, A, D) and a deleted conversation leaves the
  list at once; the state is one store for each list (`src/ui/services/session-list.store.ts`), loaded from
  `GET /workspaces/baseline` (workspaces with activity, pins and unread marks) and `GET /sessions/page` (the first 10,
  "Show more" and then the scroll; archived conversations are only in the settings). `session-marks`
  re-reads the marks once for a burst of notices, `session-deleted` removes the row for good and `session-removed`
  stays an archive. A conversation that is gone goes through one path in `WorkspaceService`
  (`forgetDeletedSession`): the notice, the list's `sessionDeleted` answer and a `404` of the open conversation
  when the connection comes back, for a conversation the server has shown to this page (any other one keeps its draft,
  queue, tab and attachments). What was typed, queued and attached in the open conversation goes to the new one that takes
  its place; a `session-title` notice updates the
  list and the open tab at once, keeping the same signals when the title does not change.
- **The Workspace page** — `WorkspaceService` (the open page, its tabs, composer, approval mode, queue and draft state,
  and the defaults of the project that holds the active folder: `projectDefaults`, read from
  `GET /workspaces/:id/projects` and again when a `Project` update arrives), the top bar host and its tab bar,
  the bottom part and the new-workspace dialog, the approval selector, and the lists of workspaces on the Home page
  with their card. A new conversation starts with the model and approval mode of the project of its folder when it
  sets them, else the last model and saved default and the mode of Settings > General; a conversation that has a
  message keeps its own model and mode. The undrawn `harness-workspaces-page` and `harness-workspace-session`
  screens live in `src/ui/undrawn/`. Files, git and terminal ask the page through `HARNESS_WORKSPACE_PAGE`.
- **First-workspace onboarding step** — `workspaces.onboarding` (slot `onboarding.step`, order 30, skippable): picks a
  folder through the shared core folder field (`ngx-decaf-harness-folder-field`) and its folder tree over the host directory
  routes (breadcrumb, Git badges from the server, inline new folder, keyboard navigation), names it from the folder until a
  name is typed and
  creates the workspace, then leaves for `/workspace/<id>`; skipping creates nothing and opens Home. Rules live in
  `DcfHarnessWorkspacesOnboardingService`.
- **Slots of the Workspace page** — `src/ui/slots.ts` declares where the panels of other plugins go: an action in the top
  bar after the new conversation button, the tabs of the right panel, the branch seat under the chat, the microphone seat
  of the composer, the bottom part, the read-only conversation window (`workspace.conversation`) and the two places of the
  session info box. `WorkspacesPlugin` (`src/ui/plugin.ts`) registers them.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Workspace roots and allowed-root
policy are enforced by the core workspace registry, not by this package.

## Always on

The plugin is one of the `LOCKED_PLUGINS` of `src/backend/core/config.ts`: it is enabled on every boot and can not be turned off
or removed. Build it with the others:

```bash
# from harness/
npm run build
npm run build:plugins
```

See [plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core workspace registry and files API.
- At least one workspace registered to the active project before the page has
  anything to show.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Workspaces page is missing** — the package is not built. Run `npm run build:plugins` and restart.
- **The file tree is empty or missing** — it is the tab of the files plugin
  (`plugins/files`): check that it is on and that the session has a workspace.
- **A path is rejected** — the core workspace policy rejected it
  (`WORKSPACE_FORBIDDEN_ROOT`/`WORKSPACE_PATH_NOT_ALLOWED`); choose a path inside
  an allowed root.


## Split view

The Workspace page draws one or two panes with `DcfHarnessWorkspacesPanesComponent`; each pane has its own `DcfHarnessConversationService`, and `DcfHarnessPanesService` owns the rest:

- **Address** (`split`, `splitWorkspace`): `goTo` of a pane and what opens or closes one end in one writer, which gives back its failure. `workspaceChanged` writes no address.
- **Each chat in its pane**: with two panes the body of each pane is positioned (`relative`), so the absolutely placed chat (`[data-testid="workspace-chat"]` of `global.scss`) fills its own pane and not the whole page. The menu of a conversation has Split view at the first level with the key `S`, and again inside Open in without the key.
- **Rest**: the pane with the focus always has its objects. The other has them while the page is on screen and has room for two; otherwise it is only its address, follows nothing and asks nothing. The component only tells whether there is room.
- **What is not sent** is kept before a pane rests, closes, or is drawn again on the page of another workspace (`suspend`). The chat of a pane is not made again when the other opens or closes.
- **A conversation or a workspace that is gone** goes once to the panes (`forgetSession`, `forgetWorkspace`), never to each conversation. With two, its pane closes, also at rest, and what was not sent goes to the new conversation of that workspace, with a notice.
- **On screen** is decided by the workspace of the first pane (`firstWorkspaceId`), the one of the path, for both chats and for `leaveWorkspaceGuard`.

`HARNESS_WORKSPACE_PAGE` answers for the focused pane outside a chat and for the pane's own conversation inside a chat.
