# onboarding

`ngx-decaf-harness-workspaces-onboarding`: content of the first-workspace step of the onboarding
window (slot `onboarding.step`, panel `workspaces.onboarding`, order 30, skippable). The window
draws the title, the description, the buttons (Create and start, Skip) and the status line; this
component draws only the fields.

- Folder field with its "Choose" button on one line at every width; "Choose" opens the shared
  `ngx-decaf-harness-workspaces-folder-browser` below the line and closes it when pressed again;
  "Use this folder" fills the field and closes it, moving focus to the folder input. Escape closes
  the browser alone and returns focus to "Choose"; typing an existing folder moves the list.
- The folder is required: with an empty one "Create and start" marks the field
  (`onboarding.workspace.folder.empty`) and stays. A refused folder keeps the values and says why
  under the field. The helper under the field says a workspace can be created later on the home
  screen.
- Name follows the last part of the folder until the person types one of their own.
- "Create and start" creates the workspace and refreshes the page list; Skip is the window's, creates
  nothing, stores `done` and opens Home.
- The work folder, the global folder row and the approval mode live in the previous step,
  `components/onboarding-settings/`.
- All rules and state live in `DcfHarnessWorkspacesOnboardingService`
  (`services/onboarding.service.ts`); the panel hooks (`complete`, `status`, `leave`, `closed`)
  delegate to it.

Contract spec: `onboarding.component.spec.ts` (`npm run test:frontend`).
