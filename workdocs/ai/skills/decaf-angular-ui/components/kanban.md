---
components:
  - selector: ngx-decaf-kanban-board
    intent: Controlled multi-column board that groups host tasks by status and emits move, reorder and selection requests.
    triggers: [quadro kanban, kanban board, quadro de tarefas, task board, fluxo kanban]
    notFor:
      - when: tasks run along dates on a timeline
        use: ngx-decaf-gantt
      - when: tasks are scoped to one scrum sprint or backlog
        use: ngx-decaf-scrum-sprint-board
      - when: a plain list or table fits better
        use: ngx-decaf-list
      - when: a single column is composed into a custom layout
        use: ngx-decaf-kanban-column
  - selector: ngx-decaf-kanban-card
    intent: Single draggable task card with selection, edit and move controls for a custom board layout.
    triggers: [cartão kanban, kanban card, cartão de tarefa, task card]
    notFor:
      - when: the full multi-column board is needed
        use: ngx-decaf-kanban-board
      - when: a column with a drop list and card list is needed
        use: ngx-decaf-kanban-column
  - selector: ngx-decaf-kanban-column
    intent: Single configured board column with heading, task count, CDK drop list and empty state.
    triggers: [coluna kanban, kanban column, coluna do quadro, coluna do kanban]
    notFor:
      - when: the full multi-column board is needed
        use: ngx-decaf-kanban-board
      - when: tasks belong to one scrum sprint or backlog
        use: ngx-decaf-scrum-sprint-board
      - when: only one task card is needed
        use: ngx-decaf-kanban-card
---

# kanban

## Example

```html
<ngx-decaf-kanban-board
  [items]="tasks()"
  [config]="config"
  [selectedId]="selectedId()"
  (taskMovedEvent)="applyMove($event)"
  (taskSelectedEvent)="onTaskSelected($event)"
/>
```

```html
<ngx-decaf-kanban-card
  [task]="task"
  [config]="config"
  [column]="column"
  [index]="0"
  [count]="1"
  (cardSelectedEvent)="select($event)"
/>
```

```html
<ngx-decaf-kanban-column
  [column]="column"
  [config]="config"
  [items]="tasks()"
  instanceId="board"
  (cardSelectedEvent)="select($event)"
/>
```

## Common mistakes

- `onTaskSelected(event: KanbanSelectionEvent<MyTask>)` stores `event.task.id` in the `selectedId` signal; read the task in the class, where its type is known.
- The host owns tasks, selection and filters: the board, card and column never mutate `items`; apply accepted move or reorder events in host state.
- Move and reorder indices refer to the full unfiltered list even when `filter` hides cards.
- Tasks with an unknown status are omitted; a move past a column `wipLimit` is rejected with `wip-limit` and emits no accepted move.
- Public `readonly` keeps selection and suppresses editing and moving; `disabled` suppresses every interaction and removes cards from the tab order.
- No single-pointer move menu is rendered: pointer movement uses drag and drop and the per-card move buttons.
- The card requires `task`, `config`, `column`, `index` and `count`; it does not change the task or its position. The column requires `column`, `config`, `items` and `instanceId`; the board normally supplies both.
- `columnMoves` selects `previous`/`next` buttons on multi-column boards and `up`/`down` on single-column boards.
- `handlers` and `events` are engine-written registries for model `render` hooks, not task inputs.
- To type `let-task` inside `<ng-template ngx-decaf-kanban-card>` under strict templates, bind the task list to the template marker: `[ngx-decaf-kanban-card]="tasks"`. The bare attribute still works; `null` is not accepted.

## Accessibility

**Built in:** Labelled board region; each column is a group named by its heading with a list of listitems; cards are named groups carrying task, column, position and selected state with `aria-describedby` pointing to the keyboard help; per-direction move buttons named with task and position; keyboard Enter selects, a second Enter or `E`/`F2` requests edit, Escape clears, arrows move focus, Space starts a move and arrows/Enter/Escape preview, commit or cancel; status and alert roles plus one polite live region; disabled cards leave the tab order, read-only cards stay selectable; the drag glyph is decorative and hidden.

**You must provide:** `config` accessors returning stable ids and meaningful task titles; the column `title`; a unique `instanceId`; `helpId` when a card or column is composed without the board; `columnMoves` matching the layout; host-side persistence of emitted changes.

## API

<!-- api:start -->
### `ngx-decaf-kanban-board`

Class `DcfKanbanBoardComponent` · entry `@decaf-ts/for-angular/kanban`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `config` | `KanbanConfig<T>` | — | yes |
| `disabled` | `boolean` | `false` | no |
| `emptyMessage` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `error` | `string \| null` | `null` | no |
| `errorMessage` | `string` | `''` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `filter` | `KanbanFilter<T> \| null` | `null` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `instanceId` | `string` | `''` | no |
| `items` | `readonly T[]` | `[]` | no |
| `keyboardHelp` | `string` | `''` | no |
| `label` | `string` | `''` | no |
| `loading` | `boolean` | `false` | no |
| `loadingMessage` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `readonly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `retryLabel` | `string` | `''` | no |
| `selectedId` | `string \| null` | `null` | no |
| `showDragHandles` | `boolean` | `true` | no |
| `uid` | `string` | `'dcf-kanban-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `errorChange` | `string \| null` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `filterChange` | `KanbanFilter<T> \| null` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `itemsChange` | `readonly T[]` |
| `loadingChange` | `boolean` |
| `localeChange` | `string` |
| `readonlyChange` | `boolean` |
| `refreshingChange` | `boolean` |
| `retryRequestedEvent` | `void` |
| `selectionClearedEvent` | `void` |
| `taskEditRequestedEvent` | `KanbanSelectionEvent<T>` |
| `taskMoveRejectedEvent` | `TaskMoveRejectedEvent<T>` |
| `taskMovedEvent` | `TaskMoveEvent<T>` |
| `taskReorderedEvent` | `TaskReorderEvent<T>` |
| `taskSelectedEvent` | `KanbanSelectionEvent<T>` |

### `ngx-decaf-kanban-card`

Class `DcfKanbanCardComponent` · entry `@decaf-ts/for-angular/kanban`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `column` | `KanbanColumnConfig` | — | yes |
| `columnMoves` | `boolean` | `true` | no |
| `config` | `KanbanConfig<T>` | — | yes |
| `count` | `number` | — | yes |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `grabbed` | `boolean` | `false` | no |
| `helpId` | `string \| null` | `null` | no |
| `index` | `number` | — | yes |
| `locale` | `string` | `''` | no |
| `readOnly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `selected` | `boolean` | `false` | no |
| `showHandle` | `boolean` | `true` | no |
| `task` | `T` | — | yes |
| `template` | `import('@angular/core').TemplateRef<KanbanCardTemplateContext<T>> \| null` | `null` | no |
| `uid` | `string` | `'dcf-kanban-card-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `cardActionEvent` | `{ task: T; column: string; index: number; action: KanbanMoveAction; }` |
| `cardEditRequestedEvent` | `KanbanSelectionEvent<T>` |
| `cardKeydownEvent` | `KanbanCardKeyboardEvent<T>` |
| `cardSelectedEvent` | `KanbanSelectionEvent<T>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

### `ngx-decaf-kanban-column`

Class `DcfKanbanColumnComponent` · entry `@decaf-ts/for-angular/kanban`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `cardTemplate` | `import('@angular/core').TemplateRef<KanbanCardTemplateContext<T>> \| null` | `null` | no |
| `className` | `string` | `''` | no |
| `column` | `KanbanColumnConfig` | — | yes |
| `columnMoves` | `boolean` | `true` | no |
| `config` | `KanbanConfig<T>` | — | yes |
| `disabled` | `boolean` | `false` | no |
| `emptyMessage` | `string` | `''` | no |
| `emptyTemplate` | `import('@angular/core').TemplateRef<KanbanEmptyTemplateContext> \| null` | `null` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `grabbedId` | `string \| null` | `null` | no |
| `headerTemplate` | `import('@angular/core').TemplateRef<KanbanColumnHeaderTemplateContext> \| null` | `null` | no |
| `helpId` | `string \| null` | `null` | no |
| `instanceId` | `string` | — | yes |
| `items` | `readonly T[]` | — | yes |
| `locale` | `string` | `''` | no |
| `readOnly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `selectedId` | `string \| null` | `null` | no |
| `showDragHandles` | `boolean` | `true` | no |
| `uid` | `string` | `'dcf-kanban-column-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `cardActionEvent` | `{ task: T; column: string; index: number; action: 'up' \| 'down' \| 'previous' \| 'next'; }` |
| `cardDroppedEvent` | `KanbanColumnDropEvent<T>` |
| `cardEditRequestedEvent` | `KanbanSelectionEvent<T>` |
| `cardKeydownEvent` | `KanbanCardKeyboardEvent<T>` |
| `cardSelectedEvent` | `KanbanSelectionEvent<T>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [board README](../../../src/kanban/components/kanban-board/README.md), the [card README](../../../src/kanban/components/kanban-card/README.md) and the [column README](../../../src/kanban/components/kanban-column/README.md).
