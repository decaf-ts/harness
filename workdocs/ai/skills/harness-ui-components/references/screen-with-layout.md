# Plugin screen with a layout

A screen with parts that work together: here, a form and the list of what was registered with it. For one form
alone, point at the model instead: [screen-from-model](./screen-from-model.md).

A layout is a model too. It extends `HarnessLayoutModel` and fills positions with `@uislot`, both from
`@harness/slots`. It has no template and no logic.

Example: the plugin `providers`.

| Part | File |
|:--|:--|
| Layout | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` |
| Model of the form, also the stored row | `plugins/providers/src/shared/models/CustomProvider.ts` |
| List | `plugins/providers/src/ui/components/list/list.component.ts` |
| What the two share | `plugins/providers/src/ui/services/providers.service.ts` |
| Handler of the form | `plugins/providers/src/ui/handlers/form.handler.ts` |
| Entry of the screen | `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`, key `providers` |

## 1. The layout

```ts
@uilayout("ngx-decaf-section", true, 1, { body: "blank" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCrudFieldComponent,
    DcfHarnessSettingsFormComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessProvidersListComponent,
    DcfHarnessProvidersModelsComponent,
  ];

  constructor(args: ModelArg<ProvidersLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfRendererComponent, "main", PROVIDER_FORM)
  override main!: string;

  @uislot(DcfHarnessProvidersListComponent, "main")
  override bottom!: string;
}
```

The second argument is `"main"` in both. `main` is the body, drawn in the order of the properties. The slots
`top`, `right`, `bottom` and `footer` are regions of the whole application, filled only by a routed page: a part
of a section declared there does not show in the section.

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

- **The form** here is the model `CustomProvider` given to the renderer with
  `tag: "ngx-decaf-harness-settings-form"`, as `main.component.html` does: one settings row per field, no
  `@uilayout` grid. Its fields are declared `ngx-decaf-harness-settings-item`
  ([persistence](../../harness-plugin/references/persistence.md)). A field that does not fit the control column
  takes `fullWidth: true`.
- **The handler** is optional. This form has one because it corrects the address before saving and fills itself
  to edit a row; a form that does neither needs none. It extends `NgxEventHandler`: skill
  `decaf-angular-renderer`, `references/handler-driven-state.md`.
- **The other part** can be the same model in read mode, or a component of ours when each row has its own
  actions. Here it is a component (test, edit, remove, set default) built with
  `ngx-decaf-harness-settings-section` and `-item`, with the library buttons as they are.
- **What they share**, the row in edit and the list to refresh, lives in one service of the plugin.
- **A field the library does not draw** can be a component named by `@uielement` in that field
  (`plugins/providers/src/ui/components/models`), with a ticket for the library.
- **A rule about the data** is one function in `src/shared`, used by the screen and by the server
  (`plugins/providers/src/shared/address.ts`).
