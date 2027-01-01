---
author: claude/neutron-1m
session: 708028458538
date: 2027-01-01
---

# Prompt Studio save edge cases

## What was being done

Fixing Prompt Studio so the editor, model bar, Save and Generate are disabled while the prompt in
the address is not the one loaded (worktree `prompt-studio`, branch `DECAF-895-prompt-studio`,
2027-01-01). Four save-related edges outside that fix were found in the same screen and are
deferred here.

## What is missing

All four are in `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts` (draft
and save queue) and the editor it drives:

- **(a) Stale 409 on a parameter clears the typed token limit.** A `409` answers
  `reloadPrompt(id, true)`, and `mergeServerView` keeps only the keys in `state.dirtyParams`. An
  edited parameter whose PATCH carried it is sent before the server refuses it: the key is not
  confirmed by the refused answer, yet the stale notice reads as if the text is kept. Observed
  effect: the token limit typed in the field is cleared by the reload while the notice says the
  typed text is kept.
- **(b) Rename while a parameter save is in flight shows a raw stale-revision message.** A rename
  from the prompt menu reloads the prompt (`refreshProject` -> `reloadPrompt`); if a parameter PATCH
  is still in flight with the old revision, the server answers `409` and the raw
  `[PromptStudioConflictError] ... stale revision` text reaches the action error instead of the
  translated stale notice.
- **(c) Duplicate with unsaved text copies the last saved text.** `duplicatePrompt` runs on the
  server against the stored row; typed text not yet saved (or a pending PATCH still queued) is not
  flushed first, so the copy gets the last saved text rather than what is on screen.
- **(d) F5 or closing the tab with unsaved text loses it with no warning.** There is no
  `beforeunload` guard (or autosave) for dirty drafts; a reload or tab close drops typed text
  silently.

## Suggested fix or starting point

- (a): on a refused parameter PATCH (`409`), keep the dirty parameter keys typed since the request
  was sent (same rule as the text drafts) so `mergeServerView` does not drop them; check
  `flushQueue` -> `reloadPrompt(id, true)`.
- (b): route the `409` from a stale in-flight PATCH to the same `stale` notice and reload path the
  Save button uses, instead of `actionError` with the server message.
- (c): `flushPending()` before `duplicatePrompt` in the side menu / workspace handler (same as
  `newPrompt` and `openPrompt`).
- (d): register a `beforeunload` guard while any draft is dirty, or autosave pending text.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
