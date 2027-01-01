# Prompt Studio block menu (`ngx-decaf-harness-prompt-studio-block-menu`)

Menus of a block, composing the harness menu: "Add Block" (`Text` and `Data`, `Data` disabled
until spec 3) and the actions of one block (Move up, Move down, Rename, Mute/Unmute, Delete).

## Consumer API

- Inputs: `mode` (`"add" | "block"`), `disabled`, `canMoveUp`, `canMoveDown`, `muted`,
  `iconTrigger` (icon-only insert control), plus the component contract inputs.
- Output: `selectEvent` with the chosen action id (`text`, `data`, `up`, `down`, `rename`, `mute`,
  `delete`).

## Behaviour contracts

- Rows: `prompt-studio-block-menu-<action>`; triggers `prompt-studio-add-block` and
  `prompt-studio-block-actions` (or `prompt-studio-block-insert` with `iconTrigger`).
- Move up/down are disabled at the edges; the menu closes on select.

## Contract spec

`block-menu.component.spec.ts` proves C3 and C5. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block-menu/*.spec.ts'`.
