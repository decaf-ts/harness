---
name: decaf-angular-overrides
description: How an app changes the default behavior of @decaf-ts/for-angular without editing the library - the override points, cheapest first - theme input (per-slot class overrides merged with mergeTheme), function inputs (menu filter/build/refresh handlers, mapper and valueParserFn, optionsMapper, filterOptionsMapper, newRowFactory, previewHandler, propsMapperFn), model and route handlers (@uihandlers, @uion*, route handlers), and class extension swapped in by input or provider (NgxTransactionHandler via transactionHandler input or provideDecafModelTransactionHandler, NgxEventHandler subclasses, DcfGuard, pageComponent). Use when the user says "sobrescrever", "override", "customizar o comportamento", "trocar o comportamento padrão", "estender a classe", "transaction handler", "theme override", "mudar a classe de um slot", "handler customizado", or a library component almost fits but one behavior must differ. Do NOT use for bootstrap providers and environment (decaf-angular-providers), for changing the library source itself (decaf-angular-component), or for plain styling with tokens (decaf-angular-styling).
---

# decaf-angular-overrides

The library is closed for edits from the consumer (`decaf-angular` hard limits). Every default it ships has an
override point. Pick the CHEAPEST one that does the job; go down the ladder only when the one above cannot.

| # | Override point | Scope | Use when |
| --- | --- | --- | --- |
| 1 | `theme` input | one component instance | a slot needs other classes (spacing, color, layout) |
| 2 | Function inputs | one component instance or app-wide via provider | a component's decision (filter, map, format, new row) must differ |
| 3 | Handlers (`@uihandlers`, `@uion*`, route `handlers`) | one model or route | an event, click, render or transaction hook must run app code |
| 4 | Class extension + swap (`extends` + input/provider) | app-wide or one directive | a whole pipeline step must differ (persistence, read, outcome, guard) |

Before choosing, read the component's `README.md` (`decaf-angular` → "Every component has a README"): it lists
the inputs that exist. An input that is not in the README or the `.d.ts` does not exist.

## 1. `theme` — per-slot classes

Every component with a `theme.ts` exposes `theme = input<Partial<I<X>Theme>>()`. The component renders
`resolvedTheme()`, which is `mergeTheme(default, theme())`:

- a scalar slot REPLACES the default class string;
- an object slot (a map keyed by variant/size) merges ONE level: keys you pass replace, others stay.

```html
<ngx-decaf-card [theme]="{ bodyContent: 'p-2 space-y-2' }" />
<ngx-decaf-button [theme]="{ size: { small: 'h-8 px-2 text-xs' } }" />  <!-- only `small` changes -->
```

```ts
@uielement('ngx-decaf-card', { theme: { bodyContent: 'p-2 space-y-2' } })   // same through a model
```

The merge is one level deep: in a map of maps (the button `color` slot is keyed by fill, then by color), the
second level is replaced whole, so pass the full inner map.

Replacing a slot drops its defaults: copy the default string from the component's `theme.ts` and edit it. Colors
come from tokens (`decaf-angular-styling`), never raw hex.

## 2. Function inputs

| Input | Component | Signature / effect |
| --- | --- | --- |
| `filterHandler`, `buildHandler`, `refreshHandler` | `ngx-decaf-menu` (also `provideDecafMenu({ handlers })`, `ShellMenu.filterHandler`) | `filter(route) => boolean \| Promise<boolean>` hides items; `build(routes)` replaces the item list; `refresh(refresh) => unsubscribe` re-runs on session change |
| `mapper` (+ entry `valueParserFn`) | list, table, any `DcfBaseDirective` | `{ prop: { sequence, valueParserFn?(component, prop, value, record) } }` replaces the `@uitablecol` / `@uilistprop` derivation |
| `filterOptionsMapper` | `ngx-decaf-table` | `(item) => SelectOption` for the filter select |
| `optionsMapper` | `ngx-decaf-crud-field` | key map or `(option) => InputOption` for select/radio options |
| `newRowFactory` | `ngx-decaf-editable-table` | builds the record a new row starts with |
| `previewHandler` | `ngx-decaf-file-upload` | builds the preview of a selected file |
| `propsMapperFn` | any `DcfBaseDirective` | `{ prop: (instance) => value }` evaluated ONCE at init; skips `input()` signals; not a subscription |

A function that reads `this` must be bound (or an arrow closing over what it needs). Handlers given through a
provider run outside an injection context: close over services with a `useFactory` provider
(`decaf-angular-providers`).

## 3. Handlers

Owned by the renderer and page skills; the short map:

- `@uihandlers({ [ComponentEventNames.Submit]: H, [TransactionHooks.BeforeCreate]: H, render: H })` on the model;
  a class handler contributes the member named like the key, else `handle`.
- `@uionclick(() => H)` REPLACES the component's `handleClick`; `@uionrender(() => H)` runs `render` when the node
  is created. One `@uion*` per property.
- Route `handlers: { ... }` merge after the model's `@uihandlers` and win per key.
- Recipes: `decaf-angular-pages` (`model-template.md` §5, `modal-template.md` §5),
  `decaf-angular-renderer` (`references/handler-driven-state.md`).
- A handler key that repeats an output name is also picked up by the engine's node-event dispatch
  (the emitted output key finds the callback in the node registries, runs bound to the node and
  consumes the emission). When the component also calls that key itself, it runs twice with different
  signatures. Use a key that is not an output name.
- Handler classes are resolved by the engine only (model, route, `ngx-decaf-renderer [handlers]`). In a component
  placed in your own template, `[handlers]` takes plain functions.
- **A handler that may hold the flow** answers a question of the component (wizard `pageChange`): only `false`, a
  rejection or a synchronous throw holds; anything else, `undefined` included, goes on. The component waits for a
  promise, blocks its own controls and only logs an error, so the handler shows the message and does not await it.
  It can run again for the same step: save with an upsert. Outputs (`pageEvent`) only inform; they hold nothing.

### Extending `ngx-decaf-crud-wizard` without copying it

The wizard is the reference for extending a library component by API; its README holds the full
contract. No fork, no subclass:

| Need | Use |
| --- | --- |
| Follow the flow | `(pageEvent)` — `{ page, total, data, completed, direction }`: `completed: true` for a valid page completed by Next (before any move), `completed: false` for the page shown after Next or Back. `submitEvent` keeps its merged flat payload |
| Hold a page (async gate) | `handlers: { pageChange: (event) => boolean \| void \| Promise<boolean \| void> }` (`CRUD_WIZARD_PAGE_CHANGE_HANDLER`), template `[handlers]`, `@uihandlers` or route `handlers`. Only `false`, a rejection or a sync throw holds the page; a pending promise puts the wizard in its busy state; a sync answer keeps the move synchronous |
| Extra actions in the button row | direct children marked `wizardActions`, projected between Back and Next (paginated mode only, no wrapper). Wizard rendered from a model: the content of `ngx-decaf-renderer`, attribute not needed. Ready block in the library repository: `skills/decaf-angular-ui/blocks/wizard-with-save-gate` |
| Labels and look | `locale` translation prefix (`.previous`, `.next`, `.submit`, `.cancel`, `.saving`) and the `theme` input |

## 4. Class extension + swap

### `NgxTransactionHandler` — the model/repository pipeline

The model directive (forms, CRUD pages, the renderer's CRUD path) delegates submit and read to an
`NgxTransactionHandler`. Resolution, first wins:

1. the directive's `transactionHandler` input (an INSTANCE, for one form);
2. the class given to `provideDecafModelTransactionHandler(Class)` (one instance per directive, the directive is
   its `host`);
3. the built-in `NgxTransactionHandler`.

```ts
export class AppTransactionHandler<M extends Model> extends NgxTransactionHandler<M> {
  override async finish(outcome: IDcfTransactionFinishContext<M>): Promise<IModelComponentSubmitEvent<M>> {
    const result = await super.finish(outcome);      // keep messages, redirect, modal notification
    if (!result.success) getLogger(this).warn(`save failed: ${result.message}`);
    return result;
  }
}
// app.config.ts
provideDecafModelTransactionHandler(AppTransactionHandler),
```

Override the NARROWEST step and call `super` unless you replace the step on purpose:

| Step | Override to change |
| --- | --- |
| `finish(outcome)` | feedback after save: toast, redirect, modal notification, error mapping |
| `beforeCreate` / `beforeUpdate` / `afterCreate` / `afterUpdate` | data before/after persistence app-wide (per model, prefer `@uihandlers` hooks) |
| `create` / `update` / `delete` | how a record is persisted (another API, batch, soft delete) |
| `read(uid, ctx)` | how a record is loaded |
| `getTransactionContext(...)` | which repository and data a submit uses |
| `process(event, redirect, ctx)` | the whole submit. Last resort: you own every step above |

Keep the `protected readonly host` constructor parameter: the provider's type constraint depends on it.

### Other extensible classes

| Class | Swap in by | Notes |
| --- | --- | --- |
| `NgxEventHandler` | `@uihandlers`, `@uion*`, route `handlers` | members are called bound to the rendered component |
| `DcfGuard` | `@uicanactivate(AppGuard)` (and the other slot decorators) | optional; a function or any class with the slot's method works too (`decaf-angular-route-access`) |
| `DcfPageComponent` | `provideDecafRoutes(routes, { pageComponent: () => import(...) })`, or route `loadComponent` | page chrome the default page cannot render |

## 5. Sizing tokens (CSS)

- Control size: set `--dcf-control-height` on `:root` or any container; the subtree resizes, including sub-elements (checkbox box, chevrons, clear buttons, close buttons) that derive as fractions of it. Touch minimums are floors over it.
- Font size: set `--dcf-font-size` on `:root` only; `--text-xs`..`--text-xl` re-derive. A consumer `@theme` override of `--text-*` loses to the library's unlayered `:root` values; a scoped font change must set `--text-*` on that scope.
- Repeat `@media (pointer: coarse)` in the override, or the touch size (42px / 16px; the 42px is the `--dcf-size-touch` token, override that one token to move every touch size, never redefine it per library) is lost.
- Side menu colours: `--dcf-menu-background`, `--dcf-menu-text`, `--dcf-menu-hover`, `--dcf-menu-active` on `:root` or any ancestor (read where used). Widths: `--dcf-sidebar-width-expanded` (240px open), `--dcf-sidebar-width` (48px rail, imenu) and `--dcf-sidebar-width-mobile` (288px drawer, imenu) on `:root` or above the split pane, because the page margin and the Ion menu `--width` read them; the plain `ngx-decaf-menu` keeps its 90px rail. Details: `decaf-angular-styling/references/menu-theming.md`. Shell inset mode (`ShellModel.inset`): `--dcf-shell-inset-gap` (0.5rem), `--dcf-shell-inset-radius` (0.5rem) and `--dcf-shell-inset-frame-color` (light gray-50, dark gray-950) on `:root` or above the split pane; `--dcf-menu-background` still wins for the menu.

## Rules

- Never edit `node_modules/@decaf-ts/for-angular` or a vendored build. A missing override point is a library gap:
  smallest workaround in the app, a comment naming the gap, a ticket (`decaf-angular` → `references/library-gaps.md`).
- An override that copies library code wholesale is a smell: prefer the narrower point, or ask for a new input.
- After an override, open the screen and exercise the changed path (save, filter, click): a unit spec does not
  prove the engine wired it.
