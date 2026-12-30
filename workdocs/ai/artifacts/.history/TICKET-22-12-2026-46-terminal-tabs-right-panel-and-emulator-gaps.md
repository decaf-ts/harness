---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: gaps left around the terminal tabs

- Date: 2026-12-22
- Author: implementer (terminal tabs and browser walk)
- Status: open

## Right panel (`src/ui/harness/right-panel`)

1. `showGuests` keeps one guest tab per key across all sessions. The terminal plugin works around it
   with the alias key `<id>@<panel>`.
2. `unavailable(open)` receives the keys of every session and no session context, so the plugin
   counts from the server list instead.

## Emulator of `@decaf-ts/for-angular`

The fit addon reads the outer width of `[data-terminal-emulator-screen]`, so the card's padding and
border cut the last columns. The plugin sets both to zero in `terminal.component.scss`; drop that
rule when the library fits the inner box (see `TICKET-21-12-2026-20`).

## Terminal plugin

- An exited terminal is not brought back after a reload: attaching to it starts a new shell, and no
  route reads its transcript without attaching.
