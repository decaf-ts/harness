# AGENTS.md - usage

`@decaf-ts/harness-usage`: what the AI calls cost and what is left at each provider (v2 plugin, id `usage`,
on by default).

## Boundaries

- `src/shared/` holds the types both sides use (`UsageAccount`, the bundle contracts).
- `src/backend/` holds the bundle, `UsageAccountsService`, its controller and one reader by provider
  (`readers/`). The package entry exports only the bundle: it imports the rest on a server, so that a host
  without one never loads Nest.
- `src/ui/` holds the two screens and their host (`components/`); it never imports `../backend`.
- The saved calls and `/ai/cost` belong to core and answer with this plugin off.

## Rules

- This plugin never holds a key: it asks through `accounts()` and `queryAccount()` of the service
  `harness-providers`, typed by a local interface, with no import between the packages.
- A CLI that is on is an account too (`kind: "cli"`): the service `harness-cli` of the same plugin gives it, typed by a
  local interface; it lists none while the providers plugin is off.
- A reader is chosen by the whole host, never by how it ends: a resembling host must get no request.
- A number a reader needs and cannot find makes the account `unreadable`, never a balance of zero.
- A new provider: its reader in `readers/`, its entry in `READERS`, its test with a body written by hand
  (never copied from a real account) and its row in the README.
