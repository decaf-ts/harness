# AGENTS.md - commands

`@decaf-ts/harness-commands`: the custom slash commands (v2 plugin, id `commands`, on by default, can be turned off).
The dispatcher, the built-in commands, the slash menu and the command palette are core, not this plugin.

## Boundaries

- `src/shared/` holds the wire types, the name rule, the frontmatter and the prompt expansion.
- `src/backend/` holds `CustomCommandService`, the `/custom-commands` routes, the file access, the importer and the
  record. It imports nothing of `@decaf-ts/harness`: a built plugin cannot resolve it. `contracts.ts` repeats the two sides of
  `src/backend/server/services/commandSource.ts`: the host answers on `harness-commands` and the plugin provides
  `command-source`.
- `src/ui/` holds the settings layout: `layout/` (the model of the screen, with the title, buttons and filter), `handlers/`,
  `services/` (the state, in the root injector), `components/` (list: the rows; form and import: the windows) and `transport/`. `shell.ts` (`@decaf-ts/harness-commands/ui/shell`) is what the
  application loads at start, with no component; the chat takes from it the client that expands a typed line.
- The texts of `src/ui/i18n` are also read by the slash menu (`settings.commands.scope`) and by the chat
  (`settings.commands.errors`).

## Rules

- The content of a command is always its file. `CustomCommandRecord` holds only the switch and the origin; its table
  `harness_custom_commands`, its class name and its fields never change.
- Only a file the harness created is edited. Any listed file of the command folders is deleted, a link as a link; a file
  not ours under a built-in name stays. A project file never leads outside its workspace.
- No generated route reaches the record (`@expose("never")`).
- Turned off, nothing is deleted: the files and the records are there when it is on again.

## Tests

`tests/unit/plugins/commands/` and `tests/unit/structure/commands-ownership.test.ts` of the repository for the server side;
the specs in `src/ui` with `npm run test:frontend -- '../../../plugins/commands/src/ui/**/*.spec.ts'`.
