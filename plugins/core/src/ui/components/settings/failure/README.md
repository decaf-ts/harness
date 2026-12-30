# failure

`DcfHarnessSettingsFailureComponent` (`ngx-decaf-harness-settings-failure`): what could not be saved, over the whole settings page, with
Retry. It is `ngx-decaf-alert` of the library; nothing is drawn while nothing failed.

- `DcfHarnessSettingsPageComponent` draws it once, as its first element, above the title and the tabs. **Never place it in a layout, a
  card or a plugin**: it comes with the page, for forms and layouts.
- `HarnessSettingsHandler.notify` feeds it through `DcfHarnessSettingsStateService.fail`. A plugin that overrides `notify` sends the result
  elsewhere, and then it stays empty.
- Several failures: the newest one shows, Retry repeats all of them, and each leaves with its own success. They leave too when the page
  changes and when the plugin is turned off.
- A refusal that names a field is under the field, never here. A card that could not be read has its own message, as it has nothing
  else to draw.
- **Do not regress:** it stays on screen while the page scrolls because its element is `sticky` and a direct child of the page (`failure`
  in `../page/theme.ts`). Inside a position of a layout it would not: each position is a row of its own height.
- It is announced once (`role="alert"` of the library) and never takes the focus.

Inputs: `theme`. Spec: `failure.component.spec.ts`.
