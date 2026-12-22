---
author: claude/neutron[1m]
session: c966e3bf-247a-4d9b-a6d4-2b7deacc6aeb
date: 2026-12-21
---

# BUG: plugin loader reports a bundle name for an inactive plugin in npm mode

## Found while

Group 5 integration triage (`workspace/group-5-file-components-and-test-setup`, C11) on
2026-12-21 at worktree head after `npm run build:plugins` and `npm run test:integration`
(15 failed / 10 skipped / 222 passed suites, 1283.562 s Jest / 1339 s with the prebuild). The
suite was previously listed in `BUG-21-12-2026-10` as failing only with `PluginLoadError`
because plugin workspaces were unbuilt; after the build it still fails, now with a different
assertion.

## Symptom and evidence

`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288"
npx jest tests/integration/server/plugin-loading-npm-boot.test.ts --verbose` fails STEP 1:

```
● harness server integration: npm-module plugin loading mode › STEP 1 - npm mode boots without creator mode and without a boot error
Expected no creator bundle registered in npm mode to be 0 and received 1
```

Status read back for the disabled fixture creator plugin:

```json
{"name":"@decaf-ts/harness-creator","id":"creator","version":"0.0.0-fixture","directory":"/tmp/harness-npm-mode-boot-NBk7fa/node_modules/@decaf-ts/harness-creator","bundles":["creator"],"enabled":false,"trustModel":"process","loadingMode":"npm"}
```

The fixture (`tests/integration/server/plugin-loading-npm-boot.test.ts:17-45`) declares
`decaf.plugin` with `entry: "./index.mjs"` and no `bundles` array; the plugin is discovered,
reported `enabled: false`, then skipped by `activateAll()` (`src/plugins/PluginLoaderService.ts:565`)
because creator mode requires `source` loading mode. The status still reports one bundle.

## Where to look

`PluginLoaderService.toStatus` (`src/plugins/PluginLoaderService.ts:1546-1562`):

```ts
bundles: entry.bundles.length
  ? entry.bundles.map((resolved) => resolved.bundle.name)
  : [...entry.plugin.manifest.bundles],
```

An inactive entry has no resolved `entry.bundles`, so the fallback reports the manifest's
declared bundle ids even though nothing was loaded or registered.

## Suggested fix

Report `entry.bundles.map((resolved) => resolved.bundle.name)` (empty while inactive) or gate
the manifest fallback on `entry.enabled`, and decide whether other status consumers rely on
the manifest list for disabled plugins. Re-run
`tests/integration/server/plugin-loading-npm-boot.test.ts` and
`tests/integration/server/creator-plugin-boot.test.ts`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
