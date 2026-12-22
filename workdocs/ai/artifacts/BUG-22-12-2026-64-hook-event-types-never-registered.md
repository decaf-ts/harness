---
author: claude/claude-sonnet-5-6
date: 2026-12-22
---

# The hooks plugin never registers its session event types

`registerHookEventTypes` (`plugins/hooks/src/backend/services/HookBridgeService.ts:224`) imports
`@decaf-ts/harness/shared` dynamically and swallows the failure. From the built plugin the
specifier does not resolve: a probe module in `plugins/hooks/dist/` importing it failed with
`ERR_MODULE_NOT_FOUND` (no `node_modules/@decaf-ts/harness` in this monorepo). So `hook/invoked`
and `hook/result` are never registered, silently.

The probe ran in bare Node. The loader's own resolution (`PluginLoaderService.ts`, `createRequire(originalFile)`) also resolves from the plugin's folder, so it has no host fallback; this was read, not run through the loader.

Expected: the host hands the registry to the plugin (or the specifier resolves), and a failure is
logged.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it.
