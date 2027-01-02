# Prompt Studio variables tab (`ngx-decaf-harness-prompt-studio-variables`)

Variables tab of the editor: the prompt variables, editable one value at a time, and the project
variables, read only, with a link to the project panel.

## Consumer API

- Inputs: `promptVariables`, `projectVariables`, `disabled`, plus the component contract inputs.
- Outputs: `promptVariableChange` `{ name, scope: "prompt", value }`, `openProjectEvent`.

## Behaviour contracts

- Each prompt variable row has a field and Save (`prompt-studio-prompt-variable-save-<name>`);
  the field label is the translated `harness.promptStudio.variables.value` followed by the
  variable name (`Value company_name`) and wraps on long names, with no separate `{{name}}`
  span. The `fieldWrap` theme slot wraps the input in a `min-w-0 flex-1` flex item so the row
  can shrink, and the `field` slot applies `min-w-0 flex-wrap break-words` directly to the
  `<label>` (the input component puts `className` on the label itself) with
  `[&_span]:min-w-0 [&_span]:break-words` on its text span, so the label wraps within the row
  and the Save button stays on screen at narrow widths. Project values are text (no input) and
  the link emits `openProjectEvent`.
- After a save the server returns the prompt variables synced with the saved texts: a new
  `{{name}}` appears with `""` and an unused one is dropped (see `variables-tab.spec.ts`).

## Contract spec

`variables.component.spec.ts` proves C32 and `variables-tab.spec.ts` proves C28. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variables/*.spec.ts'`.
