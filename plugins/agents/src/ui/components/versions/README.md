# versions

`DcfHarnessAgentsVersionsComponent` (`ngx-decaf-harness-agents-versions`): the window "Versions".

## Behaviour

- Lists the published versions newest first, with number and date; the version in use (the
  published revision of the agent) is marked.
- The chosen version is compared with the draft on screen in the inline text diff of the core
  (`ngx-decaf-harness-git-artifact-diff`, two texts, not files).
- Restore copies that content onto the draft with one request: the version in use stays until
  Publish. A version with a wide approval mode asks for the approval secret first: the window
  closes so the question of the pane is seen, and the restore goes again when it is answered.
- Close leaves without a question.
- A failed read shows its reason with Retry.

Test ids: `agents-versions-modal`, `agents-version-<revision>`, `agents-version-in-use`,
`agents-versions-diff`, `agents-versions-restore`, `agents-versions-close`, `agents-versions-empty`,
`agents-versions-error`, `agents-versions-retry`.

Spec: `versions.component.spec.ts`.
