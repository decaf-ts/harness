---
components:
  - selector: ngx-decaf-offcanvas
    intent: Side panel that slides over or pushes the page for filters, details or a short form.
    triggers: [painel lateral, gaveta lateral, painel deslizante, side panel, slide-over panel]
    notFor:
      - when: a blocking dialog that must not close on an outside click
        use: ngx-decaf-modal
      - when: the navigation drawer driven by the routes
        use: ngx-decaf-imenu
      - when: a temporary notification
        use: ngx-decaf-toast
---

# offcanvas

## Example

```html
<button type="button" (click)="open.set(true)">Filtros</button>

<ngx-decaf-offcanvas
  [isOpen]="open()"
  (isOpenChange)="open.set($event)"
  side="right"
  title="Filtros"
  [overlay]="true"
  [escClose]="true"
  (closeEvent)="onClosed()"
>
  <p>Conteúdo do painel</p>
</ngx-decaf-offcanvas>
```

For `mode="push"` place the component as a flex sibling of the content; it animates its own width in flow and never renders the mask.

## Common mistakes

- A one-way `[isOpen]` binding leaves the host stuck on `true` when the panel closes itself; use `[(isOpen)]` or call `open()`/`toggle()`.
- `mode="push"` ignores `overlay` and `bgClose`; it is part of the layout, so outside clicks never close it.
- `fullscreen` only applies to `slide`/`none`; `push` stays in flow.
- Outside close is confirmed on `click` (armed on `pointerdown`), so a drag or a lone `pointerup` never closes the panel.
- The panel shadow is state-driven; do not move it into the `panel` base slot.
- `maxHeight` and `offsetTop` (CSS lengths) cap and shift the panel; the body scrolls and the header/footer stay visible. Both are ignored while `fullscreen` is on. `offsetTop` moves the top edge down and caps the height at `calc(100% - offsetTop)`, so the bottom never overflows.

## Accessibility

**Built in:** `role="dialog"`, `aria-modal` only with `overlay`, `aria-labelledby` from `title` or a translated `aria-label`; closed panel is `inert` and `aria-hidden`; focus moves into the panel on open and restores conditionally; Tab is contained with `overlay`; Escape closes unless an inner control called `preventDefault`; the close button has a translated `aria-label`.
**You must provide:** a meaningful `title` or header content, the panel body, and `escClose`/`bgClose` values suitable for the flow (disable for modal-like flows).

## API

<!-- api:start -->
### `ngx-decaf-offcanvas`

Class `DcfOffcanvasComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `bgClose` | `boolean` | `true` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `closeButton` | `OffcanvasCloseVariant` | `'icon'` | no |
| `closeButtonProps` | `IOffcanvasCloseButtonProps` | — | no |
| `col` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `escClose` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `fullscreen` | `boolean` | `false` | no |
| `globals` | `KeyValue \| undefined` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `isOpen` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `maxHeight` | `string \| undefined` | — | no |
| `mode` | `OffcanvasMode` | `'slide'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `'OffcanvasComponent'` | no |
| `offsetTop` | `string \| undefined` | — | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `overlay` | `boolean` | `false` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `side` | `OffcanvasSide` | `'right'` | no |
| `subType` | `string \| undefined` | — | no |
| `tag` | `string \| undefined` | — | no |
| `theme` | `Partial<IOffcanvasTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |
| `width` | `string` | `'290px'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `closeEvent` | `void` |
| `eventsChange` | `CallbackRegistry` |
| `globalsChange` | `KeyValue \| undefined` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `isOpenChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `openEvent` | `void` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |
| `willCloseEvent` | `void` |
| `willOpenEvent` | `void` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/offcanvas/README.md).
