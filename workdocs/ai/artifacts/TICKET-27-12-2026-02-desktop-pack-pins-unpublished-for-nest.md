---
author: claude
date: 2026-12-27
---

# Desktop pack pins a `for-nest` that lacks `invokeRuntimeController`

## Problem

`node desktop/scripts/check-install.mjs` (C46) on a clean Ubuntu 24.04 VM installs the `.deb`, the
shell packs and installs the Node packages (`npm ci`, 448 packages) and then the packed server
fails to start:

```
SyntaxError: The requested module '@decaf-ts/for-nest' does not provide an export named 'invokeRuntimeController'
  at file:///home/ubuntu/door2/data/decaf-harness/app/<id>/server/lib/esm/backend/plugins/PluginHttpRegistry.js:6
```

`src/backend/plugins/PluginHttpRegistry.ts` imports `invokeRuntimeController` from
`@decaf-ts/for-nest`. The installed working copy (`node_modules/@decaf-ts/for-nest`, version badge
1.2.0) has it in `lib/esm/routing/RuntimeControllerInvoker.js`, but the published tarball
`@decaf-ts/for-nest@1.2.0` (the integrity pinned by both `package-lock.json` and
`desktop/server/package-lock.json`) has no `lib/esm/routing/` at all. This is the same unpublished
API recorded in `BUG-21-12-2026-23-merged-refactoring-needs-unpublished-for`.

## Effect

- C5, C7, C14, C17 (`check-clean-start.mjs` on a clean machine) and C46 (`check-install.mjs`) cannot
  pass: the packed server does not boot from installed packages.
- The `desktop/pack` build uses the local working copy's `lib/esm`, so the pack looks healthy on the
  build machine.

## Next step

Publish `@decaf-ts/for-nest` with `invokeRuntimeController` (and `buildModelController`,
`controllerFilter`), or carry a pinned tarball in the desktop pack, then regenerate
`desktop/server/package-lock.json` and rerun C46. Condition of release, like C8.
