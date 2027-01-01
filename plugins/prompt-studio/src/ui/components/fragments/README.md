# Prompt Studio fragments (`ngx-decaf-harness-prompt-studio-fragments`)

Frozen fragments trail of a completion: one step per fragment in message order. Each step shows
its block name and its variant or item name, and `(vN)` only when the version number is above 1.

## Consumer API

- Inputs: `fragments` (`PromptStudioFragment[]`, frozen on the completion), `variables`
  (`PromptStudioVariableValue[]`, frozen variable values), plus the component contract inputs.
- Exported helper: `fragmentTextParts(text, variables, template?)` splits a frozen text into plain
  runs and marked variable values. With the fragment `template` (frozen by composition for text
  blocks) the runs come from `substituteTemplateParts`, so only the characters the variable
  actually inserted are marked; without a template, a value is marked only when it occurs once in
  the text. Empty values are never marked.

## Behaviour contracts

- Pointing at or focusing a step opens a popover (`role="tooltip"`) with the message role
  (`harness.promptStudio.fragments.system|user`) and the frozen resolved text; every known
  variable value is a `<mark>` carrying `data-variable` (name) and `data-scope` (`project` or
  `prompt`).
- The trail reads only frozen fields, so a later edit or deletion of the prompt, a block or a
  dataset item never changes it.
- Composition freezes the same default names the editor shows: an unnamed block is `Block#` plus
  the short id (first 6 characters after the generated `block-` prefix), an unnamed variant is
  `Variant N` by its place, and an unnamed dataset item is `Item N` by its place. Legacy fragments
  without a frozen name fall back to `Block <short id>` and `Unnamed variant`.

## Contract spec

`fragments.component.spec.ts` proves C13, C14 and the unnamed-name and composed-position marking
cases. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'`.
