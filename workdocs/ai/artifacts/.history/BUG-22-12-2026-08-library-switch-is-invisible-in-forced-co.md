---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The library switch is invisible in forced-colors mode

Found on 2026-12-21 during BUG-22-12-2026-04, in the running client with Playwright `forcedColors: "active"`.

`ngx-decaf-checkbox` with `[switcher]="true"` shows only its label, on and off: the native input is
hidden and the track and knob are plain `div` backgrounds, which forced colours remove. The rules
`ngx-decaf-checkbox label:has(> input[role="switch"])` in `src/frontend/src/global.scss` paint them.

Start there: add a `@media (forced-colors: active)` block with system colours, like the one
BUG-22-12-2026-04 added for the checkbox without `switcher`.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Resolution

Resolved 2026-12-22: forced-colors block for the library switch in `src/frontend/src/global.scss`; checked in the browser, on and off, with forced colors on and off.
