---
components:
  - selector: ngx-decaf-alert
    intent: Inline alert banner in the page flow for a persistent status or warning.
    triggers: [aviso na página, faixa de alerta, inline alert banner, status alert]
    notFor:
      - when: the message floats over the page and auto-dismisses
        use: ngx-decaf-toast
      - when: the user must confirm or cancel an action
        use: ngx-decaf-modal-confirm
      - when: there is no data to show
        use: ngx-decaf-empty-state
---

# alert

## Example

```html
<ngx-decaf-alert
  [(visible)]="show"
  header="Atenção"
  message="O armazenamento está quase cheio"
  color="warning"
  [closable]="true"
  (closeEvent)="onClose($event)"
/>
```

## Common mistakes

- This is not a toast: there is no `isOpen`, `duration`, `position`, `present()` or timer. The host owns `visible`.
- `role` is `alert` only for `danger` and `warning`; other colors render `role="status"`.
- The inherited `title` input is unused; the alert renders `header`.
- The component requires a router provider because `DcfBaseDirective` injects `Router`.
- `[translatable]="false"` renders `header` and `message` verbatim.

## Accessibility

**Built in:** assertive `role="alert"` for danger/warning and polite `role="status"` otherwise; close button carries the translated `component.alert.close` label with a visible focus ring; decorative icon is `aria-hidden`.
**You must provide:** meaningful header/message text or translation keys, a constrained width (the host is block and the surface is full width), and readable labels for clickable actions.

## API

<!-- api:start -->
### `ngx-decaf-alert`

Class `DcfAlertComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `animated` | `boolean` | `true` | no |
| `baseClassName` | `string` | `alertTheme.base` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `buttons` | `(IToastButton \| string)[] \| undefined` | `undefined` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `closable` | `boolean` | `true` | no |
| `col` | `string` | `''` | no |
| `color` | `ToastColor \| undefined` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `header` | `string \| undefined` | `undefined` | no |
| `icon` | `string \| undefined` | `undefined` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `layout` | `ToastLayout` | `'baseline'` | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `message` | `string \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IAlertTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |
| `visible` | `boolean` | `true` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `closeEvent` | `IToastEventDetail` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |
| `visibleChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/alert/README.md).
