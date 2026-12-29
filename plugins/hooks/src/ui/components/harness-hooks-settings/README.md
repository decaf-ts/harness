# DcfHarnessHooksSettingsComponent (`ngx-decaf-harness-hooks-settings`)

The first tab of Settings > Hooks: the managed hooks with a switch each, new,
edit and delete, and the hooks found in Claude Code and Codex, each group in a
settings card and the infinite list of the settings. A project has also its settings file here.

The title, the buttons, the scope, the count and the search are in `../../layout/HooksLayoutModel.ts`
and reach the list through `../../handlers/section.handler.ts`. The list names
the refresh button of the heading and the search field.

The first card draws the wait and the failure with Retry. Row icon buttons use
the kit icon button (`harnessSettingsRowButtonClass`); the dialect mark is
`ngx-decaf-badge`; selects, inputs and the text area are the kit controls with
no look of their own (the text area keeps `resize-y font-mono`).

Inputs: `apiBaseUrl`, `apiToken`, plus the `IDecafComponent` inputs. The server
is reached through `HooksSettingsTransport` (token `HOOKS_SETTINGS_TRANSPORT`).

## Behavior contracts

- Switching a hook on, and importing one, asks a confirmation with the exact
  command and an acknowledge box. Switching off goes straight through.
- The switch reads the server row, so a refused action never flips it.
- Field errors show before any confirmation.
- Plugin or master switch off: a notice with "Turn hooks on".
- An untrusted project file shows its commands and "Trust this file".
- The settings are the other tab, `DcfHarnessHooksAdvancedComponent`.
