# AGENTS.md - settings

`@decaf-ts/harness-settings`: general and theme settings (v2 plugin, id `settings`, on by default).

## Boundaries

- `src/shared/models/GeneralSettings.ts` is the only settings model: the stored row and the form of both
  tabs. A new general or theme option is a field of it, its reader in `src/shared/settings.ts`, and its name
  in the fields of a tab (`src/ui/helpers/settings-tabs.ts`).
- `src/shared/` never imports `node:*`, Nest, Angular or `@decaf-ts/harness/shared` (the plugin build does
  not resolve it).
- `src/backend/`: `GeneralSettingsService` (`harness-general-settings`) validates, merges and stores the row
  and copies the old groups of `harness-settings` once; a failed read of them throws and stores nothing.
  `GeneralSettingsController` serves `/general-settings`. The bundle closes the generated routes.
- `src/ui/`: the page, its card, form, section, tabs, palette and upload rows. It imports only `../shared`,
  `@harness/*`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.

## What stays outside

- The logo and favicon images, their versions and `/branding/:target`: `src/server`.
- `ngx-decaf-harness-settings-item`, the theme and palette services and the mode buttons: `src/ui/harness`.
- `HarnessPreferencesService` (`@harness/ui`): the store the chat, shell and sidebar read. The core names
  the values it reads in `HarnessGeneralValues`; keep that type in step with the model.
- Workspace and Files groups drawn under the general settings: their models and storage are not of this
  plugin. `src/frontend` mounts them (`plugin-settings.registry.ts`).

## Tests

`tests/unit/plugins/settings`, `tests/integration/plugins/model-settings.test.ts` (restart and old groups),
specs beside the components, and `src/frontend/src/app/components/main/main.component.spec.ts` for the page.
