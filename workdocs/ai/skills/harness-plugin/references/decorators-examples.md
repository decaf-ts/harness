# One example per kind of file

The rules: [decorators](./decorators.md). Shortened from the file named over each one.

| From | Import |
|:--|:--|
| `@decaf-ts/core` | `pk`, `table` |
| `@decaf-ts/decoration` | `prop` |
| `@decaf-ts/decorator-validation` | `Model`, `model`, `required`, `type ModelArg` |
| `@decaf-ts/ui-decorators` | `uimodel`, `uielement`, `hidden`, `uilayout`, `uilayoutprop`, `uichild`, `uionclick`, `uionrender` |
| `@decaf-ts/ui-decorators/plugin` | `panel` |
| `@decaf-ts/for-nest` (only in `src/backend`) | `expose` |
| `@decaf-ts/harness-core/ui/slots` | `HarnessLayoutModel`, `uislot` |
| `@decaf-ts/for-angular` | `Dynamic`, `NgxEventHandler`, `DcfSectionComponent` |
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
  static readonly ownCard = true; // the section draws its own title and cards, so the settings page draws none
  static ngxProviders = [DcfSectionComponent /* , each component drawn by name: listed here, the build keeps it */];

  constructor(args: ModelArg<HooksLayoutModel> = {}) { super(args); }

  @uislot(HooksHeadingModel, { flexMode: true, breakpoint: "medium" }) override top!: string;
  @uislot(DcfHarnessSettingsTabsComponent, { tabs: [{ title: "settings.hooks.title", layout: HooksListModel }] }) override main!: string;
}

// plugins/hooks/src/ui/plugin.ts
@panel({ id: "hooks.settings", pluginId: "hooks", slot: "sidebar.settings", title: "settings.menu.hooks", order: -2 })
export class HooksPlugin extends HarnessPlugin {
  readonly id = "hooks";
  // texts, layout
}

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
