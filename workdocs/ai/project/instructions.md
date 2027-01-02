# Project instructions

## Commits

Every commit in this repository is made under ticket `DECAF-895`: the commit
subject is `DECAF-895 <summary>`.

## Decisions

- Remote control access (2026-12-26, owner). An admitted remote device has the same access as
  the computer (`RemoteSettings.access = "full"`, the default) unless the person sets `limited`,
  which keeps the S1 restrictions whole. One owner decides: `RemoteAccessService`
  (`harness-remote-access`) is read once from the stored row where the remote plugin loads or
  saves it; the visitor admitted at the door carries the access and every guard, route, update
  topic, live stream, WebSocket, terminal, approval and conversation rule asks it. A full device
  opens conversations with no `deviceOrigin` mark or ceiling; its approvals follow the computer's
  PIN and configured credential; the phone page shows the devices list and Leave. A change of the
  choice holds at once for open connections too. The entry itself is not loosened.
- A plugin owns its UI (2026-12-21, replaces "every UI component lives in `src/ui`"). A
  component of a plugin's capability lives in `plugins/<id>/src/ui/components/<name>/`, next to
  that plugin's `src/shared` and `src/backend`, and is imported as `@decaf-ts/harness-<id>/ui`.
  A component many plugins use lives in
  `plugins/core/src/ui/components/`. The move of the screens is done: `src/ui` holds only what
  belongs to no plugin (`agent/` frozen, `stories/` and `testing/`).
  `src/frontend` is only the app shell: routes, registrations and wiring. This also applies
  to every queued spec and ticket. The right panel is the plugin `plugins/side-panel`; `src/ui`
  takes from it only `@decaf-ts/harness-side-panel/ui/registry`.
- The core plugin is shared (2026-12-26, owner): every plugin's UI may import `@decaf-ts/harness-core/ui`, its subpaths and `/shared`, never its backend.
- One settings model per plugin (2026-12-22). A plugin that has settings has a `@table` model for them,
  saved through the decaf persistence and drawn by the renderer; a new option is a field of that
  model, never a second one. Lists of records are their own models. What does not have to come back
  (tabs and panes of the right panel, live processes, caches) has no model. Creating or changing a
  plugin starts with the skill `harness-plugin`.
- New UI classes are named `DcfHarness<Name><Type>` (2026-12-21); existing classes are not
  renamed yet (`TICKET-21-12-2026-21`).
- Short folder and file names (2026-12-22). A component folder and its files never repeat `harness` or
  the plugin name; class names keep `DcfHarness<Name><Type>`. Applies to new code; existing code is
  renamed gradually. Rule and examples: skill `harness-ui-components`, Folder and names.
- Plugins that can never be turned off (2026-12-22): `LOCKED_PLUGINS` in `src/backend/core/config.ts`, today the core,
  workspaces and chat plugins. They show no switch; every other plugin keeps its own. A new name there needs the owner's word.
- One contract of decorators per kind of file in a plugin (2026-12-23): the class that extends `HarnessLayoutModel` has only `@uislot`;
  its inner classes take `@uielement`, `@uislot` or `@uichild`; a position has one of them. The table and the reasons:
  skill `harness-plugin`, `references/decorators.md`.
- Skill before, structure test after, for every change in a plugin (2026-12-23), delegated work included. The contract is never
  broken: where it does not fit, ask the owner. The three steps: root `AGENTS.md`, "Creating or changing a plugin".
- Live connection (2026-12-26, owner; replaces "One live channel" of 2026-12-25). One entry for what arrives by itself, for every plugin: a screen
  asks for an item (this folder, this conversation) with `observe()`, and no screen or plugin opens a connection by itself or knows what carries it.
  - Types today: SSE and WebSocket. The type is stored (`GeneralSettings.connection`) and is the default. A page may hold one shared connection of each type,
    and one for each plugin with its own, opened only when used. A change of the stored type applies when the page is loaded again. A new type changes no caller.
  - It is an adapter over decaf: `HttpAdapter` of for-http in the browser, the events module of for-nest in the server; only the WebSocket side is ours. No Angular inside.
    The names of types and routes are constants in `shared`. Read the newest code of the decaf repositories before writing anything new.
  - What is stored announces its own change; what is not (terminal, folders) is published by the adapter. After a drop the page receives the present state, not what it missed.
  - A small notice shares the connection; a continuous heavy flow has its own, so that it does not hold the queue of the others. Shared (the default): files, git,
    notices, files extras, conversation, workflow and agentic runs, recovery. Own: terminal and the live image of the browser.
  - A plugin says its type and whether it wants a connection of its own by the constructor of the base class: `super({ connection: { type, own: true } })`, both optional. A given type
    holds whatever is stored; a plugin with nothing special writes no constructor. The skills must let whoever makes a plugin decide this alone
    (skill `harness-plugin`, `references/updates.md`).
  - Order, one step at a time and each one tested by the owner: Files (done), Git, notices and files extras, conversation, workflow with agentic runs and recovery,
    terminal and live image; the old WebSocket is gone.
  - Refused: one stream class per kind, the type chosen by the front end, names with "Live", repeated code, the design of AD-088 to AD-090.
- Workspace sidebar (2026-12-26, owner). Home, Settings and Workspace wrap the shell of for-angular (`menuMain`, `main`), never copy it; our panels stay.
  The look of the menu is the library's (only `--dcf-menu-*` tokens here, no `menu.css`); no CSS written over CSS. How the menu opens is `GeneralSettings.sideMenu`, for every page,
  apart from `sidebarCollapse`, of the Workspace only. Not decided: conversations as items of the library menu; ask first.
- One menu (2026-12-26, owner). Every menu of the harness is `ngx-decaf-harness-menu` (`plugins/core/src/ui/components/menu`): the caller gives the list, the component draws it;
  search is an option and makes it a selector. A submenu opens a new box at the right with the first still open; the content of a box is never replaced. Files uses it;
  the others move one by one, each with the owner's yes: Git, right panel, open-in-app, Browser, Providers, and the model selector of the chat last.
- Right panel (2026-12-26, owner). It **is** the plugin `plugins/side-panel`, on and locked (`DEFAULT_ENABLED_PLUGINS`, `LOCKED_PLUGINS`), with settings of its own (`closedTabs`, `openInNewConversation`, `closeWithLastTab` at `/side-panel/settings`): neither `workspaces`, since other pages will use it, nor `core`, since it has too much
  logic (`TICKET-26-12-2026-01`, which also renamed the plugin `open-with` to `open-in-app`). The page gives its session, workspace and folder with `registerRightPanelPage`; the Workspace does so in its plugin's `start()`. `src/ui` takes from it only `@decaf-ts/harness-side-panel/ui/registry`.
- Text size (2026-12-26, owner). Fixed, not fluid: 14px, and 16px in windows of 2400px or more; both can be changed in Settings > General.
- Faded text (2026-12-26, owner). A text that looks disabled still has a measured contrast of at least 4.5:1, in light and dark.
- This is a product, never worse than the competition (2026-12-24, owner). Before proposing, building, restricting or reviewing anything,
  compare with what the reference and the tools a user already has (Claude Code, Codex) do. What works there works here. A restriction
  they do not have needs a real harm shown and the owner's word; "a reviewer flagged a risk" is not a reason to take a capability away.
  Server credentials stay hidden from commands.
- Architecture before tests (2026-12-26, owner). The number of tests does not show quality: a test of something wired by hand only proves the wiring.
  Before building, name the one place that owns the decision (adapter, service or setting) and make every caller go through it, so that a change of
  carrier, provider or mode is one parameter or one setting, never an edit in each caller. The screen asks for data and does not know what carries it.
  What a person or an operator may choose is a setting, not a constant in the code. A review checks this first, before counting tests; a delivery whose callers bypass the owner of the decision is refused.
- A folder is of one project (2026-12-30, spec `projects-page`; updated 2027-01-01, spec `default-project`). `ProjectService` (`src/backend/core/project/ProjectService.ts`) owns `projectOf` and `holds`: `workspaceId` is the main folder and `workspaceIds` the others; a folder put in another project through the routes moves there, taken out of every other project in the same exclusive change (no `409` about the folder, no `move` option), and its linked worktrees leave with its main checkout; `TaskService`, `BoardService`, `IntegrationBindingService`, `EffectiveBindingResolver` and `CostService` ask `projectOf`, never `workspaceId` by themselves. `ProjectService.suggestFor(path)` names the project suggested for a new folder: the folder rule and the repository rule leave the Default project out (inside a project folder, deepest wins; else the single project of the same repository owner; archived never), and with no match the rule ends in Default as `{ projectId: "default", reason: "default" }` while the Default row exists and is not archived (renamed or paused Default is still suggested by its id; archived or missing Default, or no match, gives `null`); `GET /host/directory/project-suggest` serves it and `POST /workspaces` without a project applies it to a new folder.
- The Default project is empty and ordinary (2026-12-31, spec `account-login`; updated 2027-01-01, spec `default-project`). `ProjectService.ensureDefault()` runs at server start and creates the `harness_projects` row with id `default`, name `Default`, key `DEFAULT` (or `DEFAULT-2`...) and no folder when no row has that id; a renamed or archived row is kept. A new folder that matches no other project goes into Default, and the new-workspace window preselects it; "No project" stays a choice (`projectId: null` in the window or `POST /workspaces`). The product migrates nothing: old folders with no project stay without one (the owner's data was moved once by hand).
- A paused project starts nothing (2026-12-30, spec `projects-page`). `ProjectService.stopped` is the one answer, asked by the conversations, the task flow, agentic runs, workflows and messages; `ProjectActionsService` (`src/backend/server/services`) pauses with or without stopping what runs, resumes, archives and restores, and stores the change through `ChangeLogService`. A bulk action on the page repeats the single-project routes one project after the other; there is no route for many projects.
- A limit is of the local month, in its currency (2026-12-30). `BudgetLayer` limits (`limit`, `providerCaps`, `agentCaps`) and `perTask` count the stored calls of the present local month in the currency of the layer, never adding two currencies; a `daily` limit counts the present local day, `perRun` counts the calls of one run whatever the day, and a task's own `budgetUsd`/`budgetTokens` counts its whole life and subtree. Amounts of other currencies are named (`uncounted`) and never added; calls with no known price are counted apart (`callsWithoutPrice`).
- Prompt Studio evaluators (2026-12-31, owner). The plan includes every evaluator type the Promptmetheus picker lists, the ones it marks "soon" included: the harness has the means to validate them. "Soon" in the reference never puts a type out of scope.
