# A settings page with a layout

A screen with parts that work together: here, the providers as tabs, the form of the selected one and its models. For one form alone, give the model instead: [model](./model.md).

A layout is a model too. It extends `HarnessLayoutModel` and fills positions with `@uichild` (a model of parts) or `@uislot` (one component). `HarnessLayoutModel` and `uislot` come from `@harness/slots`. It has no template and no logic. It lives in `src/ui/layout/` of the plugin, is exported from `src/ui/public-api.ts`, and the plugin gives its loader as `layout` (SKILL, section 2). No page class and no page file in `src/frontend`.

| Part of the example | File |
|:--|:--|
| Declaration | `plugins/providers/src/ui/plugin.ts` |
| Layout | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` |
| Model of the form, also the stored row | `plugins/providers/src/shared/models/CustomProvider.ts` |
| `left` of the body: the providers | `plugins/providers/src/ui/components/list/list.component.ts` |
| `top` and `footer` of the selected provider: header, save notice | `plugins/providers/src/ui/components/pane/pane.component.ts` |
| `bottom` of the selected provider: models and their window | `plugins/providers/src/ui/components/models/models.component.ts` |
| State and saves | `plugins/providers/src/ui/services/providers.service.ts` |
| Handler of the form | `plugins/providers/src/ui/handlers/form.handler.ts` |
| Handler of the buttons of `top`: receives the name of the position | `plugins/providers/src/ui/handlers/heading.handler.ts` |

## Positions and frame

**The contract first.** `HarnessLayoutModel` (`src/ui/slots/layout-model.ts`) declares six positions, and they are the only
property names of every model of a layout, the inner ones included. No `heading`, `card`, `columns`, `list` or `detail`.

| Position | In a settings section |
|:--|:--|
| `top` | what is over the body: the heading of the section, the header of a pane |
| `left` | the first column: the list to pick from |
| `main` | the body: the framed part, the selected item, the form |
| `right` | the last column, or the last item of a row |
| `bottom` | what follows the body in the same pane |
| `footer` | the last line: a save notice |

A layout overrides the positions it fills. A position that holds parts is one model (`@uichild`), and its parts take the
same six names. No model that only holds one child, except around a renderer (traps).

**The slot is not the position.** The second argument of `@uislot` says who draws the component; the name of the property says where it goes.

| `@uislot(X, "main")` on any property | the engine draws it in this section, in the place of the property: always this one here, also on `top` or `footer` |
|:--|:--|
| `@uislot(X)` on any property but `main`, or another slot | without a second argument the slot is the property name: a region of the whole application (`shell.top`, ...), filled only by a routed page. In a settings section nothing is drawn |

## Skeleton to copy

`src/ui/layout/ExampleLayoutModel.ts`: write only the list, the handler and the record. The parts of a model are drawn in the order they are declared.

```ts
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfCrudFieldComponent, DcfRendererComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@harness/slots";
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

  @uislot(DcfRendererComponent, "main", { model: new ExampleRecord() })
  main!: string;
}

/** Two columns: the list, then the form. */
@uilayout("ngx-decaf-section", 4)
@model()
export class ExampleBodyModel extends Model {
  constructor(args: ModelArg<ExampleBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessExampleListComponent, "main", undefined, { layout: 1 })
  left!: string;

  @uichild(ExampleFormModel.name, "ngx-decaf-section", { col: 3, breakpoint: "medium" })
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

  @uichild(ExampleHeadingModel.name, "ngx-decaf-section", { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uichild(ExampleBodyModel.name, "ngx-decaf-section", {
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
  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "header" })
  top!: string;

  @uichild(ProviderFormModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  main?: ProviderFormModel;

  @uislot(DcfHarnessProvidersModelsComponent, "main")
  bottom!: string;

  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "status" })
  footer!: string;
}

@uilayout("ngx-decaf-section", 4)
@model()
export class ProvidersBodyModel extends Model {
  @uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })
  left!: string;

  // The width goes on the `@uichild`: this model is drawn under `main`, and there the engine hands a
  // `@uilayoutprop` of `main` to the first part instead of this one.
  @uichild(ProviderDetailModel.name, "ngx-decaf-section", { breakpoint: "medium", col: 3 })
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

  @uichild(ProvidersHeadingModel.name, "ngx-decaf-section", { flexMode: true, breakpoint: "medium" })
  override top!: string;

  // A `@uichild` replaces the class props of the linked model, so the frame and the columns are
  // declared here. `theme.layout` reaches the grid: the library divider, in the border colour of the
  // theme (its own colour is a fixed light grey).
  @uichild(ProvidersBodyModel.name, "ngx-decaf-section", {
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

**Trap:** `@uichild` replaces the class props of the linked model, so `cols`, `breakpoint`, `gap`, `framed` and `className`
are declared on the `@uichild`; those of `@uilayout` on the child model are lost. The default breakpoint is
`large` (a window of 992px).

**Trap:** the names repeat from a model to its parts, and the engine then loses a `@uilayoutprop` on a `@uichild`: in a
model drawn under `main`, the one of its own `main` goes to its first part. Give the width in the `@uichild` (`col: 3`).

**Trap:** the `className` of a section stays on the section. The classes of its grid, as the library line between the columns
(`dcf-grid-divider`, a fixed light colour: give it the border colour of the theme), go in `theme.layout`.

`static ownCard` is only for a section whose title or buttons sit outside its frame: the page then draws neither heading nor card. The others leave it out.

## Traps of the engine

- A renderer that draws a model (`@uislot(DcfRendererComponent, "main", { model })`) goes alone in its own section: the parts declared after it in the same layout are drawn a second time, outside it.
- A slot declared on a subclass of `HarnessLayoutModel` can show in its other subclasses: the inner models extend `Model`.

## Forms, windows, shared state

| Need | How |
|:--|:--|
| A form | the model (`CustomProvider`) given to `ngx-decaf-renderer`: `ngx-decaf-crud-form` with `ngx-decaf-crud-field`. A field it does not draw has no `@uielement` |
| A form without a save button | globals `theme: { buttonsGrid: "hidden" }` and `buttons: { clear: false }`; it saves on the native `change` of its element and on submit (Enter): `attach` and `commitForm` of the service |
| Its handler | extends `NgxEventHandler`: skill `decaf-angular-renderer`, `references/handler-driven-state.md` |
| A window with a form | the harness modal with another model given to the renderer (`CustomProviderModel`); never a form inside the form. Row titles of `@uilayout` give it its headings |
| What the parts share | one service of the plugin, `providedIn: "root"` (SKILL, section 2) |
| Its requests | behind an injection token in `ui/transport/`: skill `harness-ui-components`, `references/transport.md` |
| Address and token of the application | a layout receives only its model: inject `HARNESS_UI_API_BASE` and `HARNESS_UI_API_TOKEN` (`@harness/ui`), as the root factory of the token in `plugins/providers/src/ui/transport/providers.transport.ts` does |
| A rule about the data | one function in `src/shared`, used by the screen and the server (`plugins/providers/src/shared/address.ts`) |
