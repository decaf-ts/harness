# @decaf-ts/harness-board

Agent board: a kanban surface for turning intake tickets into delegated agent
work, with canonical columns and a local board source.

## What it does

- Contributes the `/board` page (`HarnessBoardPage`).
- Contributes the six canonical board columns (Intake, Planned, In progress,
  Review, Blocked, Done) as `boardColumn` descriptors.
- Contributes the local `boardSource`, so tasks created in the harness never
  disappear when an external source is disabled.

The task model, `/board` controller, and transition validation live in harness
core; disabling this plugin only hides the board screen and its columns. Task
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

2. Open **Board** in the rail (or go to `/board`).
3. Create a task with **New task**, or pull from a configured source with the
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
- **Board route redirects to Sessions** — the plugin is disabled. Enable it
  from **Extensions → Installed** and reload.
- **Transitions fail** — the server rejected the move (WIP limit or invalid
  transition); the board reloads and shows the reason in an alert.
- **Sources missing** — ticketing sources are contributed by their own plugins
  (`harness-board-jira`, `harness-board-github`); enable one to see its chip.
