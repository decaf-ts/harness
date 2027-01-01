# Prompt Studio variable popover (`ngx-decaf-harness-prompt-studio-variable-popover`)

Popover of a highlighted variable (scope and value, editable in place) and the list of variable
names offered while typing `{{` in a block editor.

## Consumer API

- Inputs: `variable` (`{ name, scope, value } | null`), `editing` (value turns into a field),
  `suggestionOpen`, `suggestions` (`{ name, scope }[]`), `saving`, plus the component contract
  inputs.
- Outputs: `valueChange` `{ name, scope, value }`, `pickEvent` (chosen name), `closeEvent`.

## Behaviour contracts

- `variable-extension.ts` builds the CodeMirror 6 extensions on demand (loaded lazily): decorations
  from the shared `extractTemplateVarSpans` scanner, hover/cursor/click handlers and the `{{`
  completion. Prompt and project marks use distinct theme classes from `theme.ts`.
- The prompt scope wins over the project scope for a name in both.
- Pressing a highlighted variable opens the value field; Save emits `valueChange`.

## Contract spec

`variable-popover.component.spec.ts` proves C27, C30 and C31. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'`.
