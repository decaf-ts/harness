### How to Use

`@decaf-ts/harness-terminal` is an npm workspace inside `@decaf-ts/harness`. Build it with the
harness build pipeline, then allowlist it when booting the server:

```bash
# from harness/
npm run build:plugins

PLUGINS__ROOTS__0="$PWD/node_modules" \
PLUGINS__ENABLED__0=@decaf-ts/harness-terminal \
node server.mjs
```

See the [harness usage guide](../../workdocs/5-HowToUse.md) for configuration,
HTTP surface, and the full plugin lifecycle.
