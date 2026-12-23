# A settings page with a layout

A screen with parts that work together: here, the providers as tabs, the form of the selected one and its models. For one form alone, give the model instead: [model](./model.md).

A layout is a model too. It extends `HarnessLayoutModel` and fills positions with `@uislot`, both from `@harness/slots`. It has no template and no logic. It lives in `src/ui/layout/` of the plugin, is exported from `src/ui/public-api.ts`, and the plugin gives its loader as `layout` (SKILL, section 2). No page class and no page file in `src/frontend`.

| Part of the example | File |
|:--|:--|
| Declaration | `plugins/providers/src/ui/plugin.ts` |
| Layout | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` |
| Model of the form, also the stored row | `plugins/providers/src/shared/models/CustomProvider.ts` |
| Left position: the providers | `plugins/providers/src/ui/components/list/list.component.ts` |
| Header and notices of the right position | `plugins/providers/src/ui/components/pane/pane.component.ts` |
| Models and their window | `plugins/providers/src/ui/components/models/models.component.ts` |
| State and saves | `plugins/providers/src/ui/services/providers.service.ts` |
| Handler of the form | `plugins/providers/src/ui/handlers/form.handler.ts` |

## Positions and frame

Columns are declared with `ngx-decaf-layout`; each property says its column.

**Trap:** `@uichild` replaces the class props of the linked model, so `cols`, `breakpoint`, `gap` and `className`
are declared on the `@uichild`; those of `@uilayout` on the child model are lost. The default breakpoint is
`large` (a window of 992px).

```ts
@uilayout("ngx-decaf-layout", 4)
@model()
export class ProvidersCardModel extends Model {
  @uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })
  providers!: string;                      // first column

  @uichild(ProviderDetailModel.name, "ngx-decaf-section")
  @uilayoutprop(3)
  detail!: string;                         // the other three
}

@uilayout("ngx-decaf-section", 1)
@model()
export class ProvidersFrameModel extends Model {
  @uichild(ProvidersCardModel.name, "ngx-decaf-layout", {
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    className: "dcf-grid-divider",         // the library line between the columns
  })
  columns?: ProvidersCardModel;
}

@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  static readonly ownCard = true;          // the section draws its own title and frame
  static ngxProviders = [/* every component drawn by name */];

  @uichild(ProvidersHeadingModel.name, "ngx-decaf-section", { flexMode: true, breakpoint: "medium" })
  heading?: ProvidersHeadingModel;         // title, text and buttons: library components, none of ours

  @uichild(ProvidersFrameModel.name, "ngx-decaf-section", { framed: true, breakpoint: "medium" })
  card?: ProvidersFrameModel;
}
```

The second argument of `@uislot` is `"main"`: the body. The slots `top`, `right`, `bottom` and `footer` are regions of the whole application, filled only by a routed page.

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
