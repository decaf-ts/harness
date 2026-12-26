---
author: claude/claude-opus-5-6
session: b428aa16-6a14-42ea-acb3-7f8855c569de
date: 2026-12-22
---

# Four specs expect a clear button that the library text input does not draw

## Context

Found on 2026-12-22 while moving the registration of the git screens into the git plugin (`DECAF-895`), in the full front-end run before any edit; they fail alone too.

## Symptom

- `src/ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts`: C1 (`:182`), C40 (`:645`) and C27,
  `TypeError: Cannot read properties of null (reading 'click' | 'focus')`.
- `src/ui/agent/components/chat-message-editor/chat-message-editor.component.spec.ts:434`: 2 icons, 3 expected; the
  comment there counts the clear mark of the text area.

Reproduce: `npm run test:frontend -- '../ui/harness/path-input/**/*.spec.ts' '../ui/agent/components/chat-message-editor/*.spec.ts'`.

## Cause (likely, not confirmed)

The installed library draws the clear button only for the types of `INPUT_FIELD_CLEAR_BUTTON_TYPES`
(`node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs:16723`: date, time, ...), so a text field has none.

## Where to start

Decide with the owner whether a path field keeps a clear button. If yes, ask the library for it; if not, change the four
cases and the clear handling of the path input.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
