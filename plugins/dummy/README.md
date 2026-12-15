# @decaf-ts/harness-dummy

Creator-mode acceptance demo plugin: GET /dummy/ping plus a Click me panel

This is a v2 decaf plugin package. The package layout is generated from
the approved plugin standard:

- `src/shared/` - decorated decaf models and pure types imported by both the
  backend and the UI. Decorator metadata is the registration.
- `src/backend/` - backend-only services, controllers, tools, and models.
- `src/ui/` - client-only components and outlets.
- `theme/` - CSS-only theming. No generated theme class and no
  convenience wrapper.
- `assets/` - images, fonts, and locale files.
- `skills/` - skills shipped as code with the plugin.
- `tests/` - unit and parity tests.

## Manifest

`package.json` declares `decaf.plugin` with `apiVersion: 2`
and id `dummy`. The host validates the manifest before activation and
fails closed on unknown capabilities, duplicate ids, or bad dependencies.

## Run in the harness

    # from harness/
    npm run build
    npm run build:plugins
    PLUGINS__ENABLED__0=@decaf-ts/harness-dummy node bin/harness.cjs web

    # or boot every built plugin from compiled source in place
    npm run mmpm

The plugin is allowlist-gated: discovery alone never activates it.

## Develop

    npm install
    npm run build
    npm run test:unit
    npm run lint

## Authoring

Decorate decaf model classes with `@panel`, `@page`, or `@locale` from
`@decaf-ts/ui-decorators/plugin`. Export the bundle from `src/shared/plugin.ts`
with `defineBundle` from `@decaf-ts/integrations/plugins/sdk`; it is a thin
convenience over the decorator metadata, not a competing definition path.

The bundle also registers the `dummy.echo` slash command: a `command`
contribution for the catalogue metadata (the `panels` capability) plus a
`ctx.registerCommand` handler for the executable half (the `commands`
capability, both declared in `package.json#decaf.plugin.capabilities`). See
[../../workdocs/plugin-commands.md](../../workdocs/plugin-commands.md) for the
authoring pattern.

The theme is data plus CSS. `src/backend/index.ts` registers the stylesheet
contribution, and `theme/dummy.css` overrides only the allowlisted host
token families (`--dsw-alias-*`, `--dsh-*`) while the theme is active under
`:root[data-decaf-plugin-theme="dummy"]`. Plugin-owned DOM is styled
under `[data-plugin-id="dummy"]`, and plugin-private tokens use the
`--ds-plugin-dummy-*` prefix.

## Publish

    npm pack
    npm publish

Install through the host plugin installer, then enable the plugin and refresh
the contribution catalog.
