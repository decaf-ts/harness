# onboarding

`ngx-decaf-harness-workspaces-onboarding`: content of the first-workspace step of the onboarding
window (slot `onboarding.step`, panel `workspaces.onboarding`, order 30, skippable). The window
draws the title, the description, the buttons and the status line; this component draws only the
fields.

- Folder field with its "Choose" button on one line at every width; "Choose" opens the shared
  `ngx-decaf-harness-workspaces-folder-browser` below the line and closes it when pressed again;
  "Use this folder" fills the field and closes it, moving focus to the folder input. Escape closes
  the browser alone and returns focus to "Choose"; typing an existing folder moves the list.
- Name follows the last part of the folder until the person types one of their own.
- Approval mode offers the four modes of the chat (`harness.workspace.approval.mode.*`); the text
  of the chosen one shows below (`harness.workspace.approval.description.*`).
- Work folder field below the name and approval mode: the relative folder of the AI inside the workspace
  (default `workdocs/ai`), prefilled from `WorkspaceSettings.workFolder`; "Create and start" stores it
  through `PUT /workspace-settings` before the approval mode and before creating the workspace. A refused
  value (`400`) shows "Use a relative path inside the workspace." under the field and takes the focus,
  creating no workspace.
- The shared `ngx-decaf-harness-home-row` of the core plugin below the work folder: the global folder of
  the harness, closed by default, moved by the server at the next start.
- Errors show under the folder field (or the work folder field) and take the focus to that input.
- All rules and state live in `DcfHarnessWorkspacesOnboardingService`
  (`services/onboarding.service.ts`); the panel hooks (`complete`, `status`, `leave`) delegate to it.

Contract spec: `onboarding.component.spec.ts` (`npm run test:frontend`).
