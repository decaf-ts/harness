# Component map and recipes (consumer side)

Check every input in the installed `.d.ts` and the component README (`node_modules/@decaf-ts/for-angular/lib/components/<name>/README.md`) before binding it. Full copy-paste templates: page model [`page-model-template.md`](../../decaf-angular-pages/references/page-model-template.md), Ionic page [`template.md`](../../decaf-angular-pages/references/template.md), models and forms [`model-decorators.md`](../../decaf-angular-renderer/references/model-decorators.md), routes [`route-declaration-variants.md`](../../decaf-angular-pages/references/route-declaration-variants.md#writing-a-route-in-approutests).

## Need X, use Y

| Need | Use |
| --- | --- |
| Entity screen (list + create/read/update/delete) | Model with `@uilistmodel('ngx-decaf-list-item', ...)`, `@uilistprop('title' / 'description' / 'uid')`, `@uielement('ngx-decaf-crud-field', ...)` fields, plus one `@uipage` with a lazy `model` loader; CRUD children expand under it |
| Form screen | `@uimodel('ngx-decaf-crud-form', { buttons })` fields model + `@uihandlers({ <event>: Handler })`; route with `isCrud: false` |
| Form with no list mode | `@uimodel` without `@uilistmodel`: resolves to CREATE, standard submit persists |
| Stepped form (wizard) | `ngx-decaf-crud-wizard` (`@uisteppedmodel`): `pageEvent`, page gate via `handlers: { pageChange }`, projected `[wizardActions]`, `theme`, `locale`. Extend it, never copy it — table in `decaf-angular-overrides` |
| Composed screen (blocks, columns, header row) | Root `@uilayout('ngx-decaf-layout', cols, rows, props)` with `@uichild(Model.name, '<tag>', props)` children and `@uilayoutprop(col, row)` |
| Existing component as a whole page | Bare `@uimodel('<tag>', { ...inputs })` model, route with `isCrud: false` and `title` |
| Custom page component | `loadComponent: () => import(...)` on the route; the class may extend `DcfPageDirective<M>` |
| Page without card padding | route `page: { fullscreen: true }`; other page keys: `card` (card size), `size` (container width), `className` |
| Section heading | `ngx-decaf-card-title` (`ariaLevel`, `content`, `translatable`, `className`), never a raw `h2`/`h3` |
| Subtitle | `ngx-decaf-card-description` (`content`, `translatable`) | |
| Surface / box | `ngx-decaf-card` (`title`, `description`, `size`, `className`); never a hand-made bordered box |
| Button | `ngx-decaf-button` (`color`, `fill`, `size`, `startIcon`, `endIcon`, `label`, `ariaLabel`); icon-only needs `ariaLabel` (translated) | |
| Status chip | `ngx-decaf-badge` (`content`, `color`, `fill`, `startIcon`) | |
| Long list of variable-height rows (hundreds or thousands) | `*dcfVirtualFor` (`let row of rows(); key: keyOf; estimate: n \| fn; overscan: px; scroller: el`), a structural directive with no CDK dependency; rows keep their own template and measured heights by key, and `scrollTo(key)` reveals a row. Details: `src/lib/directives/virtual-for/README.md` |
| List fed by a handler | `ngx-decaf-list` with `customSource: true` (or `source`), `type: 'infinite' |
| Empty state | list `empty` input, or `ngx-decaf-empty-state` | |
| Single field outside a model form | `ngx-decaf-crud-field` (`type`: text, number, date, datetime-local, select, textarea, checkbox, radio, ...) | |
| Folder path field with chooser or folder tree | `ngx-decaf-folder-input` (`handlers`: `listFolders` tree, `createFolder`, `pickFolder` chooser — browser chooser by default; `rootPath` bounds the tree on screen only) | |
| Toggle switch | crud-field `type: 'checkbox'`, `switcher: true`; standalone: `ngx-decaf-checkbox [switcher]="true"` and listen to `(changeEvent)` (`{ value: 'true' |
| Conditional fields | `@uion({ [ComponentEventNames.Change]: () => Handler })` on the driver field; the handler finds siblings with `component.findComponent(name)`, sets `visibility.set({ hidden })` and disables the hidden control (a disabled control is not submitted) |
| Static hide / show by operation | `@hideOn`, `@hideFor`, `@hidden`, `@showFor`, `@renderIf`; `includeHidden: true` keeps a hidden field submitted |
| Disable submit while busy | the crud-form `disabledRegistry` model (`{ submit?, secondary? }`); a disabled submit never runs |
| View switcher | `ngx-decaf-tab` (`items`, `[(activeIndex)]`, `mode`: `default` / `toggle` / `button`, `tabChangeEvent`) | |
| Dialog | `getNgxModalComponent({ tag, title, globals }, ionicModalOptions, getDbAdapterEnvInjector())`; it presents itself; read the result with `await modal.onDidDismiss()` |
| Dialog frame around content the caller owns (no model) | `ngx-decaf-dialog` with `[(open)]`; top layer, stackable, resizable. Details: `src/lib/components/dialog/README.md` |
| Yes/no confirmation | `presentModalConfirm(props, role?, injector?)` |
| Toast | `getNgxToast().success(msg)` / `.error` / `.warn` / `.inform` / `.show`; `create(options)` presents itself, do not call `present()` again |
| Route and element access | `@uiguard`, `@uicanactivate`..., `*visibleWhen` |
| Menu footer | items with `menu.footer: true`, or a component through `provideDecafMenu({ footer })` |
| Tooltip on hover or focus | `[ngx-decaf-tooltip]` on the host (`{ text, position, color, announce }`); opens on hover and keyboard focus, Escape dismisses; `announce: false` on cells and wrappers that already carry a name. Details: `src/lib/directives/tooltip/README.md` |
| Runtime model builder | `DcfModelBuilderComponent` (`ngx-decaf-model-builder`) from `@decaf-ts/for-angular/builders` (install the `gridstack` optional peer); a lazy route model lists it in `static ngxProviders`; the graph host registers it through `{ provide: GRAPH_MODEL_BUILDER_COMPONENT, useValue: DcfModelBuilderComponent }`. `[definition]` reloads a saved definition and `[structuredOutputMode]="true"` makes the build emit the whole editor state, not only `{ model }`. See `decaf-angular-renderer` and `src/builders/model/README.md` |
| Code or formula editor | `ngx-decaf-code-editor` (`[(code)]`, `mode`) from `@decaf-ts/for-angular/code-editor`; the graph nodes use it only when registered through `{ provide: GRAPH_CODE_EDITOR_COMPONENT, useValue: DcfCodeEditorComponent }` |
| Chart or curve editor | `/charts`: `ngx-decaf-*-chart` (ECharts), `ngx-decaf-apex-*-chart` (ApexCharts), `ngx-decaf-curve-editor`; `echarts` and `apexcharts` are optional peers loaded on demand, so install only the one the app uses |
| Calendar, camera, scanner, kanban, ... | the secondary entry point component (`@decaf-ts/for-angular/<entry>`), registered as below |

## Recipes

**Route.** One `@uipage` field per route on a `@uiroutes()` class passed to `provideDecafRoutes`. Prefer a lazy
loader: `model: () => import('./models/XModel').then((m) => m.XModel)`. A loader's decoration is unreadable at
declaration, so a form-only or component model needs `isCrud: false` (or an `operation`). `menu: { label, icon }`
and `title` are i18n keys. The default page applies list defaults `type: 'infinite'` and `createButton: true`;
override them per route with `list: { props: { ... } }`. Full matrix: `decaf-angular-pages/references/route-declaration-variants.md`
and `route-views-and-handlers.md`.

**Handler.** Behaviour lives in an `NgxEventHandler` subclass, not in a component. `handle(event, data, instance)`
answers the event key it is mapped to in `@uihandlers` (or a route `handlers` key, which wins per key). A handler
mapped to `submit` owns persistence and must call `this.submit(event)`; one that only prepares persists nothing.
Load-time work goes in `@uionrender(() => Handler)` (runs once per node, not on Ionic page re-entry). Handler state
shared with a component is a static field or signal on the handler class (`decaf-angular-renderer/references/handler-driven-state.md`).

**Form.** The crud-form submit event key is `action` when set, else `login` when that handler exists, else the
only handler key, else `submit`. An explicit
`action` is also the button label as written (not translated), so keep the same string in `action`,
`@uihandlers` and `buttons`. Submitted `date` fields arrive as `Date` objects (see gaps).

**Registration.** A tag rendered by string (`@uielement('app-x')`, `item: { tag }`, a modal opened by `tag`) needs
its component module evaluated once, which runs its `@Dynamic()`:

- Main entry (`@decaf-ts/for-angular`) components are registered by importing the package. Never list them.
- App components and secondary-entry components: list the class once, in the `static ngxProviders` of the route's
  root model that renders it (`static ngxProviders = [AppXComponent];`). The engine never reads the property; the
  reference keeps the import alive. Drop it and TypeScript drops the import: `No Component registered under <tag>`.
- Never twice: not in `app.config.ts` and a model, not in two models of one route, not when another listed
  component already imports it. Static template children go in the host's `imports`, not in `ngxProviders`.
- Eager form (`model: XModel`) adds `providers: [...XModel.ngxProviders]` on the route; a lazy loader lists nothing.

**Callbacks.** The receiving component calls the function without your component as `this`
(`ngx-decaf-alert` runs `button.handler()`, lists run `mapper` / `valueParserFn`). Pass `fn.bind(this)` or an arrow
property, never a bare method.

**Events from app components.** An app component rendered by the engine reaches handlers through its outputs; the
output key is the event name.

**Projected regions.** Components that take consumer content into a fixed layout expose named regions as attribute
selectors (`menuHeader`, `menuMain`, `menuFooter`, shell `main`, wizard `wizardActions`): put the bare attribute on the
element you want rendered (`<button type="button" wizardActions>`), as a direct child of the component, and the element
itself is placed — no wrapper. Through `ngx-decaf-renderer` the content goes to the first region of the component. Each component
README lists its regions and where they render; a region behind an `@if` that is off follows Angular content fallback
(the shell `main` never brings its outlet back; the menu `menuMain` brings the list back), so check the README before
conditioning one.
