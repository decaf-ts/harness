# The rule of every screen of the team mode

Decided by the owner on 2026-12-29. It holds for every spec of the team mode (`teams`, `projects-page`, `usage-budgets`, `board-columns`, `workflow-triggers`, `pull-request-follow`, `workspace-checks-screen`, `agents-talk`) and is part of every prompt that draws something. The aim is that no screen is drawn twice.

## 1. The base is the screens of the product plan

`workdocs/ui-ux-proposal/images/<name>.png`, with their source in `workdocs/ui-ux-proposal/mockups/<name>.html` and the text in `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`.

| Screen | Base |
| --- | --- |
| Board, card, drawer of a task | `board` |
| Agents, agent editor, test bench | `studio-agents` |
| Workflows and their editor | `studio`, `workflow` |
| Projects | `projects` |
| Usage, budgets, cost by project, task and agent | `usage`, `usage-cost` |
| Questions and decisions in a conversation | `chat-decisions` |
| Page frame, inspector | `workspace-light`, `workspace-dark` |

The base decides **what the screen has and where**: regions, their order, what each card, row and panel shows, which actions are there and where they stand. This replaces the older line that an image only says what a screen has. A screen that is in no image takes the arrangement of the closest one, and the plan names which. What the specs add (progress notes, waiting for whom, model in use, last activity) enters a named place of the base, and never a new region without a reason written in the plan.

The base does **not** decide colours, fonts, sizes, radius, shadows or spacing: those are of our kit. The left rail, the page frame and the menu are the ones the application has today.

## 2. The look is our kit, slot by slot

- **No new component, as the rule.** Colour, font, size **and components** are the ones that exist: the library (`node_modules/@decaf-ts/for-angular/lib/components/`), the core plugin (`plugins/core/src/ui`), and the ready ones of the plugins, the undrawn ones too (board and drawer, graph canvas, team graph, workflow canvas, projects, usage, chat, decision cards, menu, window). The owner expects them to cover almost everything. The order is: use it as it is; give it the content or the input it already takes; add an input to it, in the plugin that owns it; only then a new one.
- A new component needs, in the plan, a row in the table "New components": its name, what it draws, the ready ones looked at with `file:line`, and why none serves, even with one more input. It is only a part that joins ready pieces: never a second button, card, badge, list, table, menu, field, window or empty state. The table goes to the owner before the first slice that needs it. An empty table is the aim.
- Class maps in `theme.ts`, tokens and Tailwind utilities with their `dark:` pair. Tokens: `plugins/core/src/ui/styles/TOKENS.md`, `INVENTORY.md`, `TOKEN-MAP.md`. No literal colour, no size by hand, no `style`, no semantic or BEM class, no `[unstyled]` button with a class string of its own, no `className` of look on a select or an input.
- Buttons, badges, icons, menus, windows, empty, loading and failure: the exact component and props of the tables of `workdocs/ai/reports/settings-standard/MOULD.md`. A settings page follows that file whole. In a plugin the empty state is `ngx-decaf-harness-settings-empty` inside a `ngx-decaf-harness-settings-card`: `tests/unit/structure/settings-empty-state.test.ts` refuses the one of the library. `dcfModalFooter` takes no class: `tests/unit/structure/modal-footer.test.ts`.
- Action buttons at the right, the main one last. Row actions in a `...` menu when there are three or more. One scroll for the page; a list that grows is paged by the server, 10 or a page first, then "Show more" and the scroll.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px.

## 3. What each prompt of a screen must have

1. The image and mockup of its base, by name, and the order to open both before the first line.
2. The skills to load, as the first step and not as advice: `harness-ui-components` always; `harness-plugin` with `references/decorators.md`; `harness-settings` for a settings page; `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-angular-pages` for a page; `decaf-code-smells` before the commit. They are in `workdocs/ai/skills/`.
3. A **map of the screen**: one row for each visible part of the base, with region, component of the kit, its exact props, tokens or `theme.ts` slot, text key, and the `file:line` of a delivered screen that already draws such a part. A part of the base that is not drawn has its reason in the row.
4. The states: empty, loading, failure with Retry, no result, no permission, plugin off.
5. The specs that prove the map (part present, in order, with its component), and the structure tests.
6. In the report, the same map with `same` or `differs - why` in each row.

A prompt with "in the same style", "like the other pages" or a part with no component is not finished. The reviewer compares the map with the base and with the code, and refuses a delivery with a part that is not in the map.
