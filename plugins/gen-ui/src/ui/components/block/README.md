# DcfHarnessGenUiBlockComponent (`ngx-decaf-harness-gen-ui-block`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The block renderer of the gen-ui entry (`plugins/gen-ui/src/ui`, `@decaf-ts/harness-genui/ui`). A block
wraps one repaired `GenuiSpec` in a titled section and renders its `items` as a
`DcfHarnessGenUiNodeComponent` tree at depth 0. It owns the interaction state of that tree
(`GenuiBlockState`): it configures the state from the spec and context, hydrates it once per
`${sessionId}:${blockId}:${specId}` identity from `loadBlockState`, persists every snapshot through
`saveBlockState`, filters password fields through `collectSecretIds`, and forwards actions to the
host `action` output plus `GenuiActionService.relay`. A panel-scoped spec renders the localized
`block.panelFallback` line instead of the tree. The component takes its Tailwind class slots from
`genuiBlockTheme` (`theme.ts`), implements `IDecafComponent`, carries `@Dynamic()` and follows the
media service's dark palette; its stylesheet keeps only the host geometry.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-block
  [spec]="spec"                    <!-- GenuiSpec; required -->
  [context]="context"              <!-- GenuiRenderContext; default EMPTY_GENUI_CONTEXT -->
  [stateKey]="null"                <!-- string | null; default null -->
  [persist]="true"                 <!-- boolean; default true -->
  (action)="onAction($event)"      <!-- GenuiActionRequest -->
  (openLink)="onOpenLink($event)"  <!-- GenuiOpenLinkEvent -->
/>
```

| Member           | Default                 | Contract                                                                          |
| ---------------- | ----------------------- | --------------------------------------------------------------------------------- |
| `spec`           | required                | Input; the repaired `GenuiSpec` (title, optional `panel`/`gap`, `items`).         |
| `context`        | `EMPTY_GENUI_CONTEXT`   | Input; session/block/spec identity used for state scoping and provenance.         |
| `stateKey`       | `null`                  | Input; optional external key hint for persisted state.                            |
| `persist`        | `true`                  | Input; persists the interaction snapshot to `localStorage`.                       |
| `action`         | Output                  | Emits `{ name, payload, blockId, specId }` for every block action.                |
| `openLink`       | Output                  | Emits `{ href, blockId, specId }` for every validated link.                       |
| `state`          | `new GenuiBlockState()` | Public reactive state backing the rendered tree.                                  |
| `t(key)`         | -                       | Localizes a gen-ui chrome key.                                                    |
| `uid`            | Generated               | `IDecafComponent` instance id, `dcf-genui-block-<generated>`.                     |
| `className`      | `''`                    | Caller classes appended to the root slot.                                         |
| `elementClass`   | Computed                | Root slot plus caller classes.                                                    |
| `locale`         | `''`                    | Shared `IDecafComponent` locale model.                                            |
| `refreshing`     | `false`                 | Shared `IDecafComponent` refresh model.                                           |
| `enableDarkMode` | `true`                  | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |
| `docked`         | `false`                 | Input of the block: the host draws the frame and the title.                       |

## Behavior contracts (do not regress)

- `state.configure(spec, context, collectSecretIds(spec))` runs on every spec/context change.
- The state hydrates ONCE per `${sessionId}:${blockId}:${specId}` key, from
  `loadBlockState(context, secretIds)`, only while `persist` is true.
- The save effect skips while `persist` is false or while the context is the empty-context default,
  and otherwise writes `saveBlockState(context, snapshot, secretIds)`.
- `dispatch(name, payload)` emits the request on `action` and calls
  `GenuiActionService.relay({ ...request, sessionId }, state.secretIds())`.
- The title header renders only when `spec.title` is set; a `panel: true` spec renders the
  `block.panelFallback` paragraph and no items; the items container binds the data-driven gap through
  `[ngStyle]="{ gap: (spec().gap ?? 16) + 'px' }"` (not `[style.*]`).
- The template always ends with `<ngx-decaf-harness-gen-ui-action-provenance />`.

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-block` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-block` + `data-slot="root"` | Section root, joined with `className`.      |
| `header`          | `data-slot="header"`  | Optional title header.                  |
| -                 | `data-slot="badge"`   | Localized `panel.badge` label (`ngx-decaf-badge` host).      |
| `title`           | `data-slot="title"`   | `spec.title` heading.                                        |
| `items`           | `data-slot="items"`   | Items container holding the node tree.                       |
| `panelHint`       | `data-slot="panel-hint"` | `block.panelFallback` paragraph.                          |

## Gotchas

- **Keep the root hook and `data-slot` attributes stable.** Specs and consumers select on
  `dcf-genui-block` and the `data-slot` values.
- **The frame and the text colours are the terminal look** (`ui/helpers/terminal-classes.ts`), used by `theme.ts`.
- **A docked block (`docked`) draws no frame and no title**: the panel dock draws them.
- **Secret password fields never persist, submit or reach provenance.** They are collected from the
  spec and forwarded to both state helpers and the relay; do not bypass `collectSecretIds`.
- **The dark palette comes from the media service.** The `IDecafComponent` effect toggles
  `dcf-palette-dark` on the host; the utility `dark:` variants follow it.
- **No `ChangeDetectionStrategy` here.** The component is an existing one and the port policy keeps
  its change detection as delivered.

## Spec

```bash
npm run test:fast -- --include='**/block.component.spec.ts'
```

`block.component.spec.ts` proves the node tree, the visibility/gate/computed/limit behavior,
the action emit and relay, secret filtering in storage and provenance, the title/panel/gap
branches, every theme slot through the DOM, the `IDecafComponent` surface, the dark palette
reaction and the engine registration.
