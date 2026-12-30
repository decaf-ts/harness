# @decaf-ts/harness-board

Agent board: a kanban surface for turning intake tickets into delegated agent
work, with canonical columns and a local board source.

## What it does

- Owns the orchestration page `/orchestration/:workspaceId` (`DcfHarnessBoardViewsComponent`,
  mounted by the application route `OrchestrationPage`) and its side-menu item: the board of the
  workspace, or of its whole project, updated by the `Board` update item. Its own views are the board
  and the **History** (order 50): the past orchestrations of the workspace, archived ones included,
  read page by page from `GET /orchestrations?workspaceId=&page=&limit=`; a row opens
  `/orchestration/<workspace>?sessionId=<id>`.
- Contributes the board page (`HarnessBoardPage`), its new-task window
  (`DcfHarnessBoardNewTaskComponent`) and the orchestration views
  (`DcfHarnessBoardViewsComponent`).
- Contributes the six canonical board columns (Intake, Planned, In progress,
  Review, Blocked, Done) as `boardColumn` descriptors.
- Contributes the local `boardSource`, so tasks created in the harness never
  disappear when an external source is disabled.
- Declares the slot `orchestration.conversation` (`src/ui/slots.ts`, registered in `BoardPlugin.start()`):
  the read-only conversation the drawer window opens, given by the agents plugin with
  `DcfHarnessAgentsRunConversationComponent` (`plugins/agents/src/ui/panels.ts`). A plugin that is off
  gives no injector and then the Open conversation button for a run is not shown.

The plugin is on by default (`DEFAULT_ENABLED_PLUGINS`, not locked): turning it off removes the
Orchestration item from the side menu, leads `/orchestration` to Home and leaves an open
orchestration page. The task model, `/board` controller, update source and transition validation
live in harness core; disabling this plugin only hides the board screens and their columns. Task
data stays queryable.

## Quick start

Build the workspace, then boot the harness with the plugin allowlisted (or boot
every built plugin with `npm run mmpm`):

```bash
# from harness/
npm run build
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-board node bin/harness.cjs web
```

1. Enable the plugin at runtime (skip when it is already allowlisted at boot):

   ```sh
   curl -X POST http://127.0.0.1:3080/plugins/@decaf-ts%2Fharness-board/enable
   ```

2. Open **Orchestration** in the side menu (or go to `/orchestration`); it opens the last
   workspace, else the first one, else Home.
3. Create a task with **New task** from the board, or pull from a configured source with the
   source chip in the toolbar.
4. Select a card to open the task drawer and advance it through the columns.

## Usage from chat and commands

- Ask the harness to "decompose this ticket onto the board" and it will create
  tasks through the task engine.
- The command palette (`Ctrl`/`⌘K`) indexes the Board destination while this
  plugin is enabled.

## Idea-to-board flow

1. **Intake** — an imported or manually created task with no plan yet.
2. **Planned** — the task has a decomposed graph.
3. **In progress** — an agent run is working the task.
4. **Review** — evidence is attached and awaiting a reviewer.
5. **Done** — shipped; the card links to the session, diff, and evidence.

## Troubleshooting

- **Board is empty** — either no tasks exist for the project, or the local
  source has not been used yet. Use **New task** to create one.
- **Orchestration leads to Home** — the plugin is disabled. Enable it from
  **Extensions → Installed** and reload.
- **Transitions fail** — the server rejected the move (WIP limit or invalid
  transition); the board reloads and shows the reason in an alert.
- **Sources missing** — ticketing sources are contributed by their own plugins
  (`harness-board-jira`, `harness-board-github`); enable one to see its chip.
