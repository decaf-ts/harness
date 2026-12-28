# onboarding-settings

`ngx-decaf-harness-onboarding-settings` (`DcfHarnessOnboardingSettingsComponent`): content of the
general-settings step of the onboarding window (slot `onboarding.step`, panel
`core.onboarding-settings`, order 25). The step is not skippable. The window draws the title, the
description, the buttons and the status line; this component draws only the fields.

- Work folder field: the shared `ngx-decaf-harness-folder-field`, typed only (`browse` off: the
  folder is relative to each workspace, which does not exist yet), prefilled from
  `WorkspaceSettings.workFolder`; Next stores it through `PUT /workspace-settings`. A refused value
  (`400`) shows "Use a relative path inside the workspace." under the field and takes the focus.
- The shared `ngx-decaf-harness-home-row` of the core plugin: the global folder of the harness,
  closed by default, moved by the server at the next start.
- Approval mode select below: offers the four modes of the chat (`harness.workspace.approval.mode.*`);
  the text of the chosen one shows below (`harness.workspace.approval.description.*`). Next saves it
  in `sessionPermission` after the work folder; a refusal keeps the field and says why under it.
- All rules and state live in `DcfHarnessOnboardingSettingsService`
  (`src/ui/onboarding/onboarding-settings.service.ts`); the panel hooks (`complete`, `closed`)
  delegate to it. The texts live in the core i18n files (`onboarding.general.*`,
  `onboarding.error.failed`, `folder.*`).

Contract spec: `onboarding-settings.component.spec.ts` (`npm run test:frontend`).
