# Persistence: where a plugin or service keeps its state

The configured adapter (files by default, RAM in tests, a database when the deployment says so)
decides where data goes. Code only knows models and `ModelService`.

## What is state and what is not

| Data | Where |
|:--|:--|
| Settings and preferences of a plugin | fields of its **one** settings model (`@table`), through `ModelService`; a new option never brings a new model |
| Lists of records: maps, imports, trust, history, per-session data | one `@table` model per kind of record, one row per record |
| Content the user creates in the app (a note, a hook) | a field of the record |
| A command or a skill | its `.md` file is the one place of the content; the record keeps what we know about it (scope, origin, hash, switch) |
| The user's own files, a project's own files | the file itself, read when needed; never rewritten to keep our state |
| Downloaded packages, caches, tool output | a folder of the harness home; can be deleted and built again |
| Tabs, panes, active tab and open state of the right panel | the memory of the page, per workspace and session; gone after a reload |
| Unsaved draft, look of this browser (collapsed sidebar, theme) | browser storage |
| Live processes, tickets, queues, caches in use | memory of the server |

The tabs of the agent's browser are records (`BrowserTabRecord`): they come back after a restart. They are
not the tabs of the right panel.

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

## A model the screen draws

- Drawn fields are `@uielement("ngx-decaf-harness-settings-item", { label, type, ... })`: no `@uilayout` grid.
  `ngx-decaf-crud-field` (label over the field, `ngx-decaf-crud-form`) is right when the approved design of a
  screen asks for that form, as the providers screen does; the settings pages keep `settings-item`.
- `@required()` on every field that is always there, the stored-only ones included (`enabled`, `updatedAt`).
  Never `required: true` inside `@uielement`. When in doubt whether it may be blank, ask the owner.
- One constant holds the default values (`DEFAULT_BROWSER_SETTINGS`, `DEFAULT_CUSTOM_PROVIDER`). The
  constructor applies it with `super(data); Object.assign(this, DEFAULT_X);`, and whoever fills an empty form
  reads it. No default repeated in a field, handler or service. `super({ ...DEFAULT_X, ...data })` does not
  work: `Model` ignores it.
- A field that becomes required needs a test that a row stored without it still loads and saves. The adapter
  does not apply constructor defaults to what it reads: fill it where the row is read.

## Choices

- **Id with meaning.** The same name in two scopes is two records (`global:<name>`,
  `project:<workspaceId>:<name>`), never one that overrides the other by accident. The server checks
  that the id belongs to the caller's session or workspace.
- **`@expose("never")`** when the row decides what may run (trust, permissions) or has bounds that
  only the service checks. Without it a generated CRUD route writes around the service.
- **Settings** are one row with a fixed id and `@uimodel`/`@uielement`/`@panel` metadata, so the form is
  drawn by the renderer with no component: `plugins/files/src/shared/models/FilesSettings.ts`.
- **A model in `shared/` that must not be exposed**: `shared/` cannot import `@decaf-ts/for-nest`, so the
  bundle applies it once, `expose("never")(WebhookSettingsForm)`: `plugins/webhook/src/backend/bundle.ts`.
  A test asks the generated route and expects 404.
- **A list field** needs `@list(...)`; without it the row is refused when it is saved (`SkillSettings.excludedSkills`).

- **Where the data goes.** The adapter and root of the harness (`PERSISTENCE__ROOT`, `HARNESS__HOME`), with a fixed alias. Never a
  path relative to the checkout, never a name made at each start: what was saved would not be found after a restart. Tests set
  both variables to a temporary folder.

## Smells

| Signal | Fix |
|:--|:--|
| `writeFile(..., JSON.stringify(...))` in a service or store | a model |
| A `.state.json`, `.imports.json`, `trust.json` | a model; read the old place once only when a released version, or the owner, has data there |
| `localStorage` for something the user expects on another machine | a field of the settings model, behind the transport |
| A second settings model in a plugin, or a model for one or two options | fields of the settings model |
| `interface XSettings` plus a hand-made settings form and client | a settings model drawn by the renderer |
| Settings the user edits saved through `POST /plugins/:id/config` | a settings model |
| A plugin with settings or records and no `@table` | the models, before anything else |
| Test only with a temporary folder | test with the RAM adapter, and the files round trip |
