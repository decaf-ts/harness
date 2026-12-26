---
author: claude/claude-sonnet-5-6
session: right-panel-implementer
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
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

## Confirmed (2026-12-22)

Reproduced on the normal checkout after a full build, so the linked `node_modules` is not the cause. Started with
`bin/server.cjs`, the browser, git and open-with plugins fail with `Cannot find module` on the module-cache copy of
`dist/index.js`, required from `node_modules/@decaf-ts/integrations/lib/cjs/loader/ObjectLoader.cjs`. Started with
`bin/harness.cjs web`, the same build reported no failed plugin. git and open-with are on by default, so this start
loses them.
