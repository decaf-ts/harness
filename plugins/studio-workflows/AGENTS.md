# AGENTS.md - studio-workflows

`@decaf-ts/harness-studio-workflows` (id `studio.workflows`): the Studio Workflows plugin. It owns
the workflow canvas, block palette, block inspector and the pure block/run helpers under `src/ui/`,
plus its contribution contract under `src/`; the workflow engine, storage and streaming live in
`src/backend/core/workflow` and the workflow capability plugin. Layout and rules: skills
`harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/ui/`: `plugin.ts` (`StudioWorkflowsPlugin`), `shell.ts`
  (`@decaf-ts/harness-studio-workflows/ui/shell`) and `public-api.ts`
  (`@decaf-ts/harness-studio-workflows/ui`).
- `src/ui/components/`: `harness-workflow-canvas`, `harness-block-inspector`, the block mix and
  live-run helpers, their templates, styles, themes, specs and stories.
- `src/ui/undrawn/`: `harness-block-palette` (no screen draws it today; kept exported with its spec
  and stories).

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The engine, run persistence and streaming stay in the core and the workflow capability plugin.
  The application mounts the canvas on `/studio/workflows` and `/studio/workflows/:workflowId`
  (`src/frontend/src/app/pages/workflows/WorkflowsPage.ts`).
- Do not import host internals. The UI uses `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin name.
- `tests/unit/structure/plugin-structure.test.ts` and `settings-layouts.test.ts` check the
  structure; a new plugin starts with no pending row.

## Tests

Angular specs sit beside their source in `src/ui` and run at the repository root with
`npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'`. Structure
checks: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
