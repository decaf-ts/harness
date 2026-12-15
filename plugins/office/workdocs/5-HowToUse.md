### How to Use

The package is a `plugins/*` npm-workspace package inside `@decaf-ts/harness`.
Build it with the plugin build pipeline, then allowlist it when booting the
harness. The default `source` loading mode auto-discovers the built package under
`plugins/office` in place, so no npm-workspace symlink and no `pluginDirs`
override are needed:

```bash
# from harness/
npm run build
npx tsc -p plugins/office/tsconfig.json --noEmit
npm --prefix plugins/office run build

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-office node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) for the full
matrix and the [plugin catalog](../../workdocs/plugin-catalog.md) for what every
first-party plugin contributes.

Once active, the model sees `office_render`, `office_convert` and
`office_recalculate`. Configure limits and the engine through the `office.*`
environment slice, for example:

```bash
OFFICE__SANDBOX__EXECUTABLE=soffice
OFFICE__SANDBOX__REQUIRE_CONFINEMENT=true
OFFICE__LIMITS__MAX__INPUT__BYTES=52428800
```

See `AGENTS.md` for the complete tool contract, the injectable sandbox runner
fixture interface, and every setting.
