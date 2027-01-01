---
components:
  - selector: ngx-decaf-modal
    intent: Dialog overlay that presents a rendered model, a tagged component or inline content over the page.
    triggers: [janela de diálogo, diálogo modal, dialog overlay, popup dialog]
    notFor:
      - when: a non-blocking side panel is needed
        use: ngx-decaf-offcanvas
      - when: a simple destructive confirmation is needed
        use: ngx-decaf-modal-confirm
      - when: a persistent message stays in the page flow
        use: ngx-decaf-alert
      - when: the caller only needs a dialog frame around its own template content
        use: ngx-decaf-dialog
  - selector: ngx-decaf-modal-confirm
    intent: Confirmation dialog with a translated CRUD message, optional confirmation code and confirm/cancel buttons.
    triggers: [confirmar exclusão, diálogo de confirmação, confirm action dialog, delete confirmation]
    notFor:
      - when: custom content or a form should be shown
        use: ngx-decaf-modal
      - when: only an inline notice is needed
        use: ngx-decaf-alert
      - when: a temporary notification is enough
        use: ngx-decaf-toast
---

# modal

## Example

```html
<ngx-decaf-modal
  [(isOpen)]="show"
  title="Detalhes do pedido"
  [model]="record"
  (willDismissEvent)="onDismissed($event)"
/>
```

A confirmation is opened from code, because `ngx-decaf-modal-confirm` has no overlay of its own:

```ts
const modal = await presentModalConfirm(
  { role: OperationKeys.DELETE, data: { uid: record.id, item: record.name, pk: 'id' } },
  ActionRoles.confirm,
  this.injector
);
const { role } = await modal.onDidDismiss();
if (role === ActionRoles.confirm) await this.remove(record.id);
```

## Common mistakes

- `ngx-decaf-modal-confirm` written directly in a template renders inline: its buttons close nothing and no dismiss event reaches the caller. Open it with `presentModalConfirm`.
- The overlay is controlled by `isOpen`; calling Ionic `dismiss()` directly is ignored while `[isOpen]` is true. Flip the model (or use `cancel()`/`confirm()`).
- When both `model` and `tag` are set, `model` wins and the tag is ignored.
- Field events (`focusEvent`, `blurEvent`, `inputEvent`, `changeEvent`, `clickEvent`, `codeChangeEvent`) never dismiss the modal; other data-less events cancel it.
- `inlineContent` strings are sanitized and `HTMLElement` content is images-only; only caller-marked `SafeHtml` renders verbatim.
- A submit handler owns persistence and must call `this.submit(event)`; the final outcome confirms or cancels the modal.
- `getNgxInlineModal` prepares but never presents; use the presentation helper when needed.

## Accessibility

**Built in:** panel has `role="dialog"` and `aria-modal`, `aria-labelledby` pointing at the title; translated close and expand `aria-label`s; confirm-code input is linked to its message through `aria-describedby`; Ionic `ion-modal` manages the overlay focus trap and teardown.
**You must provide:** a translated `title` (or content that names the dialog), readable message/button content, and focusable controls inside the rendered content.

## API

<!-- api:start -->
### `ngx-decaf-modal`

Class `DcfModalComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blank` | `boolean` | `false` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `breakpoint` | `UIMediaBreakPointsType \| string \| undefined` | `UIMediaBreakPoints.MEDIUM` | no |
| `cardBody` | `'default' \| 'small' \| 'blank'` | `'default'` | no |
| `cardType` | `'clear' \| 'shadow'` | `'clear'` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `UIModelMetadata[] \| IComponentProperties[] \| FieldDefinition[] \| KeyValue[] \| undefined` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `cols` | `number \| string[]` | `1` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `expandable` | `boolean` | `false` | no |
| `fullscreen` | `boolean` | `false` | no |
| `globals` | `KeyValue \| undefined` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `headerBackground` | `Color` | `'transparent'` | no |
| `headerTransparent` | `boolean` | `false` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inlineContent` | `string \| HTMLElement \| SafeHtml \| undefined` | — | no |
| `inlineContentPosition` | `'top' \| 'bottom'` | `'bottom'` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `isOpen` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `lightBox` | `boolean` | `false` | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `'ModalComponent'` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `options` | `Partial<ModalOptions> \| undefined` | — | no |
| `page` | `number` | `1` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormParent \| undefined` | `undefined` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| KeyValue[] \| string[]` | `1` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showCloseButton` | `boolean` | `true` | no |
| `showHeader` | `boolean` | `true` | no |
| `subType` | `string \| undefined` | — | no |
| `tag` | `string \| undefined` | — | no |
| `theme` | `Partial<IModalTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `globalsChange` | `KeyValue \| undefined` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `inlineContentChange` | `string \| HTMLElement \| SafeHtml \| undefined` |
| `isDarkModeChange` | `boolean` |
| `isOpenChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `optionsChange` | `Partial<ModalOptions> \| undefined` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |
| `willDismissEvent` | `OverlayEventDetail` |

### `ngx-decaf-modal-confirm`

Class `DcfModalConfirmComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `alert` | `boolean` | `false` | no |
| `baseClassName` | `string` | `''` | no |
| `blank` | `boolean` | `false` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `breakpoint` | `UIMediaBreakPointsType \| string \| undefined` | `UIMediaBreakPoints.MEDIUM` | no |
| `buttonColor` | `ElementColor \| undefined` | — | no |
| `cardBody` | `'default' \| 'small' \| 'blank'` | `'default'` | no |
| `cardType` | `'clear' \| 'shadow'` | `'clear'` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `UIModelMetadata[] \| IComponentProperties[] \| FieldDefinition[] \| KeyValue[] \| undefined` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `cols` | `number \| string[]` | `1` | no |
| `data` | `KeyValue \| undefined` | — | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `expandable` | `boolean` | `false` | no |
| `fullscreen` | `boolean` | `false` | no |
| `globals` | `KeyValue \| undefined` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `headerBackground` | `Color` | `'transparent'` | no |
| `headerTransparent` | `boolean` | `false` | no |
| `icon` | `string \| undefined` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inlineContent` | `string \| HTMLElement \| SafeHtml \| undefined` | — | no |
| `inlineContentPosition` | `'top' \| 'bottom'` | `'bottom'` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `isOpen` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `lightBox` | `boolean` | `false` | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `message` | `string \| undefined` | — | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `'ModalComponent'` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `options` | `Partial<ModalOptions> \| undefined` | — | no |
| `page` | `number` | `1` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormParent \| undefined` | `undefined` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `requireConfirmCode` | `boolean` | `false` | no |
| `role` | `CrudOperations \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| KeyValue[] \| string[]` | `1` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showCancelButton` | `boolean` | `true` | no |
| `showCloseButton` | `boolean` | `true` | no |
| `showConfirmButton` | `boolean` | `true` | no |
| `showHeader` | `boolean` | `true` | no |
| `subType` | `string \| undefined` | — | no |
| `tag` | `string \| undefined` | — | no |
| `theme` | `Partial<IModalTheme & IModalConfirmTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `globalsChange` | `KeyValue \| undefined` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `inlineContentChange` | `string \| HTMLElement \| SafeHtml \| undefined` |
| `isDarkModeChange` | `boolean` |
| `isOpenChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `messageChange` | `string \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `optionsChange` | `Partial<ModalOptions> \| undefined` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |
| `willDismissEvent` | `OverlayEventDetail` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/modal/README.md).
