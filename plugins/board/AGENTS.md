# AGENTS.md - board

`@decaf-ts/harness-board` (id `board`): the board plugin. It owns the board screens under `src/ui/`
and its contract and bundle under `src/`; the task model, `/board` routes and board engine live in
the harness core. Layout and rules: skills `harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/ui/`: the Angular side, compiled from source and left out of the `tsc` build. `plugin.ts`
  (`BoardPlugin`), `shell.ts` (the light entry `@decaf-ts/harness-board/ui/shell`) and
  `public-api.ts` (`@decaf-ts/harness-board/ui`).
- `src/ui/components/`: the board page component and its templates, styles, theme, spec, stories
  and README.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The screens are in this plugin; the task data and its transitions stay in the core. No route or
  slot draws the board screens today.
- Do not import host internals. The UI uses `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin name.
- `tests/unit/structure/plugin-structure.test.ts` and `settings-layouts.test.ts` check the
  structure; a new plugin starts with no pending row.

## Tests

Angular specs sit beside their source in `src/ui` and run at the repository root with
`npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'`. Structure checks:
`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
