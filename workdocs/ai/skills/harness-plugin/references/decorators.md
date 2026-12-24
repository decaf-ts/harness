# Which decorators each file of a plugin takes

| File | Class | Property |
|:--|:--|:--|
| `src/shared/models/`: data a screen shows | `@table`, `@panel` (form page), `@uimodel`, `@model` | any data decorator (`@pk`, `@prop`, `@required`, `@list`, `@column`, `@transient`, validators, own ones); of the screen, `@readonly`, `@hideOn`, `@hidden`, `@uielement`. Never `@uislot`: the server imports the file and `@uislot` takes an Angular class |
| `src/backend/models/`: data no screen sees | `@table`, `@model`, `@expose("never")`: without it a generated CRUD route writes the row around the checks of the service | `@pk`, `@prop`, `@required`; nothing of the screen |
| `src/ui/layout/`, class that extends `HarnessLayoutModel` | `@uilayout`, `@model` | only `@uislot` |
| `src/ui/layout/`, inner class that extends `Model` | `@uilayout`, `@model` | `@uielement`, `@uislot` or `@uichild`; `@uionclick` and `@uionrender` may go with it, and `@uilayoutprop` with `@uielement` |
| `src/ui/plugin.ts` | `@panel`, only when the page is a layout (a form page has it on the model) | none |
| `src/ui/panels.ts` | `@panel` | none |
| `src/ui/components/` | `@Dynamic`, `@Component` | nothing of Decaf |
| `src/ui/handlers/` | none; extends the base class | none |

- **`@uimodel` or `@uilayout` on a class, never both**: they write the same place, one erases the other.
- **Class names of models are unique in the application and start with the plugin's name**: two with the same name and body
  become one, with the parts of both. Older names stay.
- **`@uislot` in the main layout is a convention**, not a need of the engine: one way to write what agents copy, and it brings
  the `@uilayout` of the model.
- **Routed pages of the application** (`src/frontend`, `HarnessPageModel`) are outside that rule: there `@uislot` names a
  region, and `@uielement` draws in the body.

## One position, one decorator

One of `@uislot`, `@uielement`, `@uichild` per position, counting what the base class declares. Otherwise:

| Together | Result |
|:--|:--|
| two of the same kind, or `@uislot(Model)` with `@uichild` | the upper one is drawn, the lower is ignored whole, with no message |
| `@uislot(Component)` with `@uichild`; or base and child class, one giving a component and the other a model | blank page; the error is only in the console: "Only one type of decoration is allowed" |
| `@uislot` with `@uielement` on a region of a routed page | drawn twice, in the region and in the body |

## Who wins in the properties

- On one class the upper decorator wins; nothing is merged.
- Between base and child class they are merged and the child wins, nested objects too. A child that changes the component inherits
  the props of the old one: write each. One that changes a prop with `@uislot(Component)` gets the default row and width again.
- `@uislot(Model, props)` merges with the `@uilayout` of the model and the position wins. `@uichild` does not read that
  `@uilayout`: repeat its options by hand.
- `@uilayoutprop` gives the width of a part drawn by `@uielement`, unless its props have `col`. On `@uislot(Component)` it has no
  effect: the width goes in the options, `@uislot(X, {}, { layout: 1 })`.
- `tests/unit/structure/settings-layouts.test.ts` checks the layouts.

## One example per file, shortened

| From | Import |
|:--|:--|
| `@decaf-ts/core` | `pk`, `table` |
| `@decaf-ts/decoration` | `prop` |
| `@decaf-ts/decorator-validation` | `Model`, `model`, `required`, `type ModelArg` |
| `@decaf-ts/ui-decorators` | `uimodel`, `uielement`, `hidden`, `uilayout`, `uilayoutprop`, `uichild`, `uionclick`, `uionrender` |
| `@decaf-ts/ui-decorators/plugin` | `panel` |
| `@decaf-ts/for-nest` (only in `src/backend`) | `expose` |
| `@harness/slots` | `HarnessLayoutModel`, `uislot` |
| `@decaf-ts/for-angular` | `Dynamic`, `NgxEventHandler` |
| `@angular/core` | `Component` |
| `@decaf-ts/harness-core/ui/shell` | `HarnessPlugin` |
| `@decaf-ts/harness-core/ui` | `harnessSettingsHeading`, `DcfHarnessSettingsTabsComponent` |

```ts
// plugins/dummy/src/shared/models/DummySettings.ts
@table(DUMMY_SETTINGS_TABLE)
@panel({ id: "dummy.settings", slot: "sidebar", title: "dummy.settings.title", order: 200 })
@uimodel("ngx-decaf-crud-form")
@model()
export class DummySettings extends Model {
  constructor(data?: ModelArg<DummySettings>) { super(data); Object.assign(this, DEFAULT_DUMMY_SETTINGS); }

  @pk() @hidden() @uielement("ngx-decaf-harness-settings-item", { label: "dummy.settings.id" }) id!: string;
  @required() @prop() @uielement("ngx-decaf-harness-settings-item", { label: "dummy.settings.reply", type: "text" }) reply!: string;
}

// plugins/files/src/backend/models/SessionQuotes.ts
@table(FILES_SESSION_QUOTES_TABLE)
@model()
@expose("never")
export class SessionQuotes extends Model {
  constructor(data?: ModelArg<SessionQuotes>) { super(data); }

  @pk() id!: string;
  @required() @prop() quotes!: string;
}

// plugins/hooks/src/ui/layout/HooksLayoutModel.ts, an inner class and then the layout
@uilayout("ngx-decaf-section", true)
@model()
export class HooksHeadingModel extends Model {
  constructor(args: ModelArg<HooksHeadingModel> = {}) { super(args); }

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "settings.hooks.manage.new" })
  @uionclick(() => HooksSectionHandler)
  right!: string;
}
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class HooksLayoutModel extends HarnessLayoutModel {
  constructor(args: ModelArg<HooksLayoutModel> = {}) { super(args); }

  @uislot(HooksHeadingModel, { flexMode: true, breakpoint: "medium" }) override top!: string;
  @uislot(DcfHarnessSettingsTabsComponent, { tabs: [{ title: "settings.hooks.title", layout: HooksListModel }] }) override main!: string;
}

// plugins/hooks/src/ui/plugin.ts
@panel({ id: "hooks.settings", pluginId: "hooks", slot: "sidebar.settings", title: "settings.menu.hooks", order: -2 })
export class HooksPlugin extends HarnessPlugin { /* id, texts, layout */ }

// plugins/dummy/src/ui/panels.ts
@panel({ id: "dummy.ping", pluginId: "dummy", slot: "sidebar.right.pane.tab", title: "dummy.ping.title", component: "DcfHarnessDummyPingComponent" })
export class DummyPingPanel { /* static components: its import() */ }

// plugins/dummy/src/ui/components/ping/ping.component.ts
@Dynamic()
@Component({ selector: "ngx-decaf-harness-dummy-ping", standalone: true, templateUrl: "./ping.component.html" })
export class DcfHarnessDummyPingComponent {}

// plugins/providers/src/ui/handlers/heading.handler.ts
export class ProvidersHeadingHandler extends NgxEventHandler {
  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {}
}
```
