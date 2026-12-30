---
components:
  - selector: ngx-decaf-crud-form
    intent: Dynamic CRUD form container that renders model metadata fields, validates and dispatches submits.
    triggers: [formulário de entidade, formulário dinâmico de cadastro, crud form, model form renderer]
    notFor:
      - when: a single field is needed
        use: ngx-decaf-crud-field
      - when: a multi-step flow is needed
        use: ngx-decaf-crud-wizard
      - when: a list of records is shown
        use: ngx-decaf-list
---

# crud-form

## Example

```html
<ngx-decaf-crud-form
  [children]="children"
  [session]="session"
  operation="create"
  card="blank"
  (submitEvent)="onSubmit($event)"
  (submitInvalidEvent)="onInvalid()"
/>
```

## Common mistakes

- READ and DELETE have no form group; only CREATE/UPDATE render the reactive form.
- A matching submit handler owns persistence and must call `this.submit(event)`.
- `className` is applied to the root wrapper in every branch and is never forwarded to fields.
- The card wraps all content; `fullscreen` adds an `ngx-decaf-container` when true.
- `buttons.secondary` renders only in the CREATE/UPDATE button bar; the disabled registry is handler-controlled.

## Accessibility

**Built in:** real `<form>` for CREATE/UPDATE and a `<section>` for READ/DELETE; buttons are native controls with translated labels and decorative icons; child fields keep their own label/error contract.
**You must provide:** the operation, children or projected content, translated button/locale keys, and a submit/invalid handler as needed; place the form inside a titled page or card.

## API

<!-- api:start -->
### `ngx-decaf-crud-form`

Class `DcfCrudFormComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `action` | `string \| undefined` | `undefined` | no |
| `allowClear` | `boolean` | `false` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `breakpoint` | `UIMediaBreakPointsType \| string \| undefined` | `UIMediaBreakPoints.MEDIUM` | no |
| `buttons` | `ICrudFormButtons \| undefined` | `undefined` | no |
| `card` | `CardSize` | `'blank'` | no |
| `cardBody` | `'default' \| 'small' \| 'blank'` | `'default'` | no |
| `cardType` | `'clear' \| 'shadow'` | `'clear'` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `UIModelMetadata[] \| IComponentProperties[] \| FieldDefinition[] \| KeyValue[] \| undefined` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `cols` | `number \| string[]` | `1` | no |
| `deepMerge` | `boolean` | `false` | no |
| `disabledRegistry` | `Partial<Record<'submit' \| 'secondary', boolean>>` | — | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `fieldOptions` | `Record<string, CrudFormFieldOptions>` | — | no |
| `flexMode` | `boolean \| undefined` | `undefined` | no |
| `fullscreen` | `boolean` | `false` | no |
| `gap` | `FormLayoutGap \| undefined` | `undefined` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `helperText` | `string \| ((model: Model \| undefined) => string) \| undefined` | `undefined` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `'component.crud_form'` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `method` | `'get' \| 'post' \| 'event'` | `'event'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `page` | `number` | `1` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormParent \| undefined` | `undefined` | no |
| `path` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `rendererId` | `string \| undefined` | `undefined` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| KeyValue[] \| string[]` | `1` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showCancelButton` | `boolean \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `target` | `HTMLFormTarget` | `'_self'` | no |
| `theme` | `Partial<ICrudFormTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `updateOn` | `FieldUpdateMode` | `'change'` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `disabledRegistryChange` | `Partial<Record<'submit' \| 'secondary', boolean>>` |
| `eventsChange` | `CallbackRegistry` |
| `fieldOptionsChange` | `Record<string, CrudFormFieldOptions>` |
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
| `submitEvent` | `ICrudFormEvent` |
| `submitInvalidEvent` | `void` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/crud-form/README.md).
