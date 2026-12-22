# harness-settings-section

`DcfHarnessSettingsSectionComponent` (`ngx-decaf-harness-settings-section`): the rows of one settings
model, one `harness-settings-item` per field.

- `harness-settings-form` draws its fields with it, without a title.
- A model that groups others uses it as the tag of each nested model, which gives a titled section in
  the same form: `@uichild(FilesSettings.name, "ngx-decaf-harness-settings-section", { label, gate })`.
  See `src/frontend/src/app/models/GeneralSettings.ts`.
- `gate`: name of a switch of that model. While it is off, only its row shows.

Proof: `src/frontend/src/app/components/main/main.component.spec.ts`.
