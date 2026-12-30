---
author: claude/sonnet-5.5
session: 90833a7c-cf2e-48ab-bfa9-60bbf4b5a1f3
date: 2026-12-21
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-05-terminal-emulator-does-not-take-the-colo.md"
---

# TICKET: terminal emulator has hard-coded colours, no ANSI palette input and no colour refresh

## Found while

Making the Workspace right-panel terminal follow the theme preset and mode (2026-12-21).

## What is missing

In `@decaf-ts/for-angular`, `src/terminal/components/terminal-emulator/`:

- `theme.ts`: the screen slot is fixed to `bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100`.
  The app overrides it in `src/frontend/src/global.scss`.
- `terminal-theme.ts`: there is no input for the 16 ANSI colours, so they stay at xterm defaults.
- `terminal-emulator.component.ts`: `refreshPalette` runs only when the dark mode signal changes.
  A preset change does not recolour a mounted terminal until it remounts.
- `terminal-cursor.ts`: `colorChannels` parses only hex and `rgb()`. An `oklch()` screen colour
  gives a wrong cursor contrast, which is why `--dcf-harness-bg` and `--dcf-harness-fg` are hex.

More gaps found while rewriting the terminal tab (2026-12-22), all worked around in
`plugins/terminal/src/ui/helpers/emulator-access.ts` through private fields of the component:

- no link provider input, and no access to the selection (copy keys);
- the custom key handler swallows Tab (`event.key !== 'Tab'`), so programs never get it;
- `minimumContrastRatio` is fixed at 4.5, so colours a program asks for are changed;
- no ready event, so the host polls each frame for the private `terminal`;
- `write` has no completion callback (needed to drop the answers to old questions of a replay).

When they exist, delete `emulator-access.ts`.

## Suggested start

Add a `palette` input (background, foreground, ANSI colours) applied through `TerminalTheme`,
and normalise computed colours to `rgb()` before parsing them.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
