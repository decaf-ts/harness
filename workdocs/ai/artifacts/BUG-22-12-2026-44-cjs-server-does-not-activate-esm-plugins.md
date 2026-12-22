---
author: claude/claude-sonnet-5-6
session: right-panel-implementer
date: 2026-12-22
---

# BUG (unconfirmed outside a scratch copy): the CJS server does not activate some plugins

## Symptom

Server started with `bin/server.cjs` in a scratch copy of the repository (linked `node_modules`):
`Failed to activate plugin` for `@decaf-ts/harness-browser`, `-git` and `-open-with`
(`PluginLoadError`, "Cannot find module" on the module-cache copy of `dist/index.js`). The same copy
started through `lib/esm/server/index.js` activated all of them.

## To confirm

Run `bin/server.cjs` on a normal checkout after a build with those plugins enabled. The linked
`node_modules` of the copy may be the whole cause.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/`.
