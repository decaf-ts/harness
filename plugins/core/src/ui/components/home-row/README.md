# home-row

`DcfHarnessHomeRowComponent` (`ngx-decaf-harness-home-row`): the row of the global folder of the harness, shared
by the onboarding step "Your first workspace" and Settings > General.

- Reads `GET /harness-home` (`HarnessHomeState` of `@decaf-ts/harness/shared`) and saves a new folder with
  `PUT /harness-home` `{ path }`. The server copies and verifies the folder at the next start; the row never
  copies anything.
- Closed by default: the name, the description, the current path in the monospace token font and "Change".
  With `HARNESS__HOME` set (`readOnly`) there is no "Change" and the sentence of the environment variable shows.
- "Change" opens the full path field with "Save" and "Cancel"; a refused path (`400` with `reason`) shows its
  text under the field and keeps it open. A saved path closes the field and shows the folder in use and the
  folder after the restart (`restartRequired`). A copy that failed shows an alert with the reason; the folder in
  use stays.
- The component injects `HttpClient` and `HARNESS_UI_API_BASE`; every screen that draws it provides them (and
  `provideHttpClientTesting` in specs).

Spec: `home-row.component.spec.ts` (`npm run test:frontend`).
