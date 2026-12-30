# AGENTS.md - projects

`@decaf-ts/harness-projects` (id `projects`): the projects plugin. It owns the projects screens,
the project settings component, the workspace picker, the integrations bindings panel and the task
graph canvas under `src/ui/`, plus its contribution contract under `src/`; the projects data,
bindings and graph engine stay in the core and their services. Layout and rules: skills
`harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/ui/`: `plugin.ts` (`ProjectsPlugin`), `shell.ts` (`@decaf-ts/harness-projects/ui/shell`)
  and `public-api.ts` (`@decaf-ts/harness-projects/ui`).
- `src/ui/components/`: `harness-projects-page`, `harness-project-settings`,
  `harness-workspace-picker`, `harness-integrations` and `graph-canvas`, each with its template,
  styles, theme, spec and README where the folder holds a component or page.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The project and integration data, their persistence and the graph layout live in the core; no
  route or slot draws these screens today.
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
