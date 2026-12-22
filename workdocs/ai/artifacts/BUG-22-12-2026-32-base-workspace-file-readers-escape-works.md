---
author: claude/neutron[1m]
session: 17125d8d-4268-4d5a-9c01-953d79b57e96
date: 2026-12-22
---

# Base workspace file readers escape the workspace through a parent-directory swap

## Found while

Fix round 2 of `workspace-files-tab-parity` on 2026-12-22, checking whether another
reader opens files through the same path-based TOCTOU as the files-plugin download
route. The base workspace routes are outside the spec, so this is recorded, not fixed.

## Symptom

The core `FileSystemService` readers (`read`, `readBytes`/`raw`, `meta`, `list`,
`edit`) resolve and validate a path with `realpath`, then call `open`/`stat`/`readdir`
on that path again. A parent directory that is replaced by a symlink to a directory
outside the workspace between the resolution and the later operation is followed,
and the response can carry outside file content or metadata.

Evidence: `workdocs/ai/specs/features/workspace-files-tab-parity/evidence/round2-base-read-race.json`.
On a scratch copy of `f33b883` a parent-directory swap race against
`GET /workspaces/:id/files/read?path=pdir/target.txt` produced
`attempts: 21388`, `escaped: 50`, `leakedOnError: 0` (HTTP 200 with the outside
fixture's content).

## Cause

- `src/core/tools/FileSystemService.ts:316` `resolveExisting` returns
  `realpath(target)` after checking `isPathInside(this.root, real)`.
- `read` (`:444`) then `stat(target)` (`:447`) and `readHead` (`:459`, `:472`)
  open that string again; `readBytes` (`:380`, `:384`) opens `target`; `meta`
  (`:593`, `:596`, `:607`) stats and probes `target`; `list` (`:523`, `:526`,
  `:555`) stats and reads directories from `target`; `edit` (`:669` onward) has
  the same pattern.
- The core workspace routes (`src/server/controllers/workspace-files.controller.ts`)
  delegate to `WorkspaceFiles.read`/`raw`/`meta`, which call those methods.

## Suggested start

Use the descriptor proof now in `plugins/files/src/backend/services/FileOpenService.ts`:
open once with `O_NOFOLLOW | O_NONBLOCK`, require a regular file, verify the opened
handle itself (on Linux `/proc/self/fd/<fd>` inside the canonical root, not deleted,
`dev`/`ino` matching the handle; without `/proc`, two identical canonical
resolutions compared and refused on any difference), and read only from that
handle. Add deterministic seam tests like
`tests/integration/server/files-workspace-download.test.ts` for the base readers.
`list` and `edit` need the directory/read-write equivalent of the same proof.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
