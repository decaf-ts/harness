# pane

`DcfHarnessAgentsPaneComponent` (`ngx-decaf-harness-agents-pane`): the selected agent, three parts
placed in the Agents tab through the `part` input.

- `part="header"`: initials, name, the state of publication in words (while paused, the pause with
  the hour and the reason in place of the publication), Publish (off when there is nothing to
  publish), the menu with Talk, Pause or Resume (Pause asks for an optional reason in a `size="small"`
  `ngx-decaf-harness-modal` with `ngx-decaf-harness-modal-section`, `ngx-decaf-label` and
  `ngx-decaf-input`; Resume sends it at once), Versions and Delete, the delete question, and the
  approval question when a wide approval mode asks for the PIN or the configured credential. After
  Pause or Resume the pane shows the answer at once; a refusal shows in `agents-action-error`. Talk opens the
  agent's main conversation in the workspace of the page (`HARNESS_WORKSPACE_PAGE`, the active one else
  the first): `POST /agent-conversations` and a move to `/workspace/<workspaceId>?sessionId=<id>`; a
  `401` opens the approval question and repeats the request after the secret, another failure shows in
  `agents-action-error`, and with no workspace Talk is off.
- `part="body"`: the cards Identity, Model, Instructions, What it may use and Behaviour. Each field
  saves by itself: a choice at once, a text when it is left or on Enter. The model card holds the
  provider and model pair (`ngx-decaf-harness-agents-route`), the effort of that model and the
  output limit; with no provider configured it says so and links to Settings > AI providers. The
  Instructions card ends with the instructions folder (`ngx-decaf-harness-folder-field`,
  `agents-instructions-folder`): the absolute path read at each turn, `SOUL.md` before the persona
  text and the file after it; the agent field is saved on leaving the field (empty clears, and a
  refusal of the server shows under the field). Under it, only while the agent has a folder, the
  file of the folder (`agents-instructions-file`, `placeholder="AGENTS.md"`, empty means
  `AGENTS.md`).
- What it may use: the Memory switch, then "May ask for code" (`agents-ask-code`,
  `agents.field.askCode` and `agents.field.askCodeHelp`), checked from
  `askCode`, or from whether the agent leads another place in a team
  (`parentNodeId`) when absent; off and disabled until `teams` is read; a change
  sends `{ askCode: true | false }`.
- `part="status"`: saving, the failed save with Retry, and a refused action (for example a delete of
  an agent that is in a team, which names the team and deletes nothing).

The pane also sets the tabpanel id and name of the section around it, for the tabs of the list.
Test ids: `agents-pane-body`, `agents-pane-header`, `agents-name-input`, `agents-role-input`,
`agents-department-input`, `agents-description-input`, `agents-persona-input`,
`agents-approval-select`, `agents-use-memory`, `agents-ask-code`, `agents-project-instructions`,
`agents-instructions-folder`, `agents-instructions-file`,
`agents-reply-select`, `agents-effort-select`, `agents-max-tokens-input`, `agents-state`,
`agents-publish`, `agents-menu`, `agents-talk`, `agents-pause`, `agents-resume`, `agents-pause-modal`,
`agents-pause-reason`, `agents-pause-cancel`, `agents-pause-confirm`, `agents-save-error`,
`agents-save-retry`, `agents-action-error`, `agents-field-error-<field>`.

Spec: `pane.component.spec.ts`. Stories: `harness-agent-editor.stories.ts` (the moved name is kept
for the story contract).
