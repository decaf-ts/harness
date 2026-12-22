# harness-settings-form

`DcfHarnessSettingsFormComponent` (`ngx-decaf-harness-settings-form`): the form of the settings pages
drawn from a decorated model.

- Extends `DcfCrudFormComponent`: values, validation, buttons, reset and submit are inherited. Only
  the layout is new.
- `MainComponent` gives it to `ngx-decaf-renderer` as `[tag]`, so the models keep
  `@uimodel("ngx-decaf-crud-form")` and change nothing.
- Each field definition loses `label` and `helperText`, which go to its `harness-settings-item`. Any
  tag works as a field, for example `ngx-decaf-harness-branding-asset-row`.
- Not drawn: the `secondary` and `delete` buttons and the `helperText` of the form. No settings model
  uses them.

Proof: `src/frontend/src/app/components/main/main.component.spec.ts`.
