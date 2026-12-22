# item

`<ngx-decaf-harness-settings-item label="..." helperText="...">control</...>`
(`DcfHarnessSettingsItemComponent`): one row of a settings card.

- Left: label and helper. Right: the projected control, **without** label and helper of its own.
- Inputs: `label`, `helperText` (text or translation key), `required` (mark only), `theme`,
  `className`.
- Accessible name: after each render the row sets `aria-labelledby` and adds its helper to
  `aria-describedby` on the first control inside it, and points the label `for` at that control.
  A control with several focusable parts (the theme menus) names its own parts.
- **Do not regress:** the library writes `aria-describedby` again when the error state changes, so
  the row adds its helper after every render instead of once.
- A hidden library field (`[data-testid=field][hidden]`) hides the whole row.

Spec: `item.component.spec.ts` (`npm run test:frontend -- "<glob>"`).
