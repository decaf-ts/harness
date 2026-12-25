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
- Number fields: a blank or spaces-only text (`""`, `"   "`) is cleared to no value when the form
  mounts, when a field loses focus (`focusout`, also when the browser sends no `change`), when the field
  commits and before it submits, so the library's required validator refuses
  it: the error shows under the field and nothing is saved (no fallback to a default). The settings
  models mark their numbers `@required()`, including numbers that have a default. `0` is kept only
  when typed or loaded as 0. Clearing a field to type another number sends nothing in between: the
  page saves when the field is left or on Enter.
- Each field definition loses `label` and `helperText`, which go to its `harness-settings-item`
  through `section`. Any
  tag works as a field, for example `ngx-decaf-harness-branding-asset-row`.
- Not drawn: the `secondary` and `delete` buttons and the `helperText` of the form. No settings model
  uses them.

Proof: `form.component.spec.ts`; `src/frontend/src/app/components/main/main.component.spec.ts`.
