# Prompt Studio row (`ngx-decaf-harness-prompt-studio-row`)

One row of the Prompt Studio side menu: a prompt or a dataset, with its name and count. The list
renderer of the library draws it from the item configuration `{ tag: "ngx-decaf-harness-prompt-studio-row" }`.

## Consumer API

- Inputs: `item` or `model` (`IPromptStudioSideRow`: `{ id, kind: "prompt" | "dataset", name, count, countKey }`),
  `theme`, `className`, `uid`, `locale`, `refreshing`, `enableDarkMode`.
- Outputs:
  - `openEvent` `{ id, kind }` — the name was pressed.
  - `menuEvent` `{ id, kind, title, anchor }` — the icon-only actions button of a prompt row was pressed.
    `title` carries the row name on purpose: `name` is reserved by the list renderer for the bubbled output name.

## Behaviour contracts

- The count text is translated with `harness.promptStudio.completionsCount` or
  `harness.promptStudio.itemsCount` and the row `count`.
- A dataset row shows no actions button; only prompt rows emit `menuEvent`.
- The actions button carries a translated accessible name and `ngx-decaf-tooltip`.
- A long name truncates inside the row and never pushes the actions button outside the side menu:
  the row host is `block w-full min-w-0`, the name button host is a shrinking flex item
  (`openHost`: `flex min-w-0 flex-1`), the name is `min-w-0 flex-1 truncate` and the actions button
  host keeps its width (`moreHost`: `flex shrink-0`).
- The count text follows a language change.

## Contract spec

`row.component.spec.ts` proves the name and counts (C74), the open and menu events, and that datasets carry no menu.
Run: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/row/*.spec.ts'`.
