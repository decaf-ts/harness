# rules

`DcfHarnessAgentsRulesComponent` (`ngx-decaf-harness-agents-rules`): the cards of the Rules tab of
Settings > Agents.

- The first card lists the rules, the built-in one first: each row shows the name, the text, the
  mark **Global** when it is Global, the switch on/off, Edit, Delete (disabled on the built-in
  rule) and "Restore default text" on the built-in rule once its text differs from the default.
  Under the rows it shows the total size of the rules that are on and Global, in characters and
  approximate tokens.
- The second card, apart from the list, holds the switch "Open the question card when an answer
  ends with a question" (`AgentsSettings.questionCardOnQuestion`); it saves on change and a
  failed save reverts the switch and says why.
- The heading's New rule button opens the editor through `AgentsRulesHeadingHandler`, which this
  component registers while it is drawn. Deleting asks with the shared delete dialog.

Test ids: `agents-rules`, `agents-rule-row`, `agents-rule-text`, `agents-rule-global-mark`,
`agents-rule-toggle`, `agents-rule-edit`, `agents-rule-delete`, `agents-rule-restore`,
`agents-rules-size`, `agents-rules-question-card`, `agents-rules-switch-error`,
`agents-rules-action-error`, `agents-rules-empty`. Spec: `rules.component.spec.ts`.
