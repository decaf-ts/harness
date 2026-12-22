---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-21
---

# Success coloured status texts are under AA contrast in light mode

Found on 2026-12-21 while reviewing BUG-22-12-2026-17, which did not change these slots.

## Symptom

Measured in Chromium with the real components mounted in the built client, light palette (WCAG AA asks for 4.5):

| Text | Slot | Ratio |
| --- | --- | --- |
| Message tool status "Succeeded" | `chat-message/theme.ts` `toolState.succeeded` | 3.16 |
| Approval chip "Approved" | `chat-approval/theme.ts` `statusChip.approved` | 2.89 |

Dark mode passes. `chat-composer` `background: success` also puts white on the success colour (3.30 light, 1.74 dark,
from the token values); no template in this repository sets it.

## Suggested fix

Add a success text token (the counterpart of `color-text-danger`) and use it for success coloured text.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
