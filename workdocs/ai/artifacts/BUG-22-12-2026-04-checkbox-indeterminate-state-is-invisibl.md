---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# Checkbox indeterminate state is invisible

## Context

Found on 2026-12-21 by reading `src/frontend/src/global.scss` during BUG-21-12-2026-20. Not run in the app.

## Symptom and evidence

- `global.scss` paints every library checkbox without `switcher` as a switch and hides its `svg`
  (rule "The box checkmark is not needed once the control is a switch"). The library draws the
  indeterminate minus with that `svg`, and no `:indeterminate` style replaces it.
- The knowledge base "select all" control binds `[indeterminate]="someSelected()"`
  (`src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.html`),
  so a partial selection should look the same as no selection.

To confirm: open the selector, select some entries but not all, and look at "select all".

## Suggested fix

Add an `:indeterminate` style to the switch rule (for example the knob centred on the track). The
alternative is to stop painting selection checkboxes as switches, which is an owner design decision.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that
completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
