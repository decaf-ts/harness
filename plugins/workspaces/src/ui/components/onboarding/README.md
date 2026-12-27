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
- Errors show under the folder field and take the focus to the folder input.
- All rules and state live in `DcfHarnessWorkspacesOnboardingService`
  (`services/onboarding.service.ts`); the panel hooks (`complete`, `status`, `leave`) delegate to it.

Contract spec: `onboarding.component.spec.ts` (`npm run test:frontend`).
