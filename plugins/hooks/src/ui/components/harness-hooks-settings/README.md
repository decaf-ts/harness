# DcfHarnessHooksSettingsComponent (`ngx-decaf-harness-hooks-settings`)

Settings > Hooks: a scope selector (user, or a project
and its settings file), a filter, the managed hooks with a switch each, new,
edit and delete, and the hooks found in Claude Code and Codex.

Inputs: `apiBaseUrl`, `apiToken`, plus the `IDecafComponent` inputs. The server
is reached through `HooksSettingsTransport` (token `HOOKS_SETTINGS_TRANSPORT`).

## Behavior contracts

- Switching a hook on, and importing one, asks a confirmation with the exact
  command and an acknowledge box. Switching off goes straight through.
- The switch reads the server row, so a refused action never flips it.
- Field errors show before any confirmation.
- Plugin or master switch off: a notice with "Turn hooks on".
- An untrusted project file shows its commands and "Trust this file".
- "Advanced" opens `DcfHarnessHooksAdvancedComponent`.
