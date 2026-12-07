### How to Use

`@decaf-ts/harness-creator` is a creator-mode plugin for the decaf harness. It is an npm
workspace under `plugins/*` and is discovered through the allowlist-gated
plugin loader.

```bash
# from harness/
npm run build:plugins

PLUGINS__ROOTS__0="$PWD/node_modules" \
PLUGINS__ENABLED__0=@decaf-ts/harness-creator \
node server.mjs
```

The package ships skills and theme assets only; it has no runtime side effects
until the harness allowlists it. See the [harness usage guide](../../workdocs/5-HowToUse.md)
and [plugin development](../../workdocs/plugin-development.md).
