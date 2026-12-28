# onboarding-settings

`ngx-decaf-harness-workspaces-onboarding-settings`: content of the general-settings step of the
onboarding window (slot `onboarding.step`, panel `workspaces.onboarding-settings`, order 25). The
step is not skippable. The window draws the title, the description, the buttons and the status line;
this component draws only the fields.

- Work folder field: the relative folder of the AI inside every workspace (default `workdocs/ai`),
  prefilled from `WorkspaceSettings.workFolder`; Next stores it through `PUT /workspace-settings`. A
  refused value (`400`) shows "Use a relative path inside the workspace." under the field and takes
  the focus.
- The shared `ngx-decaf-harness-home-row` of the core plugin: the global folder of the harness,
  closed by default, moved by the server at the next start.
- Approval mode select below: offers the four modes of the chat (`harness.workspace.approval.mode.*`);
  the text of the chosen one shows below (`harness.workspace.approval.description.*`). Next saves it
  in `sessionPermission` after the work folder; a refusal keeps the field and says why under it.
- All rules and state live in `DcfHarnessWorkspacesOnboardingSettingsService`
  (`services/onboarding-settings.service.ts`); the panel hooks (`complete`, `closed`) delegate to it.

Contract spec: `onboarding-settings.component.spec.ts` (`npm run test:frontend`).
