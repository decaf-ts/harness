### How to Use

The package is a `plugins/*` npm workspace inside `@decaf-ts/harness`. Build it
with the plugin build pipeline, then allowlist it when booting the server:

```bash
npx tsc -p plugins/office/tsconfig.json --noEmit
npm --prefix plugins/office run build

PLUGINS__ENABLED__0=@decaf-ts/harness-office \
PLUGINS__ROOTS__0="$PWD/node_modules" \
node server.mjs
```

When loading from a source checkout instead of `node_modules`, pass the package
directory through the loader's `pluginDirs` option:

```ts
bootHarnessFromLib({
  pluginDirs: [`${process.cwd()}/plugins/office`],
  enabledPlugins: ["@decaf-ts/harness-office"],
});
```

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
