# list

`DcfHarnessCommandsListComponent` (`ngx-decaf-harness-commands-list`): the rows of Settings > Commands, in a settings
card and the infinite list of the settings (`ngx-decaf-harness-settings-rows`), with the loading, failure and empty states. Every command has
a switch; only the ones created here have an edit button.

- The title, the buttons, the scope, the search and the counts are in the layout model.
- The state is in `DcfHarnessCommandsService` (`../../services/state.service.ts`). The list starts it, hands it to the
  handler of the buttons, and holds the two windows, `form` and `import`.

Spec: `list.component.spec.ts` (alone); `../../layout/CommandsLayoutModel.spec.ts` (inside the screen).
