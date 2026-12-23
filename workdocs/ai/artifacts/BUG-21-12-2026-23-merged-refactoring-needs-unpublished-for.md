---
author: claude/sonnet-5.5
session: 14bbc4d1-6f56-42f4-b8a5-2cc6f6cae830
date: 2026-12-21
---

# Merged `refactoring` needs unpublished `for-nest` APIs

## Problem

1. `npx tsc -p tsconfig.json --noEmit` fails after merging `refactoring`:
   - `src/plugins/PluginHttpRegistry.ts`: `invokeRuntimeController` is not exported by `@decaf-ts/for-nest`.
   - `src/server/bootstrap.ts`: `buildModelController` is not exported.
   - `src/server/module.ts`: `controllerFilter` is not part of `DecafModuleOptions`.
   `@decaf-ts/for-nest` 1.2.0 (locked, and the newest on npm) has none of them, and no local checkout was found with them.
2. `npm ci` fails with ERESOLVE: `for-angular` 1.7.2 peers `@ionic/angular ^8`, the project uses 9. HEAD failed the same way before the merge.

## Next step

Publish or link the `for-nest` version that has these APIs. Widen the `for-angular` peer range to Ionic 9.

## Checked again (2026-12-22)

Item 1 no longer fails: the installed `for-nest` 1.2.0 declares `invokeRuntimeController` and `buildModelController`, and
`npx tsc -p tsconfig.json --noEmit` passes. Item 2 (`npm ci`, ERESOLVE) is what is left.

## Checked again (2026-12-23, worktree `5aeeac65` after `npm ci`)

Item 1 fails there: the three diagnostics are back, `npm run build` exits with them, and every server test that boots
from `lib` fails with `does not provide an export named 'invokeRuntimeController'` (seen with `files-extras.test.ts`).

Later the same day, with the worktree packages matching the main checkout: item 1 passes (`npm run build` exit 0).
