# @decaf-ts/harness-dummy

Reference plugin: the smallest complete v2 plugin, to read and to copy. It is not part of the product: `decaf.plugin.reference`
in `package.json` keeps it out of the server and of the application.

- `src/shared/` - what the server and the browser share: the settings model and the default answer of the ping.
- `src/backend/` - the bundle, the controllers, the settings service and the `dummy.echo` command.
- `src/ui/` - the Angular side: `plugin.ts` (what the plugin has), `panels.ts` (where it goes), `components/ping/`,
  `transport/` and the texts in `i18n/`.
- `theme/` - CSS-only theming. No generated theme class and no convenience wrapper.
- `assets/`, `skills/` - empty; files shipped with a plugin go there.
- `tests/` - unit tests of the server side.

## Copy it

Follow the skill `harness-plugin`, section 1. In the copy, first remove `"reference": true` from `package.json`: with it no server
finds the plugin and `npm run plugin-list` leaves it out.

## Settings

`src/shared/models/DummySettings.ts` is the stored row and the form at once: `reply`, what the ping answers, and `repeat`, how many
times (1 to 10). `GET` and `PUT /dummy/settings` read and save it through `DummySettingsService`, which refuses a bad value with
`400`. `DummyPlugin.saveSettings` turns the text of the form into a number. Rules: skill `harness-settings`.

## Manifest

`package.json` declares `decaf.plugin` with `apiVersion: 2`
and id `dummy`. The host validates the manifest before activation and
fails closed on unknown capabilities, duplicate ids, or bad dependencies.

## Run it

Only a test server loads it, from its folder in `pluginDirs`: `tests/e2e/harness-dummy-server.mjs`. To see it in the application, make a
copy.

## Develop

    npm install
    npm run build
    npm run test:unit
    npm run lint

## Authoring

`src/ui/plugin.ts` exports `DummyPlugin`, which extends `HarnessPlugin` of `@decaf-ts/harness-core/ui/shell` and lists its panels
and its en and pt texts. `src/ui/panels.ts` declares, with `@panel`, a tab of the right panel of the Workspace page
(`slot: "sidebar.right.pane.tab"`). After adding a plugin class run `npm run plugin-list` at the repository root.

The server side is `dummyBundle` in `src/backend/bundle.ts`, made with `defineBundle` from `@decaf-ts/integrations/plugins/sdk`.

It also registers the `dummy.echo` slash command: a `command`
contribution for the catalogue metadata (the `panels` capability) plus a
`ctx.registerCommand` handler for the executable half (the `commands`
capability, both declared in `package.json#decaf.plugin.capabilities`). See
[../../workdocs/plugin-commands.md](../../workdocs/plugin-commands.md) for the
authoring pattern.

The theme is CSS only, served at `GET /plugins/dummy/theme/dummy.css` while the
plugin is on. `theme/dummy.css` overrides only the allowlisted host
token families (`--dsw-alias-*`, `--dsh-*`) while the theme is active under
`:root[data-decaf-plugin-theme="dummy"]`. Plugin-owned DOM is styled
under `[data-plugin-id="dummy"]`, and plugin-private tokens use the
`--ds-plugin-dummy-*` prefix.
