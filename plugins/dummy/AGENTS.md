# AGENTS.md - dummy

The smallest complete plugin: the model to copy for a new one. Rules and steps: skill `harness-plugin`
(`workdocs/ai/skills/harness-plugin/SKILL.md`). It is only a reference: `decaf.plugin.reference` in `package.json` keeps it out of
the server and of the application, and a copy must remove that line. It has `GET /dummy/ping`, the "Click me" tab that calls
it, the `dummy.echo` command and a settings page with two fields.

## Layout

- `src/shared/`: what both sides use. No Node, Nest or Angular import. `models/DummySettings.ts` is the settings row and form.
- `src/backend/`: `bundle.ts` registers the server side; `ping.controller.ts` is the route; `settings.controller.ts` and
  `settings.service.ts` load, check and save the settings.
- `src/ui/`: the Angular side, compiled from source and left out of the `tsc` build. `shell.ts` is the light entry
  (`@decaf-ts/harness-dummy/ui/shell`) with `plugin.ts` (the `HarnessPlugin` class) and `panels.ts` (`@panel`); nothing it reaches
  imports a component. `public-api.ts` is the full entry (`@decaf-ts/harness-dummy/ui`).
- The skill quotes these files: change both together.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- Do not import host internals. The backend uses `@decaf-ts/ui-decorators/plugin` and `@decaf-ts/integrations/plugins/sdk`; the UI
  uses `@decaf-ts/harness-core/ui/shell`, `@harness/ui`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Every registration must be disposable through the host context.
- No file of the application names it (`tests/unit/structure/plugin-list.test.ts`): its `src/ui` is compiled only by its specs, so
  they import `shell.ts` and `public-api.ts`.
- A test that needs it on a server gives its folder in `pluginDirs`.
- Two settings at most: it shows the rules, not the options.
- Theming is CSS-first: add rules to `theme/dummy.css`; never generate a theme class or convenience wrapper.

## Tests

`tests/unit/**/*.test.ts` for the server side (`npm run test:unit`). The Angular specs (`*.spec.ts`) sit beside their source in
`src/ui` and run with `npm run test:frontend -- '../../../plugins/dummy/src/ui/**/*.spec.ts'` at the repository root.
