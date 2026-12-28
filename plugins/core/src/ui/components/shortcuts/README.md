# shortcuts

`DcfHarnessShortcutsComponent` (`ngx-decaf-harness-shortcuts`): the Keyboard shortcuts section of the settings
(key `shortcuts`, group `basics`, order 10). It lists what the plugins declare in `HarnessPlugin.shortcuts`,
through `HARNESS_SHORTCUTS` (`@decaf-ts/harness-core/ui/common`), the one registry of what is in force.

- Search by name, or by pressing the keys while the field has the focus (modified keys and function keys find the
  action whose binding they are).
- One card for each owner group (`shortcuts.groups.*`), a row for each action with its keys drawn for the platform
  (⌘ on macOS, Ctrl elsewhere).
- Change records the next keys; Escape cancels; a conflict is refused with the name of the other action and not
  saved; a key that may not be used is refused with `shortcuts.invalid`. Restore returns one row to its default;
  Restore all (in the heading) returns every row. A fixed shortcut shows its keys and no button.
- What was changed is kept where the registry keeps it (this browser's `harness.keybindings.v1`); the line
  `shortcuts.browserOnly` says so while the store is the browser.
- A plugin that is off registers nothing, so its shortcuts leave the list and do nothing.

Test ids: `shortcuts-list`, `shortcuts-search`, `shortcuts-group-<index>`, `shortcuts-row`, `shortcuts-keys`,
`shortcuts-change`, `shortcuts-restore`, `shortcuts-fixed`, `shortcuts-recording`, `shortcuts-row-error`,
`shortcuts-browser-only`, `shortcuts-empty`.
Spec: `shortcuts.component.spec.ts`.
