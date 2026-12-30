---
author: claude/claude-sonnet-5-6
session: not available
date: 2026-12-23
---

# The write guard of the tools lets a write leave the workspace through a link whose target does not exist

## Context

Found on 2026-12-23 while building the permission gate of the CLIs (track G of `claude-cli-provider`, `DECAF-895`). It is older
than that work: `realTarget` in `src/backend/core/tools/sandboxWrite.ts` was not changed by it.

## Symptom

In `workspace-write`, `assertSandboxWrite` allows a target that is a symbolic link pointing outside the workspace to a file that
does not exist yet. A write to it creates the file outside.

## Reproduction

With `w` as the workspace root, create the link `w/link` to `<outside>/new-file` (not existing), then call `assertSandboxWrite`
with the target `w/link` and write to it: the call resolves and `<outside>/new-file` is created.

## Cause

`realTarget` calls `realpath`, which fails for a dangling link, then resolves the parent and appends the name of the link, so the
link itself is never followed.

## Where to start

When `realpath` fails, `readlink` the entry and resolve its target, with a limit of hops. The same rule exists as `landing` in
`plugins/providers/src/cli/backend/CliGate.ts`, which resolves the link before it calls the guard; `isSandboxData` uses
`realTarget` too.

## Resolution

Fixed on 2026-12-24 in `16165466` and `7c658270` (`DECAF-895`).

- `realTarget` follows every link one segment at a time, up to 40, also to a place that does not exist; a loop is refused. The CLI
  gate dropped its own `landing`, which resolved a `..` after a link wrongly.
- When a link takes `fs_write`, `fs_edit` or `str_replace` out of the workspace in `workspace-write`, the approval shows the link and
  the real place. Allow writes exactly there, once, checked again before the write. Deny gives the model the note of the user.
- Refused without that question: the persistence root, a loop, read-only, a child of a confined parent, `apply_patch`, and a run with
  no approval handler.
- Correction to the symptom: `fs_write` never created the file outside. The guard allowed the call and the write replaced the link
  with a file inside the workspace. A writer that follows links, such as the program of a CLI, would have created it outside.

Tests: `tests/integration/core/tools/linked-write.test.ts`, `plugins/providers/tests/unit/cli/gate.test.ts`.

### After the security review, `ee41c2ed`

- `isPathInside` and its copies in core took a name such as `..d` as outside; the data of the server could be written through a link.
- The harness home is data of the server too, and the places of `forbiddenPlaces` (`workspace/paths.ts`) behind a link are refused
  without a question. The bwrap runner no longer opens a protected folder again when another one is inside or around it.
- The question gives the real place first; `shownPath` escapes control, format and separator characters. The CLI gate shows the real
  place and resolves it again after the answer.
- After the answer the whole judgement runs again, for a parent that became narrower. A folder, or no file to edit, is refused first.
- `fs_write` on a link that ends inside the workspace writes the file it leads to and keeps the link.
- The same `startsWith("..")` mistake is still in `PluginLoaderService.ts`, `server/bootstrap.ts` and `StaticShellService.ts`;
  `confineSource` in `plugins/creator/src/backend/console/sandbox.ts` takes the direct parent as inside.

### After the second review, `11194b0c`

- bwrap: each path is mounted once, a folder before what it holds. Two protected folders with the same parent stay read-only.
- `persistenceRoot` is a field of the policy. A CLI with full access is held only by it; the confined modes protect the home too.
- With the home inside the workspace, only `<workspace>/.harness/sessions/<id>` of the current session is writable, never through a
  link and never inside the persistence root. What is created later in the home is protected.
- `fs_write`, `fs_edit` and `str_replace` write the path that was checked (`FileSystemService.exactly`). Full access replaces a
  loop of links as before.
