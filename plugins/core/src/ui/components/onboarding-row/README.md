# onboarding-row

`DcfHarnessOnboardingRowComponent` (`ngx-decaf-harness-onboarding-row`): the control of the "First-run setup" row of
Settings > General; the settings item draws its label and description.

- The field `onboarding` of `GeneralSettings` declares this tag with `@uielement`, so the row is drawn in the
  General group of the settings page (`plugins/core/src/ui/helpers/settings-tabs.ts`). The row stores nothing: its
  only control is an outline "Open" button that navigates to `/onboarding`.
- The window decides how it opens (`DcfHarnessOnboardingService.begin`): an install whose onboarding already ended
  opens it again at step 1 with "Back to Settings" and stores no progress.

Spec: `onboarding-row.component.spec.ts`.
