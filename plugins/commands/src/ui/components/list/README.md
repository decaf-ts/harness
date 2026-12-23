# list

`DcfHarnessCommandsListComponent` (`ngx-decaf-harness-commands-list`): Settings > Commands, the custom slash
commands of the user (`<harness home>/commands`) or of one workspace (`<workspace>/.harness/commands`).
Every command has a switch; only the ones created here are edited and deleted. Imports go into the user folder.

- The title, the scope, the search and the actions stay over the card; the card holds only the rows, or the
  loading, failure and empty states.
- It reaches the server only through `COMMANDS_TRANSPORT` (`../../transport/token.ts`).

Specs: `list.component.spec.ts` and `../../layout/CommandsLayoutModel.spec.ts`.
