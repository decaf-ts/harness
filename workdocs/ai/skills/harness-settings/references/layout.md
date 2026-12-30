# A settings page with a layout

A screen with parts that work together: here, the providers as tabs, the form of the selected one and its models. For one form alone, give the model instead: [model](./model.md).

A layout is a model too. It extends `HarnessLayoutModel` and fills positions with `@uislot`, which takes a model of parts or one component. `HarnessLayoutModel` and `uislot` come from `@decaf-ts/harness-core/ui/slots`. Which decorators each class takes: skill `harness-plugin`, [decorators](../../harness-plugin/references/decorators.md). It has no template and no logic. It lives in `src/ui/layout/` of the plugin, is exported from `src/ui/public-api.ts`, and the plugin gives its loader as `layout` (SKILL, section 2). No page class and no page file in `src/frontend`.

| Part of the example | File |
|:--|:--|
| Declaration | `plugins/providers/src/ui/plugin.ts` |
| Layout | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts`, drawn in the first tab of `ProvidersTabsLayoutModel.ts`, the one the plugin gives |
| Model of the form, also the stored row | `plugins/providers/src/shared/models/CustomProvider.ts` |
| `left` of the body: the providers | `plugins/providers/src/ui/components/list/list.component.ts` |
| `top` and `footer` of the selected provider: header, save notice | `plugins/providers/src/ui/components/pane/pane.component.ts` |
| `bottom` of the selected provider: models and their window | `plugins/providers/src/ui/components/models/models.component.ts` |
| State and saves | `plugins/providers/src/ui/services/providers.service.ts` |
| The same list, header and models over another list | `plugins/providers/src/cli/ui`: a directive provides its state as `PROVIDERS_STATE` (`src/ui/services/state.ts`) |
| Handler of the form | `plugins/providers/src/ui/handlers/form.handler.ts` |
| Handler of the buttons of `top`: receives the name of the position | `plugins/providers/src/ui/handlers/heading.handler.ts` |

## Positions and frame

**The contract first.** `HarnessLayoutModel` (`plugins/core/src/ui/slots/layout-model.ts`) declares six positions, and they are the only
property names of every model of a layout, the inner ones included. No `heading`, `card`, `columns`, `list` or `detail`.

| Position | In a settings section |
|:--|:--|
| `top` | what is over the body: the heading of the section, the header of a pane |
| `left` | the first column: the list to pick from |
| `main` | the body: the framed part, the selected item, the form |
| `right` | the last column, or the last item of a row |
| `bottom` | what follows the body in the same pane |
| `footer` | the last line: a save notice |

A layout overrides the positions it fills. A position that holds parts is one model (`@uislot(Model)`), and its parts take the
same six names. No model that only holds one child, except around a renderer (traps).

**`@uislot` fills a position, whatever it holds.** `@uislot(X, props?, options?)`; the name of the property says where it goes.
With a width and no props write `@uislot(X, {}, { layout: 1 })`: after an `undefined` second argument, `{ layout: 1 }` is read as the props.

| Declaration | What the engine draws, in the place of the property |
|:--|:--|
| `@uislot(Component, props?, { layout })` | the component; `props` are its inputs; the width defaults to `full` |
| `@uislot(Model, props?, { layout })` | the model, as `@uichild(Model.name, tag of its @uilayout, props)`; the props of its `@uilayout` (`cols`, `gap`, `breakpoint`, `framed`, `className`) are kept and those given here win |

The inner models extend `Model`. A routed page of the application extends `HarnessPageModel` instead: there only `main`
is drawn, and every other position is a region of the whole application (`shell.top`, ...). Never use it in a plugin section.

The old form of a layout (`@uichild` for a position of the class that extends `HarnessLayoutModel`, `@uislot(X, "main")`) still draws,
but `settings-layouts.test.ts` refuses it. Do not write it.

## Skeleton to copy

`src/ui/layout/ExampleLayoutModel.ts`: write only the list, the handler and the record. The parts of a model are drawn in the order they are declared.

```ts
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfCrudFieldComponent, DcfRendererComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessExampleListComponent } from "../components/list/list.component";
import { ExampleHeadingHandler } from "../handlers/heading.handler";
import { ExampleRecord } from "../../shared/models/ExampleRecord";

/** Title, text and button over the frame. */
@uilayout("ngx-decaf-section", true)
@model()
export class ExampleHeadingModel extends Model {
  constructor(args: ModelArg<ExampleHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "example.title", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", { label: "example.add", type: "button", color: "primary", size: "small" })
  @uionclick(() => ExampleHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;

  @uielement("ngx-decaf-card-description", { content: "example.intro", translatable: true })
  @uilayoutprop("full", 2)
  bottom!: string;
}

/** The form, alone in its section. */
@uilayout("ngx-decaf-section", 1)
@model()
export class ExampleFormModel extends Model {
  constructor(args: ModelArg<ExampleFormModel> = {}) {
    super(args);
  }

  @uislot(DcfRendererComponent, { model: new ExampleRecord() })
  main!: string;
}

/** Two columns: the list, then the form. */
@uilayout("ngx-decaf-section", 4)
@model()
export class ExampleBodyModel extends Model {
  constructor(args: ModelArg<ExampleBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessExampleListComponent, {}, { layout: 1 })
  left!: string;

  @uislot(ExampleFormModel, { col: 3, breakpoint: "medium" })
  main!: string;
}

@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ExampleLayoutModel extends HarnessLayoutModel {
  static readonly ownCard = true;
  static ngxProviders = [DcfSectionComponent, DcfCrudFieldComponent, DcfHarnessExampleListComponent];

  constructor(args: ModelArg<ExampleLayoutModel> = {}) {
    super(args);
  }

  @uislot(ExampleHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(ExampleBodyModel, {
    framed: true,
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    centered: false,
  })
  override main!: string;
}
```

## The real one

From `ProvidersLayoutModel.ts`, without imports, constructors, the heading (as in the skeleton) and the model that holds only the form:

```ts
@uilayout("ngx-decaf-section", 1)
@model()
export class ProviderDetailModel extends Model {
  @uislot(DcfHarnessProvidersPaneComponent, { part: "header" })
  top!: string;

  @uislot(ProviderFormModel, { breakpoint: "medium" })
  main?: ProviderFormModel;

  @uislot(DcfHarnessProvidersModelsComponent)
  bottom!: string;

  @uislot(DcfHarnessProvidersPaneComponent, { part: "status" })
  footer!: string;
}

@uilayout("ngx-decaf-section", 4)
@model()
export class ProvidersBodyModel extends Model {
  @uislot(DcfHarnessProvidersListComponent, {}, { layout: 1 })
  left!: string;

  // The width goes in the props, not in a `@uilayoutprop`: this model is drawn under `main`, and there
  // the engine hands a `@uilayoutprop` of `main` to the first part instead of this one.
  @uislot(ProviderDetailModel, { breakpoint: "medium", col: 3 })
  main!: string;
}

@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCrudFieldComponent,
    DcfPasswordFieldComponent,
    DcfHarnessProvidersListComponent,
    DcfHarnessProvidersPaneComponent,
    DcfHarnessProvidersModelsComponent,
  ];

  @uislot(ProvidersHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  // The frame and the columns of this position. `theme.layout` reaches the grid: the library divider, in the border colour of the
  // theme (its own colour is a fixed light grey).
  @uislot(ProvidersBodyModel, {
    framed: true,
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    centered: false,
    theme: { layout: "dcf-grid-divider [&>*::before]:border-[var(--dcf-harness-color-border)]!" },
  })
  override main!: string;
}
```

**Trap:** the names repeat from a model to its parts, and the engine then hands a `@uilayoutprop` to the wrong one: in a
model drawn under `main`, the one of its own `main` goes to its first part. `@uislot` writes the width in the props, so
give it as `{ layout: 3 }` or `col: 3`, never as a `@uilayoutprop` on the same property (it has no effect on a component).
The default breakpoint is `large` (a window of 992px).

**Trap:** the `className` of a section stays on the section. The classes of its grid, as the library line between the columns
(`dcf-grid-divider`, a fixed light colour: give it the border colour of the theme), go in `theme.layout`.

`static ownCard` is only for a section whose title or buttons sit outside its frame: the page then draws neither heading nor card. The others leave it out.

`static drawnWhileOff = true` keeps the layout on the page while its plugin is off; without it the page shows only the switch of the plugin.
Use it only when nothing in the layout calls the plugin while it is off: everything reads and saves through a `HarnessSettingsHandler`
(`plugins/dummy/src/ui/layout/DummyLayoutModel.ts`), or the section draws only the card with its switch row until the plugin is back
(`plugins/voice/src/ui/layout/VoiceLayoutModel.ts`). Turning a plugin on and off is this switch: never a second one, nor an `enabled` field beside it.

## Traps of the engine

- A renderer that draws a model (`@uislot(DcfRendererComponent, { model })`) goes alone in its own section: the parts declared after it in the same layout are drawn a second time, outside it.

## Forms, windows, shared state

| Need | How |
|:--|:--|
| A form | the model (`CustomProvider`) given to `ngx-decaf-renderer`: `ngx-decaf-crud-form` with `ngx-decaf-crud-field`. A field it does not draw has no `@uielement` |
| A form without a save button | globals `theme: { buttonsGrid: "hidden" }` and `buttons: { clear: false }`; it saves on the native `change` of its element and on submit (Enter): `attach` and `commitForm` of the service |
| Its handler | extends `NgxEventHandler`: skill `decaf-angular-renderer`, `references/handler-driven-state.md` |
| A window with a form | the harness modal with another model given to the renderer (`CustomProviderModel`); never a form inside the form. Row titles of `@uilayout` give it its headings |
| What the parts share | one service of the plugin, `providedIn: "root"` (SKILL, section 2) |
| Its requests | behind an injection token in `ui/transport/`: skill `harness-ui-components`, `references/transport.md` |
| Address and token of the application | a layout receives only its model: inject `HARNESS_UI_API_BASE` and `HARNESS_UI_API_TOKEN` (`@decaf-ts/harness-core/ui/common`), as the root factory of the token in `plugins/providers/src/ui/transport/providers.transport.ts` does |
| A rule about the data | one function in `src/shared`, used by the screen and the server (`plugins/providers/src/shared/address.ts`) |
