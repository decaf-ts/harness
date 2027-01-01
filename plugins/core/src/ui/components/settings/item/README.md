# item

`<ngx-decaf-harness-settings-item label="..." helperText="...">control</...>`
(`DcfHarnessSettingsItemComponent`): one field of a settings card.

- Left: label and helper. Right: the control, **without** label and helper of its own.
- Declared in a settings model, it draws the decaf input itself:
  `@uielement("ngx-decaf-harness-settings-item", { label, helperText, type, options, ... })`. The
  engine gives it the props and the form control; `checkbox` (any boolean) is drawn by
  `ngx-decaf-checkbox`, `kind: "folder"` and `kind: "file"` by the shared folder field
  (`ngx-decaf-harness-folder-field`: tree and chooser, or chooser only for a file; `startPath` and
  `rootPath` are inputs of this row, `rootPath` may be a function), `folders` by a list of folder
  fields with an Add folder button and a remove button on each row that names its folder (comma
  separate text in the form control), every other `type` by `ngx-decaf-crud-field`. Reference:
  `BrowserSettings`, `SkillSettings`.
- A prop reaches the input only when the item declares it as an input: add the missing one there.
- `options` (a list, or a function that gives one) go through `parseSelectOptions` of
  `@decaf-ts/harness-plugin-sdk/utils`: no option without a text, none repeated, a blank value is `default`.
- The text of each option is translated with the language of the page and follows a change of language
  (`translatable: false` keeps the texts as given). The library would translate the list once when it
  loads, so the row translates it and passes `translatable: false` to the control.
- In a template, it draws the control projected in it.
- A `kind: "folder"`, `"file"` or `"folders"` row saves when a folder or file is committed or chosen (the
  folder field emits `changeEvent` and the row dispatches `change` on its control so the settings
  form commits); typing alone saves nothing. Add and remove of a `folders` row save at once.
- `restoreValue` (a string in the `@uielement` props) puts a **Restore default** button under the
  control, inside the control column: it is off while the control already holds that text (after
  `trim()`) or while the plugin of the page is off, and clicking it sets the control and dispatches
  `change` on the native field so the settings form saves once. No default, no button.
- Inputs: `label`, `helperText` (text or translation key), `literal` (show both as given: a user's own names),
  `required` (mark only), `usableWhileOff`, `restoreValue`, `startPath`, `rootPath`, `theme`, `className`. `[itemText]` projects more lines under the helper.
- A row of a list (Hooks, Skills, Commands): `[theme]="harnessSettingsRowTheme"`, inside a list with
  `harnessSettingsRowsClass`. An icon-only button of the row is `fill="outline" color="default" size="small"` with
  `[className]="harnessSettingsRowButtonClass"` (a square).
- A field with a button beside it (add one more to a list): `[theme]="harnessSettingsFieldActionTheme"`, the field first.
- While the plugin of the page is off, the control of a declared field is disabled in place, by its form control and the `disabled`
  input of the library: what was typed stays. A projected control is of the caller (`handler.on()`).
- While it is off the row also looks disabled: the label takes the muted colour (slot `offLabel`), and a disabled control keeps
  the fade of the library. No opacity of ours: every text of the row stays at 4.5:1 or more, and a control that still answers a
  click is not faded. `usableWhileOff` keeps a row as it is: today only the switch of the plugin (`../switch`).
- `enabledBy` names a switch of the same model (`enabledBy: "autoArchive"` in the `@uielement`): while it is off the field is disabled
  in place, looks as above and keeps its value. Declare it in the model; no handler or component writes it.
- Accessible name: after each render the row sets `aria-labelledby` and adds its helper to
  `aria-describedby` on the first control inside it, and points the label `for` at that control.
  A control with several focusable parts (the theme menus) names its own parts.
- **Do not regress:** the library writes `aria-describedby` again when the error state changes, so
  the row adds its helper after every render instead of once.
- **Do not regress:** the `formControl` input marks the item as a field for the engine; the input is
  drawn in the render session of the form, so its events and its control need no forwarding.
- A hidden library field (`[data-testid=field][hidden]`) hides the whole row.

Spec: `item.component.spec.ts` (`npm run test:frontend -- "<glob>"`).

## When to use it

One row of a settings page: label and helper on the left, the control on the right. Inside a
settings model, `@uielement("ngx-decaf-harness-settings-item", { ... })` draws the decaf input
itself; in a template the caller projects the control.

## Words

item de configuração, linha de configuração, campo de configuração, settings item, settings row, setting field

## Not for

- A scrolling list of settings rows: `ngx-decaf-harness-settings-rows`.
- The card of a settings group: `ngx-decaf-harness-settings-card`.
- A form outside a settings page: the library `ngx-decaf-input`, `ngx-decaf-select` or `ngx-decaf-checkbox` directly.

## Example

```html
<ngx-decaf-harness-settings-item label="settings.browser.home" helperText="settings.browser.home.help">
  <ngx-decaf-input [value]="home()" (valueChange)="setHome($event)" />
</ngx-decaf-harness-settings-item>
```

## Common mistakes

- A prop reaches the rendered control only when the item declares it as an input; add the input
  there instead of passing an unknown prop.
- `options` go through `parseSelectOptions`: every option needs a text, none repeats, and a
  blank value is `default`.
- The projected control carries no label or helper of its own; the row names it.
- Do not fade the row while its plugin is off: `offLabel` keeps every text at 4.5:1 or more.

## Accessibility

**Built in:** the label points its `for` at the first control of the row, and `aria-labelledby`
and `aria-describedby` (helper and error) are written on that control after every render; a
required field is marked. **You must provide:** translated `label` and `helperText` (or `literal`
for the user's own names) and an accessible name for a control with several focusable parts.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `autocomplete` | `string` | — | no |
| `childOf` | `string` | — | no |
| `className` | `string` | `""` | no |
| `disabled` | `boolean` | — | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `enabledBy` | `string` | — | no |
| `formControl` | `FormControl \| undefined` | — | no |
| `helperText` | `string \| undefined` | — | no |
| `kind` | `"folder" \| "file" \| "folders" \| undefined` | — | no |
| `label` | `string` | `""` | no |
| `literal` | `boolean` | `false` | no |
| `locale` | `string` | `""` | no |
| `max` | `unknown` | — | no |
| `maxlength` | `number` | — | no |
| `min` | `unknown` | — | no |
| `minlength` | `number` | — | no |
| `multiple` | `boolean` | — | no |
| `name` | `string` | — | no |
| `operation` | `string` | — | no |
| `options` | `unknown` | — | no |
| `path` | `string` | — | no |
| `pattern` | `string` | — | no |
| `placeholder` | `string` | — | no |
| `readonly` | `boolean` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean` | `false` | no |
| `restoreValue` | `string \| undefined` | — | no |
| `rootPath` | `string \| (() => string)` | — | no |
| `rows` | `number` | — | no |
| `session` | `ReturnType<DcfRendererComponent["session"]>` | — | no |
| `startEmpty` | `boolean` | — | no |
| `startPath` | `string` | — | no |
| `step` | `number` | — | no |
| `switcher` | `boolean` | — | no |
| `theme` | `Partial<IHarnessSettingsItemTheme>` | — | no |
| `translatable` | `boolean` | — | no |
| `type` | `unknown` | — | no |
| `uid` | `string` | `'dcf-harness-settings-item-${generateRandomValue()}'` | no |
| `usableWhileOff` | `boolean` | `false` | no |
| `value` | `unknown` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
