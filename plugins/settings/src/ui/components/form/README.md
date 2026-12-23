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
- `fields`: names of the fields to draw, all by default; the two tabs of the settings page draw
  different fields of one model. `heading` and `gate` go to the section.
- Each field definition loses `label` and `helperText`, which go to its `harness-settings-item`
  through `section`. Any
  tag works as a field, for example `ngx-decaf-harness-branding-asset-row`.
- The `clear`, `secondary` and `submit` buttons are the ones of the library form, so a `secondary`
  event reaches its handler.
- Not drawn: the `delete` button and the `helperText` of the form. No settings model uses them.

Proof: `src/frontend/src/app/components/main/main.component.spec.ts`.
