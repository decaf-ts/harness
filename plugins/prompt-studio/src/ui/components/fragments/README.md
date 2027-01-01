# Prompt Studio fragments (`ngx-decaf-harness-prompt-studio-fragments`)

Frozen fragments trail of a completion: one step per fragment in message order. Each step shows
its block name and its variant or item name, and `(vN)` only when the version number is above 1.

## Consumer API

- Inputs: `fragments` (`PromptStudioFragment[]`, frozen on the completion), `variables`
  (`PromptStudioVariableValue[]`, frozen variable values), plus the component contract inputs.
- Exported helper: `fragmentTextParts(text, variables)` splits a frozen text into plain runs and
  marked variable values, longest value first; empty values are never marked.

## Behaviour contracts

- Pointing at or focusing a step opens a popover (`role="tooltip"`) with the message role
  (`harness.promptStudio.fragments.system|user`) and the frozen resolved text; every known
  variable value is a `<mark>` carrying `data-variable` (name) and `data-scope` (`project` or
  `prompt`).
- The trail reads only frozen fields, so a later edit or deletion of the prompt, a block or a
  dataset item never changes it.
- An unnamed block shows `Block <first 6 chars of the id>`; an unnamed variant shows
  `Unnamed variant`.

## Contract spec

`fragments.component.spec.ts` proves C13 and C14. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'`.
