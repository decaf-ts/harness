# AGENTS.md - projects

`@decaf-ts/harness-projects` (id `projects`): the projects plugin. It owns the projects screens,
the project settings component, the workspace picker, the integrations bindings panel, the task
graph canvas (also the view Graph of the orchestration page through the slot `orchestration.view`)
and the window "Plan again" under `src/ui/`, plus its contribution contract under `src/`; the
projects data, bindings and graph engine stay in the core and their services. It is in
`DEFAULT_ENABLED_PLUGINS`. Layout and rules: skills `harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/ui/`: `plugin.ts` (`ProjectsPlugin`, with `texts` from `i18n/` and `panels`),
  `panels.ts` (`ProjectsOrchestrationGraphPanel`, slot `orchestration.view`), `shell.ts`
  (`@decaf-ts/harness-projects/ui/shell`) and `public-api.ts` (`@decaf-ts/harness-projects/ui`).
- `src/ui/components/`: `harness-projects-page` (portfolio, card selection with the bulk Pause,
  Resume and Archive menu and the `harness-projects-<YYYY-MM>.csv` export, task lists, one project
  with overview, tasks and `view=settings`, inspector with Keys and Defaults rows),
  `harness-project-settings` (the cards About, Folders, New conversations, Keys, Integrations,
  Budget, Work of this project and Changes of one project, through the settings kit),
  `harness-workspace-picker`, `harness-integrations`, `graph-canvas` and `replan`, each with its
  template, styles, theme, spec and README where the folder holds a component or page.
- `src/ui/services/orchestration-graph.service.ts` (`DcfHarnessProjectsOrchestrationGraphService`):
  the data and actions of the graph view (graph read, board updates, profiles, "Run now" with the
  approval owner, "Open the task", the fill of "Plan again"); `src/ui/helpers/export.ts`: Mermaid
  and JSON export of the graph and `projectsCsv`/`downloadProjectsCsv` of the projects (formula
  protection and RFC 4180 quoting written there, no link to another plugin);
  `src/ui/helpers/address.ts` (`projectsAddress` of `/projects/<id>?view=&project=`;
  the shape of `orchestrationAddress`); `src/ui/helpers/format.ts` (`formatMoney` and `ago`);
  `src/ui/i18n/{en,pt}.json`: `harness.projects.graph.*` and the page texts (`harness.projects.*`).

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The project and integration data, their persistence, the graph layout and the replan diff/apply
  engine live in the core; the projects page route, its `ProjectsPage` model and `projectsGuard`
  live in the application shell (`src/frontend/src/app`), and the slot `orchestration.view` draws
  the graph view on the orchestration page. Turning the plugin off while `/projects` is open sends
  the page to Home from `ProjectsPlugin.start()`.
- The defaults of a project's new conversations live on the `Project` (`defaults`, `@prop()`):
  whole object written, `null` clears, a model without provider or an unknown mode is `400`.
  The page's pause window is one `#pauseDialog` template; `harness-project-settings` emits
  `pauseEvent`/`resumeEvent` and the page owns the window and the resume approval flow.
- Do not import host internals. The UI uses `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector (the graph canvas is
  `ngx-decaf-harness-graph-canvas`); its folder name never repeats the plugin name.
- `tests/unit/structure/plugin-structure.test.ts` and `settings-layouts.test.ts` check the
  structure; a new plugin starts with no pending row.

## Tests

Angular specs sit beside their source in `src/ui` and run at the repository root with
`npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts'`. Structure checks:
`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
