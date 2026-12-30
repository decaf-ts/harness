# picker

`DcfHarnessAgentsPickerComponent` (`ngx-decaf-harness-agents-picker`): the window that chooses the
tools (`mode="tools"`) or the skills (`mode="skills"`) of an agent.

## Behaviour

- A long list with a search and ticks, in `ngx-decaf-harness-settings-rows`.
- Tools also choose the way of the list: every tool, every tool except the ticked, or only the
  ticked. "Only these" with none is allowed; the row of the pane then says "No tools".
- Skills: none chosen means every skill (the window says so).
- A stored name that no longer exists stays in the list, is marked "no longer available" and can
  be unticked.
- Save stores the way (tools) and the list in one PATCH. Cancel closes without saving; Escape, the
  mask and the close button ask when something changed.

Test ids: `agents-picker-modal`, `agents-picker-mode`, `agents-picker-search`, `agents-picker-list`,
`agents-picker-row-<name>`, `agents-picker-tick`, `agents-picker-empty`, `agents-picker-save`,
`agents-picker-cancel`.

Spec: `picker.component.spec.ts`.
