# @decaf-ts/harness-projects

Projects surface for the decaf harness. The plugin adds the page where a person
creates, reviews, and manages projects and their folders.

## What it does

A project groups workspaces, sessions, and board work under one owner and one
set of defaults. This plugin contributes the screens only: the `Project` model,
its persistence, and the `/projects` controller live in harness core, so project
data stays queryable even when the plugin is disabled.

## What it contributes

- **Projects page** at `/projects` (side menu item Projects, `projectsGuard`) — the projects of the
  month with their server numbers, pinned/all/archived rows, cards, activity table filtered by
  period and agent, the inspector with the pause, pin and restore actions, and the "New project"
  window with registered and disk folders. The sidebar Views list the portfolio, "Portfolio spend"
  (`/usage`, while the usage plugin is on), "All open tasks" (`/projects?view=tasks`) and "Needs
  attention" (`/projects?view=attention`) of all projects; both task lists take `?project=<id>` as a
  filter (a second choice clears it) and a task opens its card on the orchestration page of its
  folder. One project has an address of its own, `/projects/:projectId` (`view=overview`, the
  default, or `view=tasks`): the title line switches project and view, the overview shows the
  tiles, folders, last tasks, last conversations and integrations, and an unknown project says so
  and leads to the list. On the portfolio the person selects cards and pauses, resumes or archives
  them in one action (the program repeats the single-project routes one after the other and names
  what failed), and exports the projects the search shows as `harness-projects-<YYYY-MM>.csv`
  (columns `name`, `key`, `billingCode`, `state`, `folders`, `openTasks`, `running`, `blocked`,
  `spend`, `currency`, `priceUnknown`, `budget`, one line for each currency, formulas protected).
  The routes live in the shell; the plugin is off, the guard sends the person to Home.
- **View Graph** — on the orchestration page, through the slot `orchestration.view`
  (panel `projects.orchestration-graph`, id in the address `?view=projects.orchestration-graph`):
  the task graph with what each task waits for, the critical path, cost of a task and of its
  branch, filters (all, blocked, ready, done), Mermaid/JSON export, "Run now" on a ready task and
  the window "Plan again" (preview the difference, then apply). The plugin is on by default
  (`DEFAULT_ENABLED_PLUGINS`); turned off, the tab is not there.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Project defaults are stored through
the core project model and its routes.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. Build it, then allowlist it at boot:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-projects node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/projects` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
hides the page; it does not delete projects. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with a model-capable persistence adapter.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Projects page is missing** — the plugin is not enabled. Add its package
  name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **A project exists but the page is hidden** — project data lives in core, so
  re-enabling the plugin brings the screen back without data loss.
