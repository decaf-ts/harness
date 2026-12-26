# item

`<ngx-decaf-harness-settings-item label="..." helperText="...">control</...>`
(`DcfHarnessSettingsItemComponent`): one field of a settings card.

- Left: label and helper. Right: the control, **without** label and helper of its own.
- Declared in a settings model, it draws the decaf input itself:
  `@uielement("ngx-decaf-harness-settings-item", { label, helperText, type, options, ... })`. The
  engine gives it the props and the form control; `checkbox` (any boolean) is drawn by
  `ngx-decaf-checkbox`, every other `type` by `ngx-decaf-crud-field`. Reference: `BrowserSettings`.
- A prop reaches the input only when the item declares it as an input: add the missing one there.
- `options` (a list, or a function that gives one) go through `parseSelectOptions` of
  `@decaf-ts/harness-plugin-sdk/utils`: no option without a text, none repeated, a blank value is `default`.
- In a template, it draws the control projected in it.
- Inputs: `label`, `helperText` (text or translation key), `literal` (show both as given: a user's own names),
  `required` (mark only), `usableWhileOff`, `theme`, `className`. `[itemText]` projects more lines under the helper.
- A row of a list (Hooks, Skills, Commands): `[theme]="harnessSettingsRowTheme"`, inside a list with
  `harnessSettingsRowsClass`.
- A field with a button beside it (add one more to a list): `[theme]="harnessSettingsFieldActionTheme"`, the field first.
- While the plugin of the page is off, the control of a declared field is disabled in place, by its form control and the `disabled`
  input of the library: what was typed stays. A projected control is of the caller (`handler.on()`).
- While it is off the row also looks disabled: the label takes the muted colour (slot `offLabel`), and a disabled control keeps
  the fade of the library. No opacity of ours: every text of the row stays at 4.5:1 or more, and a control that still answers a
  click is not faded. `usableWhileOff` keeps a row as it is: today only the switch of the plugin (`../switch`).
- Accessible name: after each render the row sets `aria-labelledby` and adds its helper to
  `aria-describedby` on the first control inside it, and points the label `for` at that control.
  A control with several focusable parts (the theme menus) names its own parts.
- **Do not regress:** the library writes `aria-describedby` again when the error state changes, so
  the row adds its helper after every render instead of once.
- **Do not regress:** the `formControl` input marks the item as a field for the engine; the input is
  drawn in the render session of the form, so its events and its control need no forwarding.
- A hidden library field (`[data-testid=field][hidden]`) hides the whole row.

Spec: `item.component.spec.ts` (`npm run test:frontend -- "<glob>"`).
