---
name: harness-plugin
description: Create, wire and enable a v2 plugin in the decaf harness (backend services/tools/controllers plus client UI contributions). Use when adding a new capability to the harness as a plugin, deciding where backend and frontend files go, attaching a panel/page to a UI slot, or registering a tool, model, controller or LLM provider. Uses plugins/dummy as the reference model. Do NOT use to turn a plugin on in an application, put a plugin component on a page, or configure another Angular app that uses the plugins (harness-consumer), for the settings page and settings model of a plugin (harness-settings), or to make a component (harness-ui-components).
---

# Harness plugin: create and use

**Mandatory order**, root `AGENTS.md`, "Creating or changing a plugin": this skill before any file, then `references/decorators.md`, and the structure test when done.

**This skill answers: what is a plugin and how does it declare itself?** How to make a component: `harness-ui-components`.
How to make a settings page: `harness-settings`.
To use a plugin in an application (turn it on, put its component on a page, configure another Angular app), `harness-consumer`.

A plugin is an npm package under `plugins/<name>/` (workspace) with a
`package.json#decaf.plugin` manifest. The package owns its whole capability:
`src/shared` (isomorphic models and contracts), `src/backend` (server side and
registration) and `src/ui` (its Angular components, in `src/ui/components/<name>/`;
folder rules, naming and wiring in skill `harness-ui-components`; component folder and file names never
repeat `harness` or the plugin name: its section Folder and names). Reference model: `plugins/dummy`, the smallest complete
plugin: one tab of the right panel, one Nest route, one command and a settings page. Always copy its layout; do not invent a new one. It is
only an example: `decaf.plugin.reference: true` in its `package.json` keeps it out of the server and of the application.

## Where each side registers

Two sides, and each registers in its own plugin. The page says which places it has; a plugin asks for one of them by name.
What the plugin needs to work goes in `start()`; what puts something in the page (slots it declares, the page of the right
panel, a menu footer action, a shortcut registered from a setting) goes in `page()`, which runs after `start()` and only
when the application passes `true` to `provideHarnessPlugins`.

| Side | Says | File | Real example |
|:--|:--|:--|:--|
| The plugin that owns the page | "this page has these places (slots)" | `plugins/<owner>/src/ui/slots.ts` and `plugin.ts` | `plugins/workspaces/src/ui/` |
| The plugin that adds something | "put my panel in that place" | `plugins/<id>/src/ui/panels.ts` and `plugin.ts` | `plugins/terminal/src/ui/`; the smallest one is `plugins/dummy/src/ui/` |

**Menu footer shortcut.** An icon button on the line of Log out, not a slot: `registerMenuFooterAction({ id, labelKey,
icon, order, route, active? })` of `@decaf-ts/harness-core/ui/common`, called in `page()` and undone with
`inject(DestroyRef).onDestroy(...)` (`plugins/remote/src/ui/plugin.ts`).

### The page side: declare the places

Example: the bottom part of the Workspace page.

1. The page model mounts an empty host in a region of the shell, `src/frontend/src/app/pages/workspace/WorkspacePage.ts`.
   It says nothing about who fills it:

```ts
@uislot(DcfHarnessWorkspacesBottomComponent)
override footer!: string;
```

2. The host and its registry, `plugins/workspaces/src/ui/components/bottom/`: `bottom.registry.ts` keeps the entry
   (`registerWorkspaceBottomEntry`, which returns how to take it back), `bottom.component.ts` draws it.
3. The slot gets its name and its owner, `plugins/workspaces/src/ui/slots.ts` (shortened) and `plugin.ts`:

```ts
export const WORKSPACE_SLOTS: PanelSlots = {
  "workspace.dock.bottom": (entry) => registerWorkspaceBottomEntry({ ...entryOf(entry), labelKey: entry.panel.title ?? entry.panel.id }),
};

export class WorkspacesPlugin extends HarnessPlugin {
  readonly id = "workspaces";
  override page(): void {
    inject(DestroyRef).onDestroy(registerPanelSlots(WORKSPACE_SLOTS));
  }
}
```

### The plugin side: ask for a place

Example: the terminal in that bottom part. `plugins/terminal/src/ui/panels.ts` (shortened), then the class in `plugin.ts` lists it:

```ts
@panel({
  id: "terminal.bottom",
  pluginId: "terminal",
  slot: "workspace.dock.bottom",
  title: "harness.workspace.rightPanel.terminal.label",
  component: "TerminalComponent",
  props: { settingsKey: "terminal", hostInputs: ["sessionId", "workspaceId"] },
})
export class TerminalBottomPanel {
  static readonly components = {
    TerminalComponent: () => import("./components/terminal/terminal.component").then((m) => m.TerminalComponent),
  };
}

export class TerminalPlugin extends HarnessPlugin {
  readonly id = "terminal";
  override readonly panels = [TerminalPanel, TerminalBottomPanel];
}
```

- `components` maps the name in `component` to its own `import()`: never a static import of a component.
- `hostInputs` names the inputs the host gives to the component; each must exist in it.
- Functions (one tab per item, limit, close, menu, badge, restore) go in one static `hooks` of the class: `TerminalPanel`, same file.

Example: a tab of the right panel. `plugins/workspaces/src/ui/panels.ts` (shortened):

```ts
@panel({
  id: "workspaces.checks",
  pluginId: "workspaces",
  slot: "sidebar.right.pane.tab",
  title: "settings.menu.checks",
  description: "harness.workspaces.checks.panel",
  order: 120,
  component: "ChecksComponent",
  props: { icon: "checklist", hostInputs: ["workspaceId"] },
})
export class ChecksPanel {
  static readonly components = {
    ChecksComponent: () => import("./components/checks/checks.component").then((m) => m.DcfHarnessWorkspacesChecksComponent),
  };
}
```

The host gives the component only the inputs of `hostInputs` (`workspaceId` here, the workspace of the conversation on screen): an
input that says the place, drawn by one component in two places, keeps its default for the tab (`"panel"`), and the settings layout
gives the other (`@uislot(Component, { place: "settings" })`).

### What joins them

| File | Does |
|:--|:--|
| `plugins/<id>/src/ui/shell.ts` | exports the plugin class; it and all it reaches import no component |
| `bin/plugin-list.mjs` (`npm run plugin-list`; also run by `npm start`, the builds and `test:frontend`) | writes `src/frontend/src/app/plugins/plugins.generated.ts`, the list of the plugins that have `src/ui/plugin.ts`, references left out. Never edited by hand |
| `plugins/core/src/ui/plugin/plugin.ts` | `HarnessPlugin`: `id`, `panels`, `components` (selectors of the plugin components a page places by hand with `@uislot`: they get the plugin injector while it is on, and are not drawn while it is off), `texts`, `providers`, `start()` (what the plugin needs to work), `page()` (what puts something in the page, run after `start()` and only when the application passes `true`), `warm()` (the held reads run by the start owner after the first route; `background` ones never hold the splash), the settings section (`settingsGroup`, `sections`), `shortcuts` (its keyboard shortcuts, declared here and registered through `HARNESS_SHORTCUTS` of `@decaf-ts/harness-core/ui/common` while the plugin is on), and the constructor `super({ connection: { type, own } })`, both optional: no constructor means it shares the connection of the stored type ([updates](./references/updates.md)) |
| `plugins/core/src/ui/plugin/provide.ts` | `provideHarnessPlugins(plugins, inPage = false)` turns each plugin of the list on and off with the server: `start()` runs either way; panels, declared `shortcuts` and `page()` only with `inPage` (`true` in this application). Off, its injector is destroyed and its texts stay |
| `plugins/core/src/ui/plugin/panels.ts` | gives each panel to the owner of its slot, in any order of arrival; a panel whose slot has no owner is ignored |

The core knows no page and names one slot only, `onboarding.step`, since it owns the onboarding window; the plugin mechanism (`plugins/core/src/ui/plugin/`) still names none. The application names no plugin.

### The slots that exist today

`settings.providers.tab` belongs to the providers plugin (`plugins/providers/src/ui/slots.ts`), `orchestration.conversation` and `orchestration.view` to the board plugin (`plugins/board/src/ui/slots.ts`), `workspace.conversation` and the others to the workspaces plugin (`plugins/workspaces/src/ui/slots.ts`).

| Slot | Place | `props` | While the plugin of the panel is off |
|:--|:--|:--|:--|
| `workspace.topbar.action` | action of the top bar of the Workspace page, after the new conversation button, by `order`; one component | `hostInputs` | nothing |
| `sidebar.right.pane.tab` | card and tab of the right panel. Example: `plugins/workspaces/src/ui/panels.ts` (`workspaces.checks`) | `icon`, `hostInputs`, `showInLauncher`, `settingsKey`, `shortcut` | the card stays, dimmed |
| `sidebar.right.pane.tab.title` | after the title of that tab | `tab`: id of the tab | nothing |
| `chat-region.footer.branch` | branch seat of the new-conversation row above the composer (slot name kept from the old footer); one component | `hostInputs` | nothing |
| `chat-region.composer.microphone` | microphone seat of the composer, in place of the disabled mic button; one component | `hostInputs` | the disabled button |
| `chat-region.composer.worktree` | worktree checkbox seat at the end of the new-conversation row above the composer; one component | `hostInputs` | nothing |
| `workspace.sidebar.view` | takes the whole side menu of the Workspace when chosen by the header button (Sessions mode keeps the header, filter and Pinned; tree mode draws only the view); one component. Example: `plugins/files/src/ui/panels.ts` | `icon`, `hostInputs` (`workspaceId`, `workspacePath`, `treeOnly`, `treeTitle`, `focusRequest`) | no button, the sessions show |
| `workspace.dock.bottom` | bottom part of the page; one component | `hostInputs`, `settingsKey` | its name and the link to its settings |
| `workspace.info.group` | a group of the session info box, by `order`; a panel with no `component` is a line "On"/"Off" | `hostInputs` (`sessionId`, `workspaceId`, `provider`, `apiBaseUrl`, `apiToken`), `settingsKey` | with `settingsKey` its name, "Off" and the link to its settings; without it, nothing |
| `workspace.info.environment` | a line of the Environment group of that box, same rules | same | same |
| `settings.providers.tab` | tab of the providers settings, after "By key"; its text is `title`, its place `order`. No plugin uses it today (empty: the usage has its own settings section) | none | nothing |
| `orchestration.conversation` | read-only conversation of the drawer of the board, in a large window; one component, by `order`. Example: `plugins/agents/src/ui/panels.ts` | `hostInputs` (`sessionId`) | nothing (the Open conversation button of a run is not shown) |
| `workspace.conversation` | read-only conversation of an asked agent in the large window of the Workspace; one component; the last one registered replaces the previous. Example: `plugins/agents/src/ui/panels.ts` | `hostInputs` (`sessionId`) | nothing |
| `orchestration.view` | a view (tab) of the orchestration page, after the board, by `order`; one component, chosen in the address `?view=<panel id>`. Example: `plugins/projects/src/ui/panels.ts` (Graph) | none; the component must declare the inputs `workspaceId` and `sessionId` (the board's values) | nothing (no tab, and `?view=<its id>` shows the board) |
| `board.toolbar` | a button of the board bar, right, between Sync and New task, by `order`; the first three are drawn in the bar and the others go in the `...` menu with `props.menu.title` as their text, their component opened under the bar when chosen. Example: `plugins/dummy/src/ui/panels.ts` (`dummy.board-button`) | `hostInputs` (`projectId`, `workspaceId`, `sessionId`; every panel of this slot declares them), `props.menu: { title }` for the row of the extra ones | nothing |
| `onboarding.step` | a page of the onboarding window (`/onboarding`), by `order` (today providers 10, core plugins 20, core general settings 25, workspaces 30, core account 40): `title` and `description` are its texts, `component` its content, `hooks` the `OnboardingStepHooks` (`complete()`, `action?()`, `status?()`, `leave?()`, `closed?()`) and `props` `skippable`/`required`. On a middle step Skip shows the next page without `complete()` and stores progress as Next; Finish or Skip on the last step stores `done` and leaves for `leave()` of the last non-skipped step, else `/home`. The core plugin owns the slot | `skippable`, `required` | the page is not drawn |

In a place for one component the last panel registered wins. What a tab of the right panel can do is in
`plugins/side-panel/src/ui/components/tabs/README.md`; the bottom part, in `plugins/workspaces/src/ui/components/bottom/README.md`.

**A new page adds its own** in the plugin that owns it: a host component and its registry in that plugin's `src/ui` (copy `bottom/`;
the hosts of the Workspace page are in `plugins/workspaces/src/ui`), the host mounted by the page model with `@uislot`,
and `"<page>.<place>"` declared with `registerPanelSlots` in `page()`. `entry.injector` is `null` while the plugin of the panel is off: the
owner decides what stays. Then add the row to the table above. `tests/unit/structure/plugin-list.test.ts` stops the application from
naming a plugin: the import of the host by the page model needs an exception there, as `WORKSPACES_CONTRACT` is.

**Settings** register in another way, through the server catalogue and `decaf.plugin.settings` of `package.json`: skill
`harness-settings`; the smallest example is `plugins/dummy`, a full one `plugins/terminal`;
`plugins/chat` is one with screens and no server side.

## What to create, and where to read how

| You are about to | Create | Read first |
|:--|:--|:--|
| Write a model, layout, panel or handler | the file, with only the decorators it takes | [decorators](./references/decorators.md) |
| Add a capability with server and screen | one plugin that owns both | [feature-end-to-end](./references/feature-end-to-end.md) |
| Extend something that exists | nothing new: change the plugin that owns it | its `AGENTS.md` and README |
| Keep settings, or draw their page | a field of the plugin's one settings model, no component | skill `harness-settings` |
| Keep a list of records | one `@table` model, one row per record | [persistence](./references/persistence.md) |
| Receive something by itself (a change, output, images) | a source in the server, `observe` in the screen; the constructor only for a heavy flow | [updates](./references/updates.md) |
| Hold a settings/status read across screens, or warm it at start | `HARNESS_READS.read` / `drop` (`READ_ITEM`) and `warm()`; no server announcement | [updates](./references/updates.md) |
| Share data between server, screen or plugins | one model or type in the owner's `src/shared` | [feature-end-to-end](./references/feature-end-to-end.md) |
| Give the board a column | a `boardColumn` contribution in the plugin bundle: `{ kind: "boardColumn", id, title, order, accepts: "<one status>", sourceId? }` (it becomes `<pluginId>:<id>`; an id equal to a status only announces the base column) | `src/backend/core/board/BoardColumnService.ts` |
| Draw a screen, panel, menu or dialog | often nothing: reuse or wrap | skill `harness-ui-components` |
| Bring a feature from another application | the same behaviour in our structure | [porting](./references/porting.md) |

**A feature with data and a screen needs both skills, this one and `harness-ui-components`.** Load the
two before writing the first file: with only one of them the model ends up written twice.

Authoritative docs (read before non-trivial work):
`src/backend/plugins/AGENTS.md`, `workdocs/plugin-development.md`, `workdocs/architecture.md`,
`PARITY.md` §1, §4.1, §4.3.

## 1. Scaffold

Copy `plugins/dummy` to `plugins/<id>/` (the root workspaces already take `plugins/*`), without `dist`, `node_modules` and
`.decaf-scaffold.json`. Then:

1. Remove `reference` from `decaf.plugin` in `package.json`: with it the copy is never installed.
2. Rename the package, `decaf.plugin.id`, `decaf.plugin.settings`, the table and the identifiers. A plugin
   with no settings also removes what section 2 marks with (s), and what `ping.controller.ts` reads from them.
3. Add it to the list of the `build:plugins` script.
4. Wire its `src/ui`: table of `harness-ui-components` (the dummy itself is not wired). Do this before the next step, which makes the application import it.
5. Run `npm run plugin-list`.

The scaffolder of `@decaf-ts/integrations` (`npx decaf-plugin`) still writes the previous structure, without `plugin.ts`,
`shell.ts` and `panels.ts` in `src/ui`: do not use it for a plugin of this repository.

## 2. Layout (copy from dummy)

```
plugins/<id>/
  package.json        decaf.plugin manifest (its `settings` (s)), exports, scripts
  tsconfig.json  eslint.config.js  jest.config.cjs
  AGENTS.md           boundaries (copy dummy's, adjust names)
  src/
    shared/           what BOTH sides use: models, contracts, constants; no node:*, @nestjs/*, @angular/*
      models/<Name>.ts     decorated models; <Plugin>Settings.ts (s) has the defaults too
      constants/tables.ts  table names, prefixed with harness_ (s)
      index.ts
    backend/          server only: services, controllers, tools; models/ for records no screen sees
      bundle.ts         defineBundle({ name, register })
      <name>.controller.ts  settings.controller.ts (s)  settings.service.ts (s)
      index.ts
    ui/               Angular only; never imports backend/
      plugin.ts         the class that extends HarnessPlugin; `settings` and `saveSettings` (s)
      panels.ts         one class with @panel per place it asks for
      shell.ts          the light entry: exports the plugin class
      public-api.ts     the ./ui entry: exports the components
      components/<name>/  transport/  i18n/{en,pt}.json
      layout/  handlers/  only for a settings page made of parts
    index.ts          re-exports shared + backend
  theme/<id>.css      CSS-only theming (optional)
  assets/             images, fonts, locale files
  skills/             skills shipped with the plugin
  tests/unit/         *.test.ts of the server side; Angular specs (*.spec.ts) stay beside their source in src/ui
```

Rules:

- Do not import host internals. The backend uses `@decaf-ts/ui-decorators/plugin`,
  `@decaf-ts/integrations/plugins`, `@decaf-ts/integrations/plugins/sdk`; the UI, `@decaf-ts/harness-core/ui/shell` and the shared helpers the core gives every plugin, `@decaf-ts/harness-core/ui/common`.
- Every registration must be disposable through the host context.
- Theming is CSS-first; never generate a theme class or wrapper.
- Failures are `BaseError` subclasses; never raw `Error`, never `console.*`.
- **State goes through the decaf persistence. No exceptions.** Everything the
  server keeps (settings, switches, maps, imports, trust, history) is a `@table`
  model used through `ModelService`/`Repository`, so the configured adapter
  decides between file and database. Never write a JSON file by hand for it,
  even when the feature you are porting does: port the contract and the logic,
  the storage is ours. Reference: `plugins/files/src/backend/models/SessionQuotes.ts`
  with `services/FileQuotesService.ts` (`@expose("never")` when no generated CRUD
  route may reach the record). Not state: the user's own files, a project's own
  files, downloads.
- **The models come first.** Before any service, route or screen, list everything the
  plugin remembers and where each item goes:
  - **settings** go in the one settings model of the plugin (skill `harness-settings`);
  - **a list of records** (hooks of the user, trusted files, open tabs) is its own model, one row per
    record;
  - **nothing** for what does not have to come back: see the table in
    [persistence](./references/persistence.md).

  A plugin with something to remember and no model is not started, however complete its routes and
  screens are. Before writing a model, say its name and what each row is; if that repeats one that
  exists, it is a field.
- **A name used once.** Grep `plugins` and `src` before naming a class, a table or a service key. Class names of models:
  [decorators](./references/decorators.md).
- **Export each service from `src/backend/index.ts`.** Imported only as a type, it is never registered and
  the plugin does not activate.
- Services use core `@service("<key>")` with trailing contextual args resolved
  via `logCtx(...)` (see `src/backend/core/AGENTS.md`).

## 3. Manifest (`package.json`)

```json
"decaf": { "plugin": {
  "apiVersion": 2,
  "id": "<id>",
  "capabilities": ["panels", "models", "controllers"],
  "entry": "./dist/index.js"
}}
```

- `entry` is scanned by the loader (v2): exported classes are read for
  `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@generator` (from
  `@decaf-ts/ui-decorators/plugin`) and `@llmProvider` (from `@decaf-ts/harness`),
  plus exported `{ name, register }` bundles (array, default or named exports).
- `capabilities` is validated against `PLUGIN_CAPABILITIES`; unknown names are
  rejected. `dependsOn` is **enforced** for activation ordering: semver ranges
  are validated, activation follows deterministic topological order, missing
  dependencies leave the plugin `pending` (`missingDependencies`), and cycles
  fail with the cycle path. The host also fails closed on duplicate ids and bad
  manifest/dependency metadata.
- `onboarding` (`{ order?, optional?, selected?, title: { en, pt? }, description?: { en, pt? } }`) says how the
  onboarding window lists the plugin: no `optional` means information only, no `selected` means not ticked, absent
  means not listed; `title.en` is required (at most 40 characters), a description at most 80. Texts live in the
  manifest because they must exist while the plugin is off; an invalid block is ignored with one warning.
- `reference: true` marks an example to copy: scanning a folder skips it, and only a directory given in `pluginDirs` loads it. Never in
  a plugin of the product.
- v1 `bundles` list is still supported as an escape hatch.
- The package `exports` should expose `.`, `./shared`, `./backend`, `./ui`
  (see `plugins/terminal/package.json`) so each side imports only its part. With
  an Angular `src/ui`, the plugin `tsconfig.json` excludes that folder and `./ui`
  serves the `shared` build until the ng-packagr build exists; the client compiles
  the component from source (wiring in `harness-ui-components`).
- `dependencies` holds only what `src/shared` imports. Packages used only by
  `src/backend` or only by `src/ui` are optional `peerDependencies`.
- No root shims: `src/index.ts` is the only file at the root of `src/`.
- Entry path differs between packages (`./dist/index.js` in `browser`, `creator`,
  and `dummy`; `./lib/esm/index.js` in most others): follow the build output of
  the package.

## 4. Backend side

`register(ctx)` receives a `BundleContext`. Push every disposer through
`ctx.effect(...)`; an unpushed registration leaks on disable.

| Need | API |
|:--|:--|
| Model-facing tool | `ctx.tools.register(new MyTool())` (`Tool` subclass) |
| Prompt section / tool schema | `ctx.prompts.section(...)` / `ctx.prompts.tools(...)` |
| Event listener | `ctx.bus.register(event, mode, handler)` |
| REST controller | `ctx.registerController(Controller)` |
| Persisted model + generated REST | `ctx.registerModel(Model)` |
| Live SSE frames | `ctx.enableSse()`: not for new code, use a source of updates (row below) |
| Skill provider | `ctx.skills.registerProvider(provider)` |
| Session event type | `sessionEventTypes.register(def)` (`src/shared/session/models.ts`) |
| LLM provider | `@llmProvider({ id, models })` on a class, or `ctx.registerLlmProvider(...)` |
| Environment of a command | `ctx.commandEnvironment.childEnvironment(...)` / `.isolatedEnvironment(...)` (capability `services`) |
| Tell a screen that something changed | a source in `harness-update-sources` (server) and `HARNESS_UPDATES.observe` (screen); an update says "changed" or carries one piece, and the screen never opens a connection: [updates](./references/updates.md). An item the core already serves: `Board` (`BOARD_UPDATES` of `@decaf-ts/harness/shared`, id `all`), told by `BoardSource` whenever a task changes; the board and the orchestration page read the board again on it; `AgentConversations` (`AGENT_CONVERSATION_UPDATES` of `@decaf-ts/harness/shared`, id the workspace, refused `404` on an unknown one, a limited device may follow it), told by `AgentConversationSource` when a task, an agent profile or the live state of a main conversation changes or a conversation is deleted; the side menu's Agents section reads `GET /agent-conversations` again on it |
| The folder, branch and merge of a code task | the `TaskDelivery` seam of the core: `Service.get("harness-task-flow").useDelivery(delivery)` (last one wins, the git plugin gives it with `GitTaskDeliveryService` in its bundle); every method answers a value for a refusal and only an unexpected failure throws (`src/backend/core/task/delivery.ts`) |
| Panel/page/flow/theme/locale | decorators (preferred) or `ctx.registerPanel/Page/FlowStep/Theme/LocaleNamespace` |

Boot-time limit: models and controllers must be registered before the Nest
module is built. Tools, skills, prompts, handlers, providers and UI
contributions are reversible at runtime.

Minimal bundle, `plugins/dummy/src/backend/bundle.ts` (shortened; `contributions` is only for metadata the server publishes):

```ts
export const dummyBundle = defineBundle({
  name: "dummy",
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext & CommandCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(DummySettings));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(DummyController));
      ctx.effect(ctx.registerController(DummySettingsController));
    }
    // ... the `dummy.echo` command
  },
});
export default dummyBundle;
```

Controller: plain Nest, `plugins/dummy/src/backend/ping.controller.ts` (`@Controller("dummy")`, `@Get("ping")`).

Heavier backend example: `plugins/terminal/src/backend/` (services with
`@service(...)`, tool, controller, SSE, persisted model, `bundle.ts`). Its stream is the old way: do not copy it
([updates](./references/updates.md)).

### Rules of the server side

- **A tool that writes, moves or deletes files** calls `assertSandboxWrite` (`assertSandboxMkdir` for a new folder) from
  `src/backend/core/tools/sandboxWrite.ts` before it changes anything. Never a copy of that decision; a change of several files is
  refused whole.
- **A process** (shell, browser, runner): reserve its id and its place in the limit before it starts, so that two calls at once
  do not pass the limit. End it when its tab or session closes, when the session is archived, when the plugin is turned off and
  when the server stops, also when the end arrives while it is still starting. Example:
  `plugins/terminal/src/backend/services/TerminalLiveService.ts`.
- **A source of updates** ends with the plugin and with the server, and drops a reader that stopped reading. Test the stop with a real
  process and an open item.
- **A command never receives the environment of the server.** Build its `env` with `ctx.commandEnvironment` (capability `services`):
  `childEnvironment({ ...explicit })` for Node's `spawn` and a PTY, `isolatedEnvironment(childEnvironment({ ...explicit }))` for a runner
  of `@decaf-ts/integrations`, which spreads what it receives over `process.env`. Never a list of names of the plugin, and never `llm`
  in the manifest for this. Example: `plugins/terminal/src/backend/bundle.ts`; the test is `tests/unit/structure/child-environment.test.ts`.

## 5. Frontend side: the rest

Slots and panels: "Where each side registers", at the top.

- A service of a panel is a plain `@Injectable()` listed in `providers`: with `providedIn: "root"` it outlives the plugin. A
  service of the settings section is the exception (skill `harness-settings`, section 2).
- A plugin that is off registers no route.
- **A tag does not keep a class.** With `"sideEffects": false` (the core), a component drawn only by its tag (a model, a layout,
  `tag:`) and imported by class nowhere in the first load or in the entry that draws it is dropped from the production build,
  with no error. `tests/unit/structure/tags-held.test.ts` names it.
- **Body of a panel:** a component of the plugin, in `plugins/<id>/src/ui/components/<name>/` (skill `harness-ui-components`). The
  smallest is `plugins/dummy/src/ui/components/ping/`; a full one, `plugins/terminal/src/ui`, imported as
  `@decaf-ts/harness-terminal/ui`. A decorated model with no component serves only the settings page (skill `harness-settings`).
- **Same word, other thing.** `@uislot` and the regions `shell.top`, `shell.main`, `shell.bottom`, `shell.footer`, `shell.right` and
  `shell.absolute` (`plugins/core/src/ui/slots`, filled by `src/frontend/src/app/services/page-slots.service.ts`) are how a page puts its own parts in the
  shell. A plugin never asks for one of them: in a settings layout `@uislot` only fills a position of the section (skill `harness-settings`).
- **Catalogue of the server.** `@panel`, `@page`, `@flow`, `@theme` and `@locale` on classes the `entry` exports are published in
  `GET /plugins/ui-contributions`, read by `DcfHarnessNoticesService` (`plugins/core/src/ui/services/notices.service.ts`). Its slots start with `sidebar`, `dock`,
  `chat-region`, `pages` or `desktop.overlay`, and the application draws none of them by itself: only the `settings` list is used, by the
  settings page. The panels of `src/ui/panels.ts` never go there and need no capability.

### Themes, locales, assets

- `@theme({ name, stylesheets })` publishes theme metadata in the server
  catalog and serves the CSS at `GET /plugins/:id/theme/:file` with a realpath
  containment check. The pre-merge client theme pipeline
  (`PluginAssetResolver`, `ThemeService`, token policy) is not ported into the
  merged shell; the app theme is `src/frontend/src/app/app.theme.ts` plus
  per-component Tailwind class maps.
- `@locale({ namespace, files })` publishes locale contributions in the server
  catalog; the pre-merge client namespace merge is not ported, while core
  en/pt i18n remains wired in `app.config.ts`.
- Plugin asset URLs are served under `/plugins/:id/...`
  (`GET /plugins/:id/ui/index.js`, `GET /plugins/:id/theme/:file`); plugins with
  their own assets serve them from their controllers.

## 6. Build, enable, verify

```bash
npm run build:plugins                 # builds the first-party plugin workspaces
npm --prefix plugins/<id> run build   # single plugin
npm --prefix plugins/<id> run test:unit
```

Activation is allowlist-only. Install does not activate. The plugins of
`DEFAULT_ENABLED_PLUGINS` (`src/backend/core/config.ts`) are on in every boot, and the ones of `LOCKED_PLUGINS`
(same file) can never be turned off; a new one in either needs the owner's word.

- Config: `PLUGINS__ENABLED__0=<package-name>` (`plugins.enabled`);
  `plugins.disabled` always wins, except over `LOCKED_PLUGINS`.
- Runtime: `POST /plugins/<id>/enable` / `disable`, or the approval-gated model
  tool `harness_plugins` (`list|enable|disable|install|remove|update`).
- Discovery roots: `plugins.roots` (`PLUGINS__ROOTS__N`), `process.cwd()/node_modules`,
  `~/.decaf-harness/plugins`.
- Verify: `GET /plugins` (status, `trustModel: "process"`) and
  `GET /plugins/ui-contributions` (its `settings` list, when the plugin has a settings model). The panels of `src/ui` are not
  there: look for them on their page.

Trust: an enabled plugin runs in-process with the full service graph,
environment (LLM credentials) and network. No sandbox. Enable/install are
trust-boundary changes.

## A CLI of the providers plugin

`plugins/providers/src/cli` runs the CLIs installed on this computer: `claude-cli` (Claude Code, over its agent SDK) and
`codex-cli` (Codex, through `codex app-server` over stdio, JSON lines, one process for each conversation or message). A new
CLI is a driver folder under `src/cli/backend/`, a line of `src/shared/clis.ts` and a line of `src/cli/backend/drivers.ts`.
`CliGate` decides every approval; the chat mode reaches Codex only through `backend/codex/permission.ts`:

| Mode | Sandbox | `approvalPolicy` | Who decides |
|:--|:--|:--|:--|
| `read-only`, `ask` | `read-only` | `untrusted` | the person, each write, command and tool that is not a read |
| `edits` | permission profile `harness` | `untrusted` | writes in the workspace pass; the rest, the person |
| `auto` | permission profile `harness` | `on-request` | what stays in the sandbox passes; what leaves it, the person |
| `full` | `danger-full-access` | `untrusted` | the gate, with no question |

The profile `harness` extends `:workspace` and gives each protected folder only `read`. With the login of the computer, the
global `AGENTS.md` and the command rules (`rules/*.rules`) cannot be left out even when isolated; in `read-only` and `ask` a
message is refused when the home in use has command rules. The rows of the CLIs tab never name another program than their
own; the help texts per CLI live in `plugins/providers/src/ui/i18n`.

## 7. Tests

Tests live in the harness `tests/unit` + `tests/integration` (and the plugin's
own `tests/unit`), `.test.ts`, using `@decaf-ts/utils/tests` reporting helpers.
Prefer the real `PluginLoaderService` over a built plugin; run
`npm run build:plugins` first. The SDK provides `createMockBundleContext` in
`@decaf-ts/harness-plugin-sdk/testing` for contribution-level tests.

## 8. Checklist for a new plugin

1. Copy `plugins/dummy` (section 1); remove `decaf.plugin.reference`; set name, `id`, `capabilities`, `entry`.
   Then write the list of what the plugin remembers: which items are fields of its settings model,
   which are a list of records, which are not kept. Put it in the plan or the report. "Nothing" is an
   answer to write down, not to assume.
2. Put models a screen shows in `src/shared/models/`, the others in `src/backend/models/`, server code in `src/backend/`, and
   UI components in the plugin's `src/ui/components/<name>/`.
3. Pick a slot of the table "The slots that exist today" and declare the panel in `src/ui/panels.ts`; list it in the class of
   `src/ui/plugin.ts`, wire the `ui` and run `npm run plugin-list`.
4. Register everything through `ctx.effect(...)`.
   State: each `@table` model registered with `ctx.registerModel(...)`; no second settings model;
   search your
   diff for `writeFile`, `.json`, `localStorage`, `ctx.config` and `interface .*Settings`
   before reporting done. Then prove it: save, restart the server, read it back.
5. Add the package to `build:plugins`.
   What arrives by itself comes by `HARNESS_UPDATES`; `connection` is given to the constructor, and only by a heavy flow
   ([updates](./references/updates.md)).
6. Build, add to `plugins.enabled`, check `GET /plugins` and look at the panel on its page, with the plugin on and off.
7. Update `PARITY.md` (harness-change rule) and the plugin's `AGENTS.md`.
8. `tests/unit/structure/plugin-structure.test.ts` passes: files, entries, wiring, components and decorators of every plugin. A new
   plugin starts at zero, with no row in its table of pending work, which only goes down. How to run only it:
   [decorators](./references/decorators.md), The test.


## HARNESS_WORKSPACE_PAGE

Outside a chat the token gives the focused pane; inside a chat the chat re-provides it for its own conversation and the lists. The address carries `split` and `splitWorkspace` for two panes.
