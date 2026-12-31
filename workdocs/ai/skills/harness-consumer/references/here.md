# Use the plugins here (`src/frontend`)

Complete example: put `TerminalComponent` of the terminal plugin on a new page, with its route and menu entry.

## 1. Turn the plugin on

Nothing to add when the plugin has `src/ui/plugin.ts`: `bin/plugin-list.mjs` (`npm run plugin-list`) lists its class
from `<package>/ui/shell` in `HARNESS_PLUGINS` (`src/frontend/src/app/plugins/plugins.generated.ts:35`), and
`app.config.ts:137` hands that list to `provideHarnessPlugins(HARNESS_PLUGINS, true)`: the second argument lets the plugins
register themselves in this application's page (their panels, shortcuts and `page()`). The server decides which listed plugin is enabled
(`GET /plugins`; the switch is in Settings or `PLUGINS__ENABLED__<n>` on the server). A plugin with
`decaf.plugin.reference: true` (the dummy) stays out of the list.

## 2. The page

`src/frontend/src/app/pages/example/ExamplePage.ts`:

```ts
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { TerminalComponent } from "@decaf-ts/harness-terminal/ui";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class ExamplePage extends HarnessPageModel {
  static ngxProviders = [TerminalComponent];

  constructor(args: ModelArg<ExamplePage> = {}) {
    super(args);
  }

  /** `main` is the page body; `props` are the inputs of the component. */
  @uislot(TerminalComponent, { takeFocus: false })
  override main!: string;
}
```

`@uislot(Component, props)` fills a position of the page (`top`, `actions`, `left`, `main`, `right`, `bottom`,
`footer`). `main` is drawn by the engine; the other positions are shell regions mounted by `PageSlotsService`
(`left` is the middle of the side menu). The inputs are those of the component (`plugins/terminal/src/ui/components/terminal/README.md`).
A value that is not an input is ignored. A component that a plugin declares in `HarnessPlugin.components` (the git screens,
the remote info line) is created with the injector of that plugin while the plugin is on, and not drawn while it is off.

## 3. The route and the menu entry

In `src/frontend/src/app/AppRoutes.ts`, next to the other `@uipage` fields:

```ts
@uipage<DcfPageComponent>({
  path: "example",
  model: () => import("./pages/example/ExamplePage").then((m) => m.ExamplePage),
  isCrud: false,
  title: "menu.example",
  page: { fullscreen: true, card: "blank" },
  menu: { label: "menu.example", icon: "ti-terminal" },
})
example!: IDcfUiRouteConfig;
```

`menu` puts the entry in the route-driven side menu; one without `menu` stays out of it.

## 4. The menu texts

`src/frontend/src/assets/i18n/en.json` and `pt.json`, inside `"menu"`:

```json
"menu": {
  "home": "Home",
  "workspace": "Workspace",
  "settings": "Settings",
  "example": "Example"
}
```

## Check

```bash
cd src/frontend && npx tsc -p tsconfig.app.json --noEmit
```

The page is lazy: the route loads `ExamplePage.ts`, which imports the component, so nothing of the page lands in the
first load.
