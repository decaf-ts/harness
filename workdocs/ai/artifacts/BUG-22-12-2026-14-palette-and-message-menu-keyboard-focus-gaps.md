---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The command palette drops focus on close and the message menu ignores Escape on its trigger

## Context

Found on 2026-12-21 while reviewing TICKET-20-12-2026-04, in real Chrome with a probe page that mounts
each component. Neither gap comes from that change. The current client does not mount the palette and
passes no contributed action to the message menu, so no screen shows them yet.

## Symptoms

1. `ngx-decaf-harness-command-palette`: open it from a button, then press Escape or choose a command.
   `document.activeElement` is `BODY`; the button that opened it does not get focus back.
2. `ngx-decaf-chat-message-actions`: click the "more" button, then press Escape with focus still on it.
   The menu stays open. Escape works once focus is inside the menu.

## Cause

1. `close()` in `src/ui/harness/command-palette/harness-command-palette.component.ts` only clears
   `open` and emits `dismissed`; the component never records the element that had focus.
2. `(keydown.escape)` is bound on the menu element in `chat-message-actions.component.html`, and
   opening the menu does not move focus into it.

## Suggested fix

1. Record the focused element on open and restore it on close, as `harness-projects-page` does.
2. Focus the first item on open, or handle Escape on the wrapper that holds the trigger and the menu.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
