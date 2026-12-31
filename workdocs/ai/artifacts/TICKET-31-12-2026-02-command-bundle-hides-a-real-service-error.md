# TICKET-31-12-2026-02: the command bundle hides a real error of the attachment service

Found on 2026-12-31 by the review of `ab74f581e` (branch `teams`), outside its scope.

`src/backend/plugins/builtin/commands.bundle.ts` has a private `optionalService` that catches every
error of `Service.get`. When `AttachmentService` is registered but fails to start, the commands take
it as absent and nobody is told.

`base.bundle.ts` had the same helper; `ab74f581e` corrected it there: only a service that is not
registered gives `undefined`. Done looks like: one helper, shared by the two bundles, with that rule
and a test for the command bundle. Do it after `teams` enters `master`.
