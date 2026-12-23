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
| Left position: the providers | `plugins/providers/src/ui/components/list/list.component.ts` |
| Header and notices of the right position | `plugins/providers/src/ui/components/pane/pane.component.ts` |
| Models and their window | `plugins/providers/src/ui/components/models/models.component.ts` |
| State and saves | `plugins/providers/src/ui/services/providers.service.ts` |
| Handler of the form | `plugins/providers/src/ui/handlers/form.handler.ts` |
| Entry of the screen | `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`, key `providers` |

## 1. The layout

```ts
@uilayout("ngx-decaf-section", 4)
@model()
export class ProvidersCardModel extends Model {
  @uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })
  providers!: string;                      // first column

  @uichild(ProviderDetailModel.name, "ngx-decaf-section")
  @uilayoutprop(3)
  detail!: string;                         // the other three
}

@uilayout("ngx-decaf-section", 1, 1, { body: "blank" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  static readonly ownCard = true;          // the section draws its own title and frame
  static ngxProviders = [/* every component drawn by name */];

  @uichild(ProvidersHeadingModel.name, "ngx-decaf-section", { flexMode: true })
  heading?: ProvidersHeadingModel;         // title, text and buttons: library components, no component of ours

  @uichild(ProvidersCardModel.name, "ngx-decaf-section", { framed: true })
  card?: ProvidersCardModel;
}
```

The second argument of `@uislot` is `"main"`: the body. The slots `top`, `right`, `bottom` and `footer` are
regions of the whole application, filled only by a routed page.

Two traps of the engine, both seen here:

- A renderer that draws a model (`@uislot(DcfRendererComponent, "main", { model })`) goes alone in its own
  section: the parts declared after it in the same layout are drawn a second time, outside it.
- A slot declared on a subclass of `HarnessLayoutModel` can show in its other subclasses: the inner models
  extend `Model`.

`ownCard` is only for a section whose title or buttons sit outside its frame; the others leave it out.

It lives in `src/ui/layout/` of the plugin and is exported from `src/ui/public-api.ts`.

## 2. The entry

The plugin declares the section and the application reads it, as for a model form. A layout draws
components, so its class is imported when the section opens.

```ts
// plugins/<id>/src/ui/panels.ts, exported by ui/shell.ts
@panel({ id: "providers.settings", pluginId: "providers", slot: "sidebar.settings", title: "settings.menu.providers" })
export class ProvidersSettingsPanel {
  static readonly layout = () => import("./layout/ProvidersLayoutModel").then((m) => m.ProvidersLayoutModel);
}

// src/frontend/src/app/pages/settings/plugin-settings.registry.ts
const PROVIDERS_PANEL = getPluginContributions(ProvidersSettingsPanel, "panel")[0];
const PROVIDERS_ENTRY: PluginSettingsEntry = {
  key: PROVIDERS_PANEL.pluginId!,
  plugin: PROVIDERS_PANEL.pluginId,
  label: PROVIDERS_PANEL.title!,
  component: DcfRendererComponent,
  load: async () => ({ model: new (await ProvidersSettingsPanel.layout())() }),
};
```

No page class and no page file in `src/frontend`.

## 3. The parts

- **The form** is the model `CustomProvider` given to `ngx-decaf-renderer`: `ngx-decaf-crud-form` with
  `ngx-decaf-crud-field`, label over the field. A field the form does not draw has no `@uielement`.
- **A form without a save button** hides the buttons with the globals `theme: { buttonsGrid: "hidden" }` and
  `buttons: { clear: false }`, and saves on the native `change` of its element and on submit (Enter). See
  `handlers/form.handler.ts`, `attach` and `commitForm` of the service.
- **Saving** goes through `DcfHarnessSettingsSaveQueueService` of `@decaf-ts/harness-core/ui`: one request
  at a time per key, the newest values last. Never a second queue.
- **A window with a form** is the harness modal with another model given to the renderer
  (`CustomProviderModel`); never a form inside the form. Row titles of `@uilayout` give it its headings.
- **The handler** extends `NgxEventHandler`: skill `decaf-angular-renderer`,
  `references/handler-driven-state.md`.
- **What the parts share** lives in one service of the plugin.
- **A rule about the data** is one function in `src/shared`, used by the screen and by the server
  (`plugins/providers/src/shared/address.ts`).
