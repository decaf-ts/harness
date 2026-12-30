# rule-editor

`DcfHarnessAgentsRuleEditorComponent` (`ngx-decaf-harness-agents-rule-editor`): the window that
creates or edits one rule.

- Inputs: `open` (whether the window is shown), `rule` (the rule being edited; absent creates a
  new rule, which comes on and not Global).
- Outputs: `closed` when it closes: saved, cancelled or discarded.
- Save validates name and text against `AGENT_RULES_LIMITS`, stores through
  `DcfHarnessAgentsRulesService` and closes. A refused save keeps what was typed and shows the
  reason. An existing rule also holds the switches On and Global.
- Cancel closes without a question; Escape, the mask and the close button ask through
  `DcfHarnessConfirmService.discard` when something changed.

Test ids: `agents-rule-editor-modal`, `agents-rule-name`, `agents-rule-text`, `agents-rule-on`,
`agents-rule-global`, `agents-rule-save`, `agents-rule-cancel`, `agents-rule-editor-error`.
Spec: `rule-editor.component.spec.ts`.
