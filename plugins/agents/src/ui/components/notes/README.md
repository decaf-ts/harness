# notes

`DcfHarnessAgentsNotesComponent` (`ngx-decaf-harness-agents-notes`): the window "Notes and handoff".
Notes go to the system text under `Memory:`, after the persona; handoff goes after the notes and
says what the agent must give back.

## Behaviour

- Save stores `memory` and `handoff` in one PATCH. Cancel closes without saving, without a question.
- Escape, the mask and the close button ask when something changed; "stay" reopens the window.

Test ids: `agents-notes-modal`, `agents-notes-memory`, `agents-notes-handoff`, `agents-notes-save`,
`agents-notes-cancel`. Spec: `notes.component.spec.ts`.
