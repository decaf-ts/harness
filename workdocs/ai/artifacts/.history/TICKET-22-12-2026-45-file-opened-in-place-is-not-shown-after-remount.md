---
author: claude/claude-sonnet-5-6
session: right-panel-implementer
date: 2026-12-22
---

# TICKET: a file opened in place is not shown again after the panel remounts

## Current situation

With the files setting "open in place" on, the files tab keeps the current file in component state.
After a route change the panel mounts again and the tab shows the tree. Unsaved text is kept
(`plugins/files/src/ui/helpers/file-buffers.ts`) and returns when the file is opened again, but the
tab carries no unsaved mark and the file is not reopened by itself.

## Needed

`files.panel` keeps the current path with `savedState` / `saveState` and `unsaved` reads it.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/`.
