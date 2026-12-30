---
components:
  - selector: ngx-decaf-empty-state
    intent: Card-backed empty state with icon, title, subtitle and optional action button.
    triggers: [estado vazio, empty state, nenhum resultado, lista vazia, sem dados]
    notFor:
      - when: a loading indicator
        use: ngx-decaf-spinner
      - when: a page-level status banner
        use: ngx-decaf-alert
      - when: a 404 page for an unknown route
        use: ngx-decaf-not-found
---

# empty state

## Example

```html
<ngx-decaf-empty-state
  title="No invoices"
  subtitle="Create your first invoice"
  buttonText="Create"
  buttonLink="/invoices/create"
  (buttonEvent)="onCreate()"
/>
```

## Common mistakes

- While `refreshing()` is true, only an `ion-spinner` renders and the card is withheld.
- Button visibility requires non-empty `buttonText`, a `buttonLink`, or `model` + `route` with CREATE among the granted `operations` (default is READ only).
- The subtitle translation receives `{ '0': searchValue() }` and is bound through `[innerHTML]` after sanitization; keep it developer-controlled.
- Do not pin a fixed height on the action button; its theme slot lets a wrapped label grow.

## Accessibility

**Built in:** The spinner wrapper is a `role="status"` live region with a translated label and `aria-busy` following `refreshing()`; the action is an `ngx-decaf-button`.

**You must provide:** `component.empty_state` translated keys for title/subtitle/button, meaningful text, and the action label when the default fallback is not wanted.

## API

<!-- api:start -->
### `ngx-decaf-empty-state`

Class `DcfEmptyStateComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `buttonLink` | `string \| (() => void) \| undefined` | `undefined` | no |
| `buttonText` | `string` | `''` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `color` | `ElementColor` | `'primary'` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `fill` | `ElementFill` | `'solid'` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `icon` | `string` | `'folder-open'` | no |
| `iconColor` | `ElementColor \| string` | `'medium'` | no |
| `iconSize` | `'large' \| 'small'` | `'large'` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `'EmptyStateComponent'` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `searchValue` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showIcon` | `boolean` | `true` | no |
| `size` | `ButtonSize` | `'default'` | no |
| `subType` | `string \| undefined` | — | no |
| `subtitle` | `string` | `''` | no |
| `subtitleColor` | `ElementColor \| string` | `''` | no |
| `theme` | `Partial<IEmptyStateTheme>` | — | no |
| `title` | `string` | `''` | no |
| `titleColor` | `ElementColor \| string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `buttonEvent` | `void` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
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

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/empty-state/README.md).
