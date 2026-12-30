# home-row

`DcfHarnessHomeRowComponent` (`ngx-decaf-harness-home-row`): the row of the global folder of the harness, shared
by the onboarding step "Your first workspace" and Settings > General.

- Reads `GET /harness-home` (`HarnessHomeState` of `@decaf-ts/harness/shared`) and saves a new folder with
  `PUT /harness-home` `{ path }`. The server copies and verifies the folder at the next start; the row never
  copies anything.
- Two looks through the `bordered` input (one component): without it (default, Settings > General) the row is one
  `ngx-decaf-harness-settings-item` of the card (same padding, label, helper, divider below and control column at the
  right edge of the other controls; no border, radius or background of its own); with `bordered` (the onboarding
  step) it is a bordered box of its own.
- Closed by default: the name, the description, the current path in the monospace token font and "Change".
  With `HARNESS__HOME` set (`readOnly`) there is no "Change" and the sentence of the environment variable shows.
  "Change" appears only after the state was read: while loading the row shows "Reading the global folder…";
  after a failed read it shows the alert and "Try again".
- "Change" opens the shared folder field (`ngx-decaf-harness-folder-field`) with "Choose" and "Save"/"Cancel" (both
  layouts); an empty path is never sent (`home.errors.empty` under the field). A refused path (`400` with `reason`) shows its text under the field and keeps it open. A
  saved path closes the field, returns the focus to "Change" and shows the folder in use and the folder after
  the restart (`restartRequired`); when the next folder is an earlier folder of the record (`setsAsideEarlier`)
  one line says its older content is kept beside it as `<folder>.previous-<date>`. State errors are reason
  codes (`error`, `errorPath`) and the template writes the text; a `401` opens the shared approval question
  (PIN or configured credential) and repeats the save. With `bordered`, a click outside the row while a typed
  path is not saved keeps the field open and says so (`home.unsaved`).
- The component injects `HttpClient`, `HARNESS_UI_API_BASE`, `HarnessUiApi` and `DcfHarnessApprovalService`;
  every screen that draws it provides them (and `provideHttpClientTesting` in specs).

Testids: the field is `home-path-input` (Choose `home-path-input-choose`, helper `home-path-input-helper`, error
`home-path-input-error`).

Spec: `home-row.component.spec.ts` (`npm run test:frontend`).
