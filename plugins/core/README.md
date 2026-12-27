# @decaf-ts/harness-core

General and theme settings of the harness (Settings > General, with the tabs Generals and Theme), and the settings
components every plugin uses (`plugins/core/src/ui/components/settings`, imported from `@decaf-ts/harness-core/ui`). Also the base class of a plugin in the browser, `HarnessPlugin`
(`plugins/core/src/ui/plugin`, imported from `@decaf-ts/harness-core/ui/shell`).

What many plugins take besides settings is in `@decaf-ts/harness-core/ui/common` (`plugins/core/src/ui/common.ts`):
the API types and client, attachments, mentions, lazy loading and active plugins, preferences, the theme services, the
workspace contracts, modal, resize handle, theme mode, artifact diff and code block. The undrawn components (no route,
slot or template draws them yet) live in `plugins/core/src/ui/undrawn`; the main `@decaf-ts/harness-core/ui` entry
exports them.

The slots are here too: `HarnessLayoutModel`, `HarnessPageModel`, `@uislot`, the slot registry (`plugins/core/src/ui/slots`) and the outlet
`ngx-decaf-harness-slot-outlet`, imported from `@decaf-ts/harness-core/ui/slots`.

The Markdown reader is `ngx-decaf-harness-markdown` (`plugins/core/src/ui/components/markdown`), imported from `@decaf-ts/harness-core/ui/markdown`.

The token stylesheets are `plugins/core/src/ui/styles/variables.css` and `plugins/core/src/ui/styles/tokens.css`; `angular.json` registers `variables.css` as the single harness stylesheet.

- `GET /general-settings` answers every field; `PUT /general-settings` saves the fields of the body and
  keeps the others. An invalid field answers 400 with a message that starts with it.
- The values are one row, `harness_general_settings`, with no generated route. Until it exists, the
  `preferences` and `branding` groups an earlier version kept in the harness settings are copied to it once.
  The row is reread from disk on `GET /general-settings` and before a command starts, so a save from
  another server on the same data root applies without a repository observer.
- Always on: it is one of the `LOCKED_PLUGINS` of `src/backend/core/config.ts`. The application uses the default values
  until it answers.

## Develop

    npm run build
    npm run lint
