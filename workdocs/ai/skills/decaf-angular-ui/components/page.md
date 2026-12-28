---
components:
  - selector: ngx-decaf-page
    intent: Default lazy page for generated routes that hosts one renderer and selects the active list or CRUD view.
    triggers: [página de rota, tela de rota, route page host, default route page]
    notFor:
      - when: rendering a model or component inside existing content
        use: ngx-decaf-renderer
      - when: a standalone list screen is needed
        use: ngx-decaf-list
---

# page

## Example

```html
<ngx-decaf-page
  [views]="views"
  modelName="Product"
  operation="read"
  route="products"
  title="Produto"
  [fullscreen]="false"
  (listenEvent)="onEvent($event)"
/>
```

## Common mistakes

- Routes accept `views: { list, crud }` or top-level `list`/`crud` shorthands; shorthand keys win and nested `props` merge.
- A view `model` accepts a registered name, class, instance or lazy loader; the route-level `model` rejects instances.
- `page.model` route data becomes `modelName`, not the loaded-record `model` input.
- `ion-content` is always rendered fullscreen; the `fullscreen` input only switches the container mode and hides the card title.
- Route `handlers` merge into the root definition like `@uihandlers`; a route `submit` handler owns persistence and must call `this.submit(event)`.

## Accessibility

**Built in:** the root wrapper is `<div data-testid="decaf-page">` inside `<ion-content>` (no nested `main` landmark); the card title is translated and re-resolved on language change; the tab title resolves from `title`.
**You must provide:** route/title keys, the active view model or tag, `operation`/`modelId` and route handlers where needed.

## API

<!-- api:start -->
### `ngx-decaf-page`

Class `DcfPageComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` | — | no |
| `_query` | `M[]` | `[]` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `card` | `CardSize` | `ElementSizes.default` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `filter` | `AttributeOption<M> \| undefined` | — | no |
| `filterBy` | `string` | `''` | no |
| `fullscreen` | `boolean` | `false` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `indexes` | `string[]` | `[]` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `limit` | `number` | `10` | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `notification` | `InputSignalWithTransform<boolean, boolean \| undefined>` | `true` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `pk` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `providers` | `Provider[]` | `[]` | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `size` | `ContainerSizes` | `ElementSizes.expand` | no |
| `sortBy` | `string` | `''` | no |
| `sortDirection` | `OrderDirection` | `OrderDirection.DSC` | no |
| `start` | `number` | `0` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IPageTheme>` | — | no |
| `title` | `string` | `''` | no |
| `transactionHandler` | `NgxTransactionHandler<M> \| undefined` | `undefined` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `views` | `IDcfPageView` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `_dataChange` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `indexesChange` | `string[]` |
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
| `pkChange` | `string` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `sizeChange` | `ContainerSizes` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/page/README.md).
