# tasks

`DcfHarnessWorkspacesTasksComponent` (`ngx-decaf-harness-workspaces-tasks`): the commands and agents running for the
conversation, with their time and a button that stops each one, and how many ended. Read from `GET /sessions/:id/tasks`
each time `HARNESS_UPDATES` says `SessionTasks` changed. While the list has not been read it says it is waiting;
nothing running and nothing ended draws nothing.

- The button stays in the tab order while stopping (`aria-disabled`), so the focus is not lost.
- A task that leaves the list forgets its asked stop and its refusal, so the same id continued again can be stopped.
- One clock, only while a task runs; it stops with the group.

Spec: `tasks.component.spec.ts`.
