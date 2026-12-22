---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Git screens, small gaps seen on the live walk

Seen on the browser walk of the git plugin and left as they are.

- The destructive confirmation (the library's `presentModalConfirm`) does not close with Escape, and after it closes the focus goes to the page body.
- The worktree manager offers Remove on a linked checkout the harness did not create; the server refuses it.
- The kept-branch warning of a removal is the server's English text in every language.
- The model select of the Git settings looks empty when the default model is chosen.
- With a diff tab open in the lower pane and the preview open above it, the list of changes has no height left.
- The preview of a commit shows its short hash twice in the header.
- The commit message field is narrow at the default panel width.

Resolved 2026-12-22, all seven points: Escape cancels a confirmation and the focus returns to what asked (`src/frontend/src/app/utils/confirm-modal.ts`, the library unchanged); Remove only on worktrees under the harness folder (`GitWorktree.managed`); the kept branch is worded by the client (`keptBranch`); the default commit model has a select value of its own; the change list keeps a minimum height and the preview shrinks; one short hash in a commit preview; the commit message has its own line.
