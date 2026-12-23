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
