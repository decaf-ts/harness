# @decaf-ts/harness-dummy

Reference plugin: a complete v2 plugin, to read and to copy. It is not part of the product: `decaf.plugin.reference`
in `package.json` keeps it out of the server and of the application.

- `src/shared/` - what the server and the browser share: the models and their contracts.
- `src/backend/` - the bundle, the controllers, the services and the `dummy.echo` command.
- `src/ui/` - the Angular side: `plugin.ts` (what the plugin has), `panels.ts` (where it goes), `models/` (the models of the
  database, for the screens), `components/`, `transport/` and the texts in `i18n/`.
- `theme/` - CSS-only theming. No generated theme class and no convenience wrapper.
- `assets/`, `skills/` - empty; files shipped with a plugin go there.
- `tests/` - unit tests of the server side.

## Copy it

Follow the skill `harness-plugin`, section 1. In the copy, first remove `"reference": true` from `package.json`: with it no server
finds the plugin and `npm run plugin-list` leaves it out.

Then choose the form of the settings page: the JSDoc of `DummyPlugin` (`src/ui/plugin.ts`) says when to use each one and every file
and line to change.

## The settings page

`DummySettings` is the stored row and the form at once, with one field of each kind: text, number, select and switch. `GET` and
`PUT /dummy/settings` read and save it through `DummySettingsService`, which refuses a bad value with `400`;
`DummyPlugin.saveSettings` turns the text of the form into a number. With only `settings` in the plugin class, the application draws
it in one card: form A, as the Browser page. Rules: skill `harness-settings`.

### Form B

With `layout` in the plugin class, as here, the page is `src/ui/layout/DummyLayoutModel.ts`: tabs over cards, as the General page. It
has, once each:

- **A group of fields**, drawn by `DcfHarnessSettingsGroupComponent` of the core and saved by `handlers/settings.handler.ts`.
- **Cards of other plugins** (`components/guest/`, `slots.ts`): the page declares the slot `settings.dummy.card`, and another plugin
  fills it with a `@panel`. Here `DummyPingCard` of `panels.ts` does it (`components/ping-card/`).
- **A list of records** (`components/notes/`, `handlers/notes.handler.ts`): add, delete after a question, empty state. The notes are
  `DummyNote`, one row for each: `GET` and `POST /dummy/notes`, `DELETE /dummy/notes/:id`.

## Control surface

When the `control` plugin is enabled, this plugin's normal contributions appear automatically as its inferred
dcp-1 surface (`dummy`). `decaf.plugin.control` classifies the `dummy.echo` command as read/app-safe and allows it
through the command plane; everything not declared stays closed, and mutations default to fail-closed
(guarded/admin/approval). New plugins must copy this pattern and consider their control surface (forms, actions,
navigation, allowlists, risk/tier/approval) when registering contributions.

## Manifest

`package.json` declares `decaf.plugin` with `apiVersion: 2`
and id `dummy`. The host validates the manifest before activation and
fails closed on unknown capabilities, duplicate ids, or bad dependencies.

## Run it

The host loads it only when a server allowlists it from its folder in `pluginDirs` (the integration and unit suites boot one); it is never
part of the default plugin set. To see it in the application, make a copy.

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
