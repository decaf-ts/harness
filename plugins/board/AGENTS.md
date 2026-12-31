# AGENTS.md - board

`@decaf-ts/harness-board` (id `board`): the board plugin. It owns the board screens under `src/ui/`
and its contract and bundle under `src/`; the task model, `/board` routes and board engine live in
the harness core. It is in `DEFAULT_ENABLED_PLUGINS` and not in `LOCKED_PLUGINS`: on by default,
and can be turned off. Layout and rules: skills `harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/shared/`: framework-free contracts both sides share, exported as `@decaf-ts/harness-board/shared`
  (`src/shared/index.ts`): `models/BoardColumnForm.ts`, the form model of the column window and the
  option setters `setStatusOptions` and `setSourceOptions`.
- `src/ui/`: the Angular side, compiled from source and left out of the `tsc` build. `plugin.ts`
  (`BoardPlugin`), `shell.ts` (the light entry `@decaf-ts/harness-board/ui/shell`),
  `public-api.ts` (`@decaf-ts/harness-board/ui`), `i18n/` and `helpers/address.ts`.
- `src/ui/layout/BoardLayoutModel.ts`: the settings section `/settings/board` (`BoardHeadingModel`,
  `BoardFilterModel`, `BoardTopModel`, `BoardBodyModel`, `BoardLayoutModel` with `static ownCard = true`);
  `src/ui/handlers/columns.handler.ts` (`BoardColumnsHandler`) runs its refresh, new column and scope line.
- `src/ui/services/columns.service.ts`: `DcfHarnessBoardColumnsService`, root injector; rows, scope,
  loading, failure, action error and the open window of the section; reads again after each change
  and on `BOARD_UPDATES`.
- `src/ui/components/columns/`: the rows of the settings section (`ngx-decaf-harness-board-columns`).
- `src/ui/components/harness-board-page/`: the board page component and its templates, styles,
  theme, spec, stories and README.
- `src/ui/components/new-task/`: the new-task window (`ngx-decaf-harness-board-new-task`).
- `src/ui/components/orchestration/`: the orchestration views (`ngx-decaf-harness-board-views`),
  the Board view of the `/orchestration/:workspaceId` page.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The screens are in this plugin; the task data and its transitions stay in the core. The
  application route `/orchestration/:workspaceId` mounts `DcfHarnessBoardViewsComponent` through
  `OrchestrationPage`; no plugin imports another.
- The board follows the `Board` update item (id `all`) through `HARNESS_PAGE_UPDATES`, with the
  source in `src/backend/server/updates/BoardSource.ts`; the source also announces a change of the
  columns (`BoardColumnService.onChange`).
- The `boardColumn` contributions of this bundle keep the ids of the base statuses, so each one
  announces a base column and `BoardColumnService` passes it over with no warning. A plugin that
  gives the board a column of its own uses `{ kind: "boardColumn", id, title, order, accepts, sourceId? }`;
  its id becomes `<pluginId>:<id>`.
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
