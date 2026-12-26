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

## Reproduce

Start a server with the variable above, open `/settings/browser`, and turn the switch on.
