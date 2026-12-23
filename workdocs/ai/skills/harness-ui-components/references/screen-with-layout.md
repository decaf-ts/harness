# Plugin screen with a layout

A screen with parts that work together: here, the providers as tabs, the form of the selected one and its
models. For one form alone, point at the model instead: [screen-from-model](./screen-from-model.md).

A layout is a model too. It extends `HarnessLayoutModel` and fills positions with `@uislot`, both from
`@harness/slots`. It has no template and no logic.

Example: the plugin `providers`.

| Part | File |
|:--|:--|
| Layout | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` |
| Model of the form, also the stored row | `plugins/providers/src/shared/models/CustomProvider.ts` |
| Screen: tabs, header, form | `plugins/providers/src/ui/components/list/list.component.ts` |
| Models and their window | `plugins/providers/src/ui/components/models/models.component.ts` |
| State and saves | `plugins/providers/src/ui/services/providers.service.ts` |
| Handler of the form | `plugins/providers/src/ui/handlers/form.handler.ts` |
| Entry of the screen | `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`, key `providers` |

## 1. The layout

```ts
@uilayout("ngx-decaf-section", true, 1, { body: "blank" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  // The section draws its own title and card: the settings page draws none.
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCrudFieldComponent,
    DcfPasswordFieldComponent,
    DcfHarnessProvidersListComponent,
  ];

  constructor(args: ModelArg<ProvidersLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersListComponent, "main")
  override main!: string;
}
```

The second argument is `"main"`: the body, drawn in the order of the properties. The slots `top`, `right`,
`bottom` and `footer` are regions of the whole application, filled only by a routed page: a part of a section
declared there does not show in the section.

`ownCard` is only for a section whose title or buttons sit outside its card; the others leave it out.

It lives in `src/ui/layout/` of the plugin and is exported from `src/ui/public-api.ts`.

## 2. The entry

```ts
{
  key: "providers",
  plugin: "providers",
  label: "settings.menu.providers",
  component: DcfRendererComponent,
  load: async () => ({ model: new ProvidersLayoutModel() }),
}
```

No page class and no page file in `src/frontend`: a section of the settings is only this entry.

## 3. The parts

- **The form** is the model `CustomProvider` given to `ngx-decaf-renderer`: `ngx-decaf-crud-form` with
  `ngx-decaf-crud-field`, label over the field. A field the form does not draw has no `@uielement`.
- **A form without a save button** hides the buttons with the globals `theme: { buttonsGrid: "hidden" }` and
  `buttons: { clear: false }`, and saves on the native `change` of its wrapper, on the `changeEvent` of a
  select and on submit (Enter). See `handlers/form.handler.ts` and `commitForm` of the service.
- **A window with a form** is the harness modal with another model given to the renderer
  (`CustomProviderModel`); never a form inside the form. Row titles of `@uilayout` give it its headings.
- **The handler** extends `NgxEventHandler`: skill `decaf-angular-renderer`,
  `references/handler-driven-state.md`.
- **What the parts share** lives in one service of the plugin.
- **A rule about the data** is one function in `src/shared`, used by the screen and by the server
  (`plugins/providers/src/shared/address.ts`).
