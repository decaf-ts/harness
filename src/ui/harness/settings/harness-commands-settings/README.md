# harness-commands-settings

Settings > Commands (`ngx-decaf-harness-commands-settings`): the custom slash
commands of the user (`<harness home>/commands`) or of one workspace
(`<workspace>/.harness/commands`). Every command has a switch; only the ones
created here are edited and deleted. Imports go into the user folder.

Input `transport`: a `CustomCommandsClient` (`/custom-commands` routes). The
chat transport uses the same client to expand `/name args`.
