---
components:
  - selector: ngx-decaf-renderer
    intent: Dynamic renderer that turns a decorated model, a tag or a prepared definition into a component tree.
    triggers: [renderizador dinâmico, renderizar modelo, dynamic renderer, model renderer]
    notFor:
      - when: a full route page with list and CRUD views is needed
        use: ngx-decaf-page
      - when: a fixed template form is enough
        use: ngx-decaf-crud-form
---

# renderer

## Example

```html
<ngx-decaf-renderer [model]="myModel" operation="update" modelId="id" />

<ngx-decaf-renderer [tag]="'ngx-decaf-crud-form'" [props]="formProps" [globals]="globals" />
```

## Common mistakes

- Props precedence is decorator props < `globals` < `props`.
- With both `model` and `tag`, the explicit tag uses the direct-component path and does not apply model `@uihandlers`.
- The global context key is `colorScheme`, not `theme`; only `locale`, `colorScheme` and `context` flow to descendants.
- One effect rebuilds the owned tree on input changes; descendants share the parent `session` and never install a second event sink.
- READ/UPDATE/DELETE load by `modelId`; CREATE initializes the selected model.
- A matching handler on an output consumes the event; unmatched outputs bubble through `listenEvent`; a `submit` handler must call `this.submit(event)`.

## Accessibility

**Built in:** the renderer adds no chrome of its own; every materialized component brings its own accessibility contract, and handlers are resolved before output subscriptions.
**You must provide:** a registered model or tag, `operation`/`modelId` for reads, valid `props`/`globals`, and any app component registered through the model `ngxProviders`.

## API

<!-- api:start -->
### `ngx-decaf-renderer`

Class `DcfRendererComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` | — | no |
| `_query` | `M[]` | `[]` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `RenderDefinition[]` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `definition` | `RenderDefinition \| undefined` | — | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `filter` | `AttributeOption<M> \| undefined` | — | no |
| `filterBy` | `string` | `''` | no |
| `globals` | `Record<string, unknown>` | — | no |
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
| `parentForm` | `FormParent \| undefined` | — | no |
| `pk` | `string` | `''` | no |
| `projectable` | `boolean` | `true` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `rendererId` | `string \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `sortBy` | `string` | `''` | no |
| `sortDirection` | `OrderDirection` | `OrderDirection.DSC` | no |
| `start` | `number` | `0` | no |
| `subType` | `string \| undefined` | — | no |
| `tag` | `string \| Type<unknown> \| undefined` | — | no |
| `theme` | `Partial<IRendererTheme>` | — | no |
| `title` | `string` | `''` | no |
| `transactionHandler` | `NgxTransactionHandler<M> \| undefined` | `undefined` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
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
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/renderer/README.md).
