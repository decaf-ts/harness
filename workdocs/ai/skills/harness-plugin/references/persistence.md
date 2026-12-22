# Persistence: where a plugin or service keeps its state

The configured adapter (files by default, RAM in tests, a database when the deployment says so)
decides where data goes. Code only knows models and `ModelService`.

## What is state and what is not

| Data | Where |
|:--|:--|
| Settings, switches, maps, imports, trust, history, per-session data | a `@table` model, through `ModelService` |
| Content the user creates in the app (a command, a note) | the same: a field of the record |
| The user's own files, a project's own files | the file itself, read when needed; never rewritten to keep our state |
| Downloaded packages, caches, tool output | a folder of the harness home; can be deleted and built again |
| Look of this browser (open panels, sizes), unsaved draft | browser storage |

A copy or a symlink of a user's file stays a file. What we know about it (scope, project, origin,
hash, enabled) is a record.

## Recipe

Worked example in the repository: `plugins/files/src/backend/models/SessionQuotes.ts`,
`plugins/files/src/backend/services/FileQuotesService.ts`, `plugins/files/src/backend/bundle.ts`,
`tests/unit/plugins/files/quotes.test.ts`.

1. Table name in `src/shared/constants/tables.ts`, prefixed with `harness_`.
2. One model. In `src/shared/models/` when the screen shows or edits it, never a second one for the
   UI; in `src/backend/models/` only for a record the screen does not see as such (choice explained in
   [feature-end-to-end](./feature-end-to-end.md)):

```ts
@table(FILES_SESSION_QUOTES_TABLE)
@model()
@expose("never")            // no generated CRUD route may reach this record
export class SessionQuotes extends Model {
  constructor(data?: ModelArg<SessionQuotes>) {
    super(data);
  }

  @pk()                     // alone: no @column() beside it
  id!: string;

  @prop()                   // @column() only when validation or storage rules are stacked
  quotes!: string;

  @prop()
  updatedAt!: number;
}
```

3. Register it in the bundle: `ctx.effect(ctx.registerModel(SessionQuotes))`. It must happen before
   the server module is built.
4. A service, never the controller, reads and writes it:

```ts
private repo(): ModelService<SessionQuotes> {
  this.persistence ??= ModelService.forModel<SessionQuotes, ModelService<SessionQuotes>>(SessionQuotes);
  return this.persistence;
}
```

   `read` throws `NotFoundError` for a missing row; every call passes the trailing `...args`.
5. Validate and bound what comes from outside before it reaches the record: keys, lengths, count.

## Choices

- **Id with meaning.** The same name in two scopes is two records (`global:<name>`,
  `project:<workspaceId>:<name>`), never one that overrides the other by accident. The server checks
  that the id belongs to the caller's session or workspace.
- **`@expose("never")`** when the record decides what may run (trust, permissions) or has bounds that
  only the service checks. Without it a generated CRUD route writes around the service.
- **Settings** are one row with a fixed id and `@uimodel`/`@uielement`/`@panel` metadata, so the form is
  drawn by the renderer with no component: `plugins/files/src/shared/models/FilesSettings.ts`.

- **Where the data goes.** The adapter and root of the harness (`PERSISTENCE__ROOT`, `HARNESS__HOME`), with a fixed alias. Never a
  path relative to the checkout, never a name made at each start: what was saved would not be found after a restart. Tests set
  both variables to a temporary folder.

## Smells

| Signal | Fix |
|:--|:--|
| `writeFile(..., JSON.stringify(...))` in a service or store | a model |
| A `.state.json`, `.imports.json`, `trust.json` | a model, plus one migration that reads the old file once |
| `localStorage` for something the user expects on another machine | a model behind the transport |
| Test only with a temporary folder | test with the RAM adapter, and the files round trip |
