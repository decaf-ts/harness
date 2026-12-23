# section

`DcfHarnessSettingsSectionComponent` (`ngx-decaf-harness-settings-section`): the rows of one settings
model, one `harness-settings-item` per field. A field already declared with
`ngx-decaf-harness-settings-item` is drawn as it is, without a second row around it.

- `form` draws its fields with it, without a title.
- `fullWidth: true` in the `@uielement` props of a field: no settings row and no narrow control column.
  Its component receives `label` and draws the whole width (example: the models of a provider).
- A template may also use it for rows that are not a model: project `harness-settings-item` elements and
  give `label` for the title. The title takes focus by script (`tabindex="-1"`), and its id is
  `<uid>-title`.
- A model that groups others uses it as the tag of each nested model, which gives a titled section in
  the same form: `@uichild(FilesSettings.name, "ngx-decaf-harness-settings-section", { label, gate })`.
- `gate`: name of a switch of that model. While it is off, only its row shows.

Proof: `src/frontend/src/app/components/main/main.component.spec.ts`.
