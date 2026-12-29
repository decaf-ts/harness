---
components:
  - selector: ngx-decaf-scrum-backlog
    intent: Controlled backlog view of tasks without a sprint with reorder and sprint assignment requests.
    triggers: [backlog do scrum, lista de pendências, product backlog, itens sem sprint, scrum backlog]
    notFor:
      - when: tasks belong to one selected sprint
        use: ngx-decaf-scrum-sprint-board
      - when: a generic status board is needed without sprints
        use: ngx-decaf-kanban-board
      - when: only the sprint choice control is needed
        use: ngx-decaf-sprint-selector
  - selector: ngx-decaf-scrum-sprint-board
    intent: Controlled sprint-scoped board that shows only the tasks of one sprint and adds its id to task events.
    triggers: [quadro do sprint, quadro scrum da sprint, sprint board, scrum board]
    notFor:
      - when: tasks have no sprint assigned yet
        use: ngx-decaf-scrum-backlog
      - when: a generic status board is needed without sprint scoping
        use: ngx-decaf-kanban-board
      - when: only the sprint choice control is needed
        use: ngx-decaf-sprint-selector
  - selector: ngx-decaf-sprint-selector
    intent: Controlled select that lists host-owned sprints and emits the chosen sprint id.
    triggers: [seletor de sprint, escolher sprint, sprint selector, dropdown de sprint]
    notFor:
      - when: choosing among non-sprint options
        use: ngx-decaf-select
      - when: the sprint board itself is needed
        use: ngx-decaf-scrum-sprint-board
---

# scrum

## Example

```html
<ngx-decaf-scrum-backlog
  [items]="tasks()"
  [config]="config"
  [sprints]="sprints()"
  (backlogReorderedEvent)="saveReorder($event)"
  (sprintAssignmentRequestedEvent)="assign($event)"
/>
```

```html
<ngx-decaf-scrum-sprint-board
  [items]="tasks()"
  [config]="config"
  [sprintId]="currentSprintId()"
  (taskMovedEvent)="saveMove($event)"
  (taskSelectedEvent)="select($event)"
/>
```

```html
<ngx-decaf-sprint-selector
  [sprints]="sprints()"
  [selectedSprintId]="sprintId()"
  (selectedSprintIdChange)="sprintId.set($event)"
  (sprintSelectedEvent)="onSprint($event)"
/>
```

## Common mistakes

- All three components are controlled: they emit requests and never mutate task or sprint collections.
- The sprint selector and the backlog assignment select restore the host value after each request; update `selectedSprintId` or `items` in the host to commit.
- The backlog keeps only tasks whose sprint id is null, undefined or empty, in the synthetic `SCRUM_BACKLOG_COLUMN_ID` column.
- Assignment is disabled when the sprint list is empty or the board cannot accept changes; refusals report `disabled`, `readonly`, `loading`, `error`, `unchanged` or `unknown-sprint` and emit one `sprintAssignmentRejectedEvent`.
- Sprint board task events add the current `sprintId`; `selectionClearedEvent` and `retryRequestedEvent` are forwarded unchanged.
- `config` is required on both boards and `sprintId` is required on the sprint board.
- Kanban filtering, indices, drag and keyboard behavior stay delegated to `/kanban`; do not duplicate them.
- Both boards project `<ng-template ngx-decaf-kanban-card>`; the backlog keeps its sprint assignment select below projected content.

## Accessibility

**Built in:** The composed Kanban board supplies the named region, list semantics, keyboard navigation, focus treatment and move alternatives; the sprint board exposes `data-sprint-id` on its root. The sprint selector and backlog assignment render `ngx-decaf-select` with visible translated labels; loading and empty-list feedback render as a polite status with per-instance ids; the assignment control name includes the task title and stops pointer and keyboard events before the Kanban card.

**You must provide:** `config` accessors with meaningful titles; sprint `id` and `title` values; a controlled host state that applies accepted reorder, move and assignment requests; `sprintId` and `items` scoping consistent with `scrumSprintIdOf`.

## API

<!-- api:start -->
### `ngx-decaf-scrum-backlog`

Class `DcfScrumBacklogComponent` · entry `@decaf-ts/for-angular/scrum`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `assignmentLabel` | `string` | `''` | no |
| `assignmentPlaceholder` | `string` | `''` | no |
| `className` | `string` | `''` | no |
| `columnTitle` | `string` | `''` | no |
| `config` | `ScrumConfig<T>` | — | yes |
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
| `label` | `string` | `''` | no |
| `loading` | `boolean` | `false` | no |
| `loadingMessage` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `readonly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `retryLabel` | `string` | `''` | no |
| `selectedId` | `string \| null` | `null` | no |
| `showDragHandles` | `boolean` | `true` | no |
| `sprints` | `readonly ScrumSprint[]` | `[]` | no |
| `uid` | `string` | `'dcf-scrum-backlog-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `backlogReorderRejectedEvent` | `BacklogReorderRejectedEvent<T>` |
| `backlogReorderedEvent` | `BacklogReorderEvent<T>` |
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
| `selectedIdChange` | `string \| null` |
| `selectionClearedEvent` | `void` |
| `sprintAssignmentRejectedEvent` | `SprintAssignmentRejectedEvent<T>` |
| `sprintAssignmentRequestedEvent` | `SprintAssignmentRequestedEvent<T>` |
| `taskEditRequestedEvent` | `KanbanSelectionEvent<T>` |
| `taskSelectedEvent` | `KanbanSelectionEvent<T>` |

### `ngx-decaf-scrum-sprint-board`

Class `DcfScrumSprintBoardComponent` · entry `@decaf-ts/for-angular/scrum`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `config` | `ScrumConfig<T>` | — | yes |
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
| `label` | `string` | `''` | no |
| `loading` | `boolean` | `false` | no |
| `loadingMessage` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `readonly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `retryLabel` | `string` | `''` | no |
| `selectedId` | `string \| null` | `null` | no |
| `showDragHandles` | `boolean` | `true` | no |
| `sprintId` | `string` | — | yes |
| `uid` | `string` | `'dcf-scrum-sprint-board-${generateRandomValue()}'` | no |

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
| `selectedIdChange` | `string \| null` |
| `selectionClearedEvent` | `void` |
| `sprintIdChange` | `string` |
| `taskEditRequestedEvent` | `SprintBoardSelectionEvent<T>` |
| `taskMoveRejectedEvent` | `SprintBoardMoveRejectedEvent<T>` |
| `taskMovedEvent` | `SprintBoardMoveEvent<T>` |
| `taskReorderedEvent` | `SprintBoardReorderEvent<T>` |
| `taskSelectedEvent` | `SprintBoardSelectionEvent<T>` |

### `ngx-decaf-sprint-selector`

Class `DcfSprintSelectorComponent` · entry `@decaf-ts/for-angular/scrum`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `instanceId` | `string` | `''` | no |
| `label` | `string` | `''` | no |
| `loading` | `boolean` | `false` | no |
| `locale` | `string` | `''` | no |
| `placeholder` | `string` | `''` | no |
| `refreshing` | `boolean` | `false` | no |
| `selectedSprintId` | `string \| null` | `null` | no |
| `sprints` | `readonly ScrumSprint[]` | `[]` | no |
| `uid` | `string` | `'dcf-sprint-selector-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `disabledChange` | `boolean` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `loadingChange` | `boolean` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `selectedSprintIdChange` | `string \| null` |
| `sprintSelectedEvent` | `SprintSelectionEvent` |

<!-- api:end -->

## More

See the [backlog README](../../../src/scrum/components/scrum-backlog/README.md), the [sprint board README](../../../src/scrum/components/scrum-sprint-board/README.md) and the [sprint selector README](../../../src/scrum/components/sprint-selector/README.md).
