---
author: claude/claude-opus-5-6
session: not available
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "fixed"
resolution_note: "150b4f2b, reviewed"
---

# Path guards outside core judge names around `..` wrongly

## Context

Found on 2026-12-24 while reviewing `ee41c2ed` (`DECAF-895`), which fixed the same mistake in core (`isPathInside`,
`isSameOrInside`). Line numbers are of that commit.

## Symptom and cause

`relative(root, target)` leaves the root only when it is `..`, starts with `../`, or is absolute. Three guards test
`startsWith("..")`, so a folder named `..name` inside the root counts as outside. One guard has the opposite mistake.

| Guard | Effect | Evidence |
|:--|:--|:--|
| `src/backend/server/bootstrap.ts:1414`, `isPathWithin`, used by `assertSafeResetTarget` | Unsafe: the check that refuses to reset the working directory or a folder above it misses a working directory named `..name`. The reset may then remove it. | Reproduced on a copy of the function: with `HARNESS__HOME=<h>` and the reset root `<h>`, a working directory `<h>/proj` is refused and `<h>/..proj` is allowed. |
| `plugins/creator/src/backend/console/sandbox.ts:414`, `confineSource` | Unsafe, opposite mistake: it tests only `../`, so `..` itself passes. The direct parent of a source root (the parent of the working directory, for example) is accepted as a source package. | The condition was evaluated for root `/a/src` and source `/a`: accepted. |
| `src/backend/plugins/PluginLoaderService.ts:556`, `isInsideRoot` | Refuses too much: an export, entry or relative import in a `..name` folder of a package counts as outside it. An import then resolves to the original file, not to the snapshot. | By reading its callers. |
| `src/backend/server/host/StaticShellService.ts:102`, `isInsideRoot` | Refuses too much: a file in a `..name` folder of the shell root is answered as forbidden. | By reading `confineToRoot`. |

All four need an unusual folder name, or in the creator the parent of a source root. No traversal was found in the last two.

## Where to start

Use one rule in the four places: inside when the relative path is not `..`, does not start with `..` plus the separator, and is
not absolute. The server and the plugin loader can import `isPathInside` from `src/backend/core/tools/FileSystemService.ts`. The
creator plugin keeps its own check and adds `rel !== ".."`.

## Check

- `assertSafeResetTarget` refuses a root that holds a working directory named `..proj`.
- `confineSource` refuses the parent of every source root and still accepts the root itself.
- A package export and a shell asset in a folder named `..a` are accepted; `..` and `../x` are refused.
