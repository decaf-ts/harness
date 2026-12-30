# @decaf-ts/harness-commands

Custom slash commands for the decaf harness: a command is a markdown file, typed in the chat as `/name args`.

## What it contributes

- **Commands of the chat**: the files of `<harness home>/commands` and of `<workspace>/.harness/commands`. Each conversation
  lists the global ones and those of its workspace; both commands of one name can be used, and a typed name runs the
  one of the project first.
- **Settings > Commands** (`/settings/commands`): create, edit, delete, switch, preview, and import from Claude Code, Codex and OpenCode.
- **Routes** under `/custom-commands`: list, `projects`, `file`, `source` (preview), create, update, delete, `toggle`, `import/scan`, `import/run` and
  `expand`. They answer `{ ok, value }` or `{ ok, error: { code, params } }`.
- **Record** `CustomCommandRecord` (`harness_custom_commands`): the switch and the origin of a file, with no generated route.

## Activation

On by default (`DEFAULT_ENABLED_PLUGINS`); `PLUGINS__DISABLED__N=@decaf-ts/harness-commands` or its switch turns it off. Off, no
custom command is in the slash menu and the routes answer 404. The files and the records stay.

Build it with the others, from the repository root, and restart the server:

```bash
npm run build
npm run build:plugins
```
