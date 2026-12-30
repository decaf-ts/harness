---
author: claude/neutron[1m]
session: 17125d8d-4268-4d5a-9c01-953d79b57e96
date: 2026-12-22
---

# `edit` and `write` of the core file service escape the workspace through a parent-directory swap

## Done (2026-12-22)

`read`, `readBytes`, `meta` and `list` open once, prove the opened handle is inside the root and use only
that handle. Test: `tests/unit/core/tools/filesystem-service.test.ts`.

## What is left

`FileSystemService.edit` and `write` (`src/core/tools/FileSystemService.ts`) still check a path and then
use it again by name, so a parent directory replaced by a link to outside the root between the two is
followed. `edit` also reads the file that way; only its binary probe goes through a verified handle.

## Suggested start

Writing needs the same proof on the parent folder, plus the temporary file and the rename of `atomicWrite`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Resolution (2026-12-22)

`write` and `edit` walk from the root, prove each folder through an opened handle and, on Linux, create the
temporary file and rename it through `/proc/self/fd` of the proven parent. New folders are created inside the
proven folder. The replaced file keeps its mode (it was lost before). Test:
`tests/unit/core/tools/filesystem-service.test.ts`.

Limit: without `/proc` (not Linux) Node has no way to write relative to a handle, so a parent swapped between
the proof and the write is still followed there.
