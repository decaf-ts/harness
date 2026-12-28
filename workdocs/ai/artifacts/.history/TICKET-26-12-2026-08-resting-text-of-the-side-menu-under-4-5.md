---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
---

# Ticket: the resting text of the side menu is under 4.5:1 in eight light themes

Found by the review of `b900ee18`. The owner's rule (`workdocs/ai/project/instructions.md`, "Faded text"): at least 4.5:1, in light and dark.

| Theme, light | Contrast |
| --- | --- |
| ayu | 3.78 |
| rose-pine | 3.80 |
| catppuccin | 3.82 |
| everforest | 3.83 |
| kanagawa | 3.85 |
| tokyo-night | 3.86 |
| material | 4.26 (was 4.65) |
| night-owl | 4.49 |

The library mixes 72% of the menu text colour into the background for a row at rest. The three main palettes pass (7.32 at least).

## Wanted

A menu text colour in these presets (`paletteTokens`, `src/ui/harness/theme/theme-palette.service.ts`) that gives 4.5:1 after the mix, with a test that computes it for every preset, light and dark. No rule written over the library.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
