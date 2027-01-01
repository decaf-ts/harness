# onboarding

`ngx-decaf-harness-workspaces-onboarding`: content of the first-workspace step of the onboarding
window (slot `onboarding.step`, panel `workspaces.onboarding`, order 30, skippable). The window
draws the title, the description, the buttons ("Next"/"Próximo" on this step, Skip) and the status
line; this component draws only the fields.

- The required folder field is the core `ngx-decaf-harness-folder-field`, which draws the library
  `ngx-decaf-folder-input`: its chevron opens the folder tree over the host directory routes (enter,
  up, new folder, "Use this folder" fills the field and moves focus to the input; Escape closes the
  tree alone) and the chooser button appears when the server reports the computer chooser available.
- With an empty folder Next marks the field (`onboarding.workspace.folder.empty`) and
  stays. A refused folder keeps the values and says why under the field. The helper under the field
  says a workspace can be created later on the home screen.
- Name follows the last part of the folder until the person types one of their own.
- Next creates the workspace and refreshes the page list; the window's last step (Finish/"Concluir",
  or Skip on the last step) stores `done` and opens the workspace; Skip on this middle step shows
  the next one without creating anything.
- The general settings step (work folder, global folder row, approval mode) lives in the core
  plugin: `plugins/core/src/ui/components/onboarding-settings/` (`core.onboarding-settings`, order
  25).
- All rules and state live in `DcfHarnessWorkspacesOnboardingService`
  (`services/onboarding.service.ts`); the panel hooks (`complete`, `status`, `leave`, `closed`)
  delegate to it.

Contract spec: `onboarding.component.spec.ts` (`npm run test:frontend`).
