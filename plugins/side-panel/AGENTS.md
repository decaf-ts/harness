# AGENTS.md - side-panel

`@decaf-ts/harness-side-panel` (id `side-panel`): the side panel of the harness. Layout and rules: skills
`harness-plugin` and `harness-ui-components`.

## Import rules

| Who | May import |
| --- | --- |
| `src/ui/` | `@decaf-ts/harness-core/ui/common` (preferences, API address and token, resize handle, lazy loading, active plugins), `@decaf-ts/harness-core/ui`, and the library. Never `WorkspaceService`, another plugin or `src/frontend`; the page gives session, workspace and folder |
| `src/ui/registry.ts` | nothing at run time but `@angular/core`; from `@decaf-ts/harness-core/ui/common` types only, so that `src/ui` can import it without a circle |
| `src/ui/shell.ts` | the plugin class, the registry and the state service: no component, so the panel stays out of the first load |

Plugins and the application import `/ui/shell`; `src/ui` imports only `/ui/registry`; the Workspace page model mounts the component from `/ui`. The Workspaces plugin registers the page (`registerRightPanelPage`) in its `start()`.

## Server side

- `src/shared/`: `constants/tables.ts` (`SIDE_PANEL_SETTINGS_TABLE`) and `models/SidePanelSettings.ts` (the row and the form, with the defaults and the `@panel` of the settings section).
- `src/backend/settings.service.ts` (`SidePanelSettingsService`, `@service("harness-side-panel-settings")`) checks and persists the row; `settings.controller.ts` serves `GET` and `PUT /side-panel/settings`; `bundle.ts` registers both, each inside `ctx.effect`, and closes the generated routes with `expose("never")`.

## Tests

Angular specs beside `src/ui` run with `npm run test:frontend -- '../../../plugins/side-panel/src/ui/**/*.spec.ts'`.
Node tests of the server run with `npm --prefix plugins/side-panel run test:unit`.
Structure tests: `cd plugins/side-panel && npm run typecheck && npm run lint`; from the repository root,
`npx vitest run tests/unit/structure/plugin-structure.test.ts`.
