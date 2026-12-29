# new-task

`DcfHarnessBoardNewTaskComponent` (`ngx-decaf-harness-board-new-task`): the window of "New task" of
the board. It asks for the title, what has to be done, how to know that it is done (one in each
line) and, when the board has them, an agent, and creates the task through `HarnessUiApi.createTask`.

## Consumer API

```html
<ngx-decaf-harness-board-new-task
  [(open)]="creating"           <!-- boolean model; true shows the window -->
  [workspaceId]="workspaceId()" <!-- string | null; sent as workspaceId when set -->
  [agents]="agentProfiles()"    <!-- readonly AgentProfileView[]; options of the agent select -->
  (createdEvent)="onCreated($event)" <!-- TaskView of the created task -->
></ngx-decaf-harness-board-new-task>
```

- The window is `ngx-decaf-harness-modal`; its footer (`dcfModalFooter`, the modal's own row, no
  class) is aligned to the end, with Cancel (`fill="outline"`) first and Create task (`color="primary"`) last.
- Fields are the kit pieces `ngx-decaf-label`, `ngx-decaf-input`, `ngx-decaf-text-area` and
  `ngx-decaf-select`, each label linked to its field by a uid-derived id.
- The criteria travel as the `acceptance` list of the request, one item for each non-empty line.
- An empty title shows `harness.board.form.titleRequired` beside the field and sends nothing.
- A failure of the server keeps what was typed and shows `harness.board.form.failed` with the
  reason in the window.
- Closing the window clears the fields; a creation in flight keeps it open.

Spec: `new-task.component.spec.ts`.
