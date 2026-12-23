# @decaf-ts/harness-dummy

Reference plugin: a complete v2 plugin, to read and to copy. It is not part of the product: `decaf.plugin.reference`
in `package.json` keeps it out of the server and of the application.

- `src/shared/` - what the server and the browser share: the models (settings, notes) and the default answer of the ping.
- `src/backend/` - the bundle, the controllers, the services and the `dummy.echo` command.
- `src/ui/` - the Angular side: `plugin.ts` (what the plugin has), `panels.ts` (where it goes), `models/` (the models of the
  database, for the screens), `layout/` (the settings page), `slots.ts`, `components/`, `transport/` and the texts in `i18n/`.
- `theme/` - CSS-only theming. No generated theme class and no convenience wrapper.
- `assets/`, `skills/` - empty; files shipped with a plugin go there.
- `tests/` - unit tests of the server side.

## Copy it

Follow the skill `harness-plugin`, section 1. In the copy, first remove `"reference": true` from `package.json`: with it no server
finds the plugin and `npm run plugin-list` leaves it out.

Then choose the form of the settings page.

## The settings page, in two forms

| | A, one card from the model | B, a layout |
|:--|:--|:--|
| Looks like | the Browser page | the General page: tabs, and one card for each group |
| Use it when | there are only fields: start here | there is also a list, buttons, groups with titles, or a card of another plugin |
| In `DummyPlugin` | `settings = DummySettings` | `layout`, and `settings` for the fields that are saved |
| Files | `src/shared/models/DummySettings.ts` | also `src/ui/layout/DummyLayoutModel.ts` and the components it places |

With both, as here, the layout is drawn. The JSDoc of `DummyPlugin` says what to delete for each form.

Form B has, once each:

- **a group of fields** (`components/group/`): text, number, select and switch, all declared in the model;
- **a card of another plugin** (`components/guest/`, `slots.ts`): the page declares the slot `settings.dummy.card`, and the other
  plugin fills it with a `@panel`. Here `DummyPingCard` of `panels.ts` does both parts;
- **a list of records** (`components/notes/`, `components/delete-dialog/`): add, delete after a question, empty state.

`DummySettings` is the stored row and the form at once. `GET` and `PUT /dummy/settings` read and save it through
`DummySettingsService`, which refuses a bad value with `400`; `DummyPlugin.saveSettings` turns the text of the form into a number.
The notes are `DummyNote`, one row for each: `GET` and `POST /dummy/notes`, `DELETE /dummy/notes/:id`. Rules: skill
`harness-settings`.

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

`src/ui/plugin.ts` exports `DummyPlugin`, which extends `HarnessPlugin` of `@decaf-ts/harness-core/ui/shell` and lists its panels,
its settings page and its en and pt texts. `src/ui/panels.ts` declares, with `@panel`, a tab of the right panel of the Workspace page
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
