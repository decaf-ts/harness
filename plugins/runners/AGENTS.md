# AGENTS.md - runners

`@decaf-ts/harness-runners` (id `runners`): the runners plugin. It owns the runners screen under
`src/ui/` and its contribution contract under `src/`; the runner service and runner selection live
in the harness core. Layout and rules: skills `harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/ui/`: `plugin.ts` (`RunnersPlugin`), `shell.ts` (`@decaf-ts/harness-runners/ui/shell`) and
  `public-api.ts` (`@decaf-ts/harness-runners/ui`).
- `src/ui/components/harness-runners/`: the runners page with its template, styles, theme, spec,
  stories and README.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The screen is here; the runner contracts and execution stay in the core. No route or slot draws
  this screen today.
- Do not import host internals. The UI uses `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin name.
- `tests/unit/structure/plugin-structure.test.ts` and `settings-layouts.test.ts` check the
  structure; a new plugin starts with no pending row.

## Tests

Angular specs sit beside their source in `src/ui` and run at the repository root with
`npm run test:frontend -- '../../../plugins/runners/src/ui/**/*.spec.ts'`. Structure checks:
`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
