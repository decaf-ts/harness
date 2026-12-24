# form

`DcfHarnessSettingsFormComponent` (`ngx-decaf-harness-settings-form`): the form of the settings pages
drawn from a decorated model.

- Extends `DcfCrudFormComponent`: values, validation, buttons, reset and submit are inherited. Only
  the layout is new.
- `MainComponent` gives it to `ngx-decaf-renderer` as `[tag]`, so the models keep
  `@uimodel("ngx-decaf-crud-form")` and change nothing.
- `autosave` (off by default; the registry entry of a section turns it on): no Update button.
  `commitEvent` says that a value is ready: a text or number when its field is left or on Enter, a
  switch at once. `MainComponent` listens to the lists itself and does the saving.
- `fields`: names of the fields to draw, all by default; the groups of the General section draw
  different fields of one model. `gate` goes to the section.
- Each field definition loses `label` and `helperText`, which go to its `harness-settings-item`
  through `section`. Any
  tag works as a field, for example `ngx-decaf-harness-branding-asset-row`.
- Not drawn: the `secondary` and `delete` buttons and the `helperText` of the form. No settings model
  uses them.

Proof: `form.component.spec.ts`; `src/frontend/src/app/components/main/main.component.spec.ts`.
