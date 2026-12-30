# AGENTS.md - evals

`@decaf-ts/harness-evals` (id `evals`): the evals plugin. It owns the evaluation screens under
`src/ui/` and its contribution contract under `src/`; the eval engine, datasets, grading and run
limits live in `src/backend/core/eval` and the server eval controller. Layout and rules: skills
`harness-plugin` and `harness-ui-components`.

## Layout

- `src/contracts.ts`, `src/index.ts`: the contribution contract and bundle the loader reads.
- `src/ui/`: `plugin.ts` (`EvalsPlugin`), `shell.ts` (`@decaf-ts/harness-evals/ui/shell`) and
  `public-api.ts` (`@decaf-ts/harness-evals/ui`).
- `src/ui/components/harness-evals/`: the four evaluation pages (suites/cases, run, results and
  prompt comparison) with their templates, styles, themes, specs and stories.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The screens are here; the eval services and storage stay in the core. No route or slot draws
  these screens today.
- Do not import host internals. The UI uses `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin name.
- `tests/unit/structure/plugin-structure.test.ts` and `settings-layouts.test.ts` check the
  structure; a new plugin starts with no pending row.

## Tests

Angular specs sit beside their source in `src/ui` and run at the repository root with
`npm run test:frontend -- '../../../plugins/evals/src/ui/**/*.spec.ts'`. Structure checks:
`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
