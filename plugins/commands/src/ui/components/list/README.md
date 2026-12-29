# list

`DcfHarnessCommandsListComponent` (`ngx-decaf-harness-commands-list`): the rows of Settings > Commands, in a settings
card and the infinite list of the settings (`ngx-decaf-harness-settings-rows`). Every command has a switch; only the
ones created here have an edit button. The rows use the kit icon button (`harnessSettingsRowButtonClass`).

- The settings card draws the wait and the failure; the list draws the empty state.
- The title, the buttons, the scope, the search and the counts are in the layout model. The list names the refresh
  button of the heading and the search field.
- The state is in `DcfHarnessCommandsService` (`../../services/state.service.ts`). The list starts it, hands it to the
  handler of the buttons, and holds the two windows, `form` and `import`.

Spec: `list.component.spec.ts` (alone); `../../layout/CommandsLayoutModel.spec.ts` (inside the screen).
