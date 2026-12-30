# list

`DcfHarnessAgentsListComponent` (`ngx-decaf-harness-agents-list`): the agents as tabs, the left
quarter of the Agents tab. It reads the agents when drawn and hands the New agent button of the
heading the state (`DcfHarnessAgentsService`).

## Behaviour

- Groups by department in alphabetical order, with those that have none last, and by name inside;
  the search looks at name, role, description and department.
- Each row shows initials, name, role and state; the state is text (`Draft`, `Changes to publish`,
  `Version n`, and `Paused` while the agent is paused), never colour alone.
- The list is a set of tabs moved by the arrows, Home and End, with one stop of Tab; the first
  agent of the list opens when none is selected.
- Loading, failure with Retry, no agents (offering New agent) and no result for the search each
  have their own text. The avatar field is never drawn.

Test ids: `agents-list`, `agents-search`, `agents-row-<id>`, `agents-row-state`, `agents-loading`,
`agents-load-error`, `agents-retry`, `agents-empty`, `agents-empty-new`, `agents-no-match`.

Spec: `list.component.spec.ts`. Stories: `harness-agent-library.stories.ts` (the moved name is
kept for the story contract).
