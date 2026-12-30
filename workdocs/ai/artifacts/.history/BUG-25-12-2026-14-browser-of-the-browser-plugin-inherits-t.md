---
author: claude/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: the browser started for the agent inherits the environment of the server

- Found during: round 3 of `BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (reading of every process start)
- Severity: low (a page cannot read the environment of the browser; a compromised browser process could)
- Status: open; reproduced

## Symptom

`plugins/browser/src/backend/browser/playwright-driver.ts:320` calls `chromium.launch({ ... })` without `env`. Without it
`playwright-core` passes its own `process.env` (a fake executable given to `chromium.launch` saw a fake provider key), so the browser that opens the pages of the agent holds the
provider keys and `DATABASE_URL` in its environment. The structure test `tests/unit/structure/child-environment.test.ts`
does not see it: the process starts inside the package.

## Suggested fix

Pass `env: ctx.commandEnvironment.childEnvironment({ ... })` with what a browser with a window needs, given by name
(`DISPLAY`, `WAYLAND_DISPLAY`, `XAUTHORITY`, `XDG_RUNTIME_DIR`, `DBUS_SESSION_BUS_ADDRESS`, and the proxy names if the owner
wants them). The manifest of the plugin already declares `services`, which that field needs. Check headless and with a window.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
