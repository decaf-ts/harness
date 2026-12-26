---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
---

# BUG-26-12-2026-03: a plugin the server keeps off is announced as turned on

- **Date**: 2026-12-26
- **Severity**: low
- **Found while**: fixing the switch that went back to off (commits `4ead0382`, `339a9258`)

## Symptom

With `PLUGINS__DISABLED__0=@decaf-ts/harness-browser` in the environment of the server, turning the plugin on in
Settings shows the "turned on" notice, and the switch goes back to off.

## Root cause

`POST /plugins/<id>/enable` answers 200 with `enabled: false`; the server only logs
`Skipping activation of untrusted or disabled plugin`. `applyPluginEnabled` in
`src/frontend/src/app/components/main/main.component.ts` announces the position asked for, and never looks at the
`enabled` of the answer.

## Proposed fix

The server refuses with the reason (disabled by the configuration, or not trusted). The screen already shows the
reason of a refusal (`main.pluginToggleError`).

## Expected behaviour (owner, 2026-12-26)

Holds for every plugin, turning on and turning off:

1. A click locks the settings screen and shows a loading state.
2. It is released only with the result, and the switch shows the `enabled` of the answer, never the position asked for.
3. When the plugin did not change, the screen shows the reason, so the server must send it. "Turned on" is never announced then.
4. With no answer within the existing limit (`SETTINGS_REQUEST_LIMIT_MS`), the screen reads the real status before it is
   released; when the server does not answer that either, it shows an error and is released.

## Reproduce

Start a server with the variable above, open `/settings/browser`, and turn the switch on.

## Closing

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
