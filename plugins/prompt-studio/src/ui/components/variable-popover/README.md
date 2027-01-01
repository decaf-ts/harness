# Prompt Studio variable popover (`ngx-decaf-harness-prompt-studio-variable-popover`)

Popover of a highlighted variable (scope and value, editable in place) and the list of variable
names offered while typing `{{` in a block editor.

## Consumer API

- Inputs: `variable` (`{ name, scope, value } | null`), `editing` (value turns into a field),
  `suggestionOpen`, `suggestions` (`{ name, scope }[]`), `activeIndex` (offer pointed at by the
  arrow keys), `saving`, plus the component contract inputs.
- Outputs: `valueChange` `{ name, scope, value }`, `pickEvent` (chosen name), `closeEvent`.

## Behaviour contracts

- `variable-extension.ts` builds the CodeMirror 6 extensions on demand (loaded lazily): decorations
  from the shared `extractTemplateVarSpans` scanner, hover/cursor/click handlers, the `{{`
  completion and the keymap of the block: ArrowUp/ArrowDown move the highlighted offer, Enter picks
  it, Escape closes the list, Mod-Enter saves and Shift-Mod-Enter saves and adds a block (all
  without inserting text).
- Prompt and project marks use distinct solid Tailwind palette pairs from `theme.ts` with a
  `dark:` pair (prompt purple, project blue): text contrasts at 4.5:1 or more and the background
  stands out from the editor surface (3:1 or more) in light and dark (proved in the spec).
- The prompt scope wins over the project scope for a name in both.
- Pressing a highlighted variable opens the value field; Save emits `valueChange` in the scope
  shown. For a project-scoped variable the edit offers "Override in prompt": the scope badge
  switches to Prompt and Save emits `{ scope: "prompt" }`, so a name the project defines gets a
  prompt value that wins (a non-empty prompt value is kept by the server). Pressing another
  highlighted variable while a value is edited switches the edit to it, and the panel follows the
  resolved scope and value once the owner stores the change.

## Contract spec

`variable-popover.component.spec.ts` proves C27, C30 and C31. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'`.
