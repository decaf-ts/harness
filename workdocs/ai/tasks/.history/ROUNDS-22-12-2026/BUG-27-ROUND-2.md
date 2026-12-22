# BUG-22-12-2026-27 fix round 2

No code changed. `REVIEW-14-27-R1.md` confirms the read-only page is the honest state: `GET
/ai/providers` sends no `settings.fields` for user-managed providers and no existing API persists
built-in provider settings, so the page has no saveable provider today.

Filed `workdocs/ai/artifacts/TICKET-22-12-2026-07-settings-fields-and-built-in-provider-save-api.md`
describing the required API (`settings.fields` for user-managed providers in `GET /ai/providers`
and a route to persist built-in provider settings), the ready/unreachable client code
(`HarnessApiClient.saveProviderSettings`, `ProvidersSettingsComponent`, `HarnessProvidersPage`
`settingsEditableIds`/`settingsSaving`/`saveSettings`, registry `editableProviderIds`) and the
tests that fabricate the user-managed-with-fields case. Linked it and stated plainly that the page
has no saveable provider today in the bug file and the task `REPORT.md`. Committed in `ba4a078a`.

STATUS: DONE
