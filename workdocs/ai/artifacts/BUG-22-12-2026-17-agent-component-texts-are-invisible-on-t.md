---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# Some agent component texts have the same colour as their background

Found on 2026-12-21 during BUG-22-12-2026-11. Not fixed there: that task could change only specs in `src/ui/agent`.

## Cause

`bef845e` replaced tinted backgrounds (`bg-red-950`, `bg-danger-tint`, `bg-gray-950/50`) with full-strength
tokens and dropped the opacity.

## Symptom

Contrast computed from the token values in `src/ui/harness/styles/tokens.css`; WCAG AA asks for 4.5.

| Theme slot (`src/ui/agent/components/*/theme.ts`) | Light | Dark |
| --- | --- | --- |
| `chat-artifact-console` info line | 1.00 | 1.00 |
| `chat-artifact-console` warning line | 1.00 | 1.00 |
| `chat-artifact-console` error line | 1.00 | 1.51 |
| `chat-artifact-console` log line | 2.87 | 2.27 |
| `chat-agent-step` error box | 1.00 | 1.51 |
| `chat-agent-step` text on a failed step | 2.17 | 3.15 |
| `chat-approval` Approve button on hover | 1.14 | 13.87 |
| `chat-approval` Approve button | 3.30 | 1.74 |

The backdrops of `chat-suggestion-dialog` and `chat-attachment-input` use `--dcf-harness-fg` at full opacity, so
they hide the page: black in light mode, white in dark mode.

None of this was opened in the running app.

## Suggested fix

Use `--dcf-harness-bg-2` behind status text, as `chat-nested-agent` does, and
`--dcf-harness-alias-surface-scrim` for the backdrops. Then check the other themes `bef845e` changed.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
