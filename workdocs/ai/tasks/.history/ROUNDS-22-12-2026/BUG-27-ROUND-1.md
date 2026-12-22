# BUG-22-12-2026-27 fix round 1

Addressed both refusing findings from `REVIEW-26-27-04.md` (section BUG-27) plus the note, with
failing tests committed first in `7fc81b7`.

1. Built-in provider save 404: no existing API persists built-in provider settings (the providers
   plugin's `PUT /providers/:id/settings` only accepts user-managed rows; `PUT /settings` has no
   consumer applying provider settings and would hold secrets; `GET /ai/providers` is read-only).
   Recorded the missing API in the bug file. The settings page now renders non-custom provider
   settings read-only with the translated `harness.ai.providers.settingsReadOnly` note and no Save
   action; ids from `GET /providers` stay editable and save with one-at-a-time pending state
   (disabled Save button with loader, editable fields, host `aria-busy`, release on success,
   failure and the 30 s limit) in `a572e6e`. Import config and Add provider are hidden while
   `providerManagement` is false.
2. Report updated in
   `workdocs/ai/tasks/BUG-22-12-2026-27-provider-settings-save-sends-no-request/REPORT.md`
   (`Fix round 1` section) with the review findings, decisions and proof; docs committed in
   `a9d00560`.

Tests: before `7fc81b7` 3 files failed, 9 failed | 49 passed; after `a572e6e` 4 files passed, 68
tests passed (including `harness.ai` i18n parity). Frontend app and spec typechecks exit 0;
ESLint on changed `src/ui` files clean (frontend app files are ignored by config).

STATUS: DONE
