# AGENTS.md - session-auto-resume

`@decaf-ts/harness-session-auto-resume` (id `session-auto-resume`): the plugin that continues
interrupted turns after a restart or crash. It owns the server bundle, the auto-resume service,
its persisted markers and report models, the `/session-auto-resume` controller, plus the recovery
cards and group components under `src/ui/components/`.
Layout and rules: skills `harness-plugin` and `harness-ui-components`; persistence rules in
`harness-plugin`, `references/persistence.md`.

## Layout

- `src/backend/`: `SessionAutoResumeService`, its controller, the persisted models and the
  `RecoverySource` of the updates entry; `src/bundle.ts` and `src/index.ts` register it.
- `src/shared/index.ts`: the framework-free contracts of `src/contracts.ts`; the `./shared` and
  `./ui` package entries serve it so the browser build does not load the server root.
- `src/ui/`: `plugin.ts` (`SessionAutoResumePlugin`), `shell.ts`
  (`@decaf-ts/harness-session-auto-resume/ui/shell`) and `public-api.ts`
  (`@decaf-ts/harness-session-auto-resume/ui`), which also exports the recovery types.
- `src/ui/components/`: `harness-recovery-card`, `harness-recoverable-group` and
  `harness-recovery.types.ts`, with templates, styles, themes, specs and stories.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The recovery policy, decision routes and stored run records belong to this plugin; the session
  log and turn engine belong to the core. No route or slot draws the recovery screens today.
- Do not import host internals. The UI uses `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin name.
- `tests/unit/structure/plugin-structure.test.ts` and `settings-layouts.test.ts` check the
  structure; a new plugin starts with no pending row.

## Tests

Server tests run with `npm --prefix plugins/session-auto-resume run test:unit` (and its
`tests/integration` cover the resume-once scenarios). Angular specs sit beside their source in
`src/ui` and run at the repository root with
`npm run test:frontend -- '../../../plugins/session-auto-resume/src/ui/**/*.spec.ts'`.
