---
components:
  - selector: ngx-decaf-fieldset
    intent: Dynamic collapsible fieldset for a repeatable collection of form controls over a FormArray.
    triggers: [grupo de campos repetíveis, coleção de campos, repeatable field collection, fieldset group]
    notFor:
      - when: a single fixed group of fields is needed
        use: ngx-decaf-section
      - when: the whole entity form is rendered
        use: ngx-decaf-crud-form
---

# fieldset

## Example

```html
<ngx-decaf-fieldset
  name="contacts"
  [multiple]="true"
  [max]="5"
  [ordenable]="true"
  [session]="session"
  operation="create"
/>
```

## Common mistakes

- `max="1"` forces `multiple` off and a non-multiple fieldset forces `ordenable` off.
- Persisted rows confirm removal only with an explicit `pk` input, a non-empty pk value and a bound `repository`.
- A fieldset renders array children through the `arrayItem` marker and never overwrites the child's declared `multiple` (multi-select / multi-upload).
- Never bind plain `[hidden]` on this host; use `[attr.hidden]` where needed.
- `not_unique` interpolation is positional (`{ '0': value }`), not `{ value }`.

## Accessibility

**Built in:** card title rendered as a level-3 heading; item actions and drag handle have translated labels; the reorder handle also accepts ArrowUp/ArrowDown; the READ loading state is a translated busy status; the unique error is announced in the card.
**You must provide:** the `name`, translated `title`/`description` keys, `pk`/`repository` for persisted removal, and the `component.fieldset` catalog keys in both locales.

## API

<!-- api:start -->
### `ngx-decaf-fieldset`

Class `DcfFieldsetComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `Model \| KeyValue \| KeyValue[] \| undefined` | `undefined` | no |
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
| `customTypes` | `string \| string[] \| undefined` | `undefined` | no |
| `deepMerge` | `boolean` | `false` | no |
| `description` | `string \| undefined` | `undefined` | no |
| `editable` | `boolean` | `true` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `flexMode` | `boolean \| undefined` | `undefined` | no |
| `fullscreen` | `boolean` | `false` | no |
| `gap` | `FormLayoutGap \| undefined` | `undefined` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `'component.fieldset'` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `max` | `number \| undefined` | `undefined` | no |
| `method` | `'get' \| 'post' \| 'event'` | `'event'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `true` | no |
| `name` | `string` | `'FieldsetComponent'` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `ordenable` | `boolean` | `true` | no |
| `page` | `number` | `1` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormParent \| undefined` | `undefined` | no |
| `path` | `string` | `''` | no |
| `pk` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `rendererId` | `string \| undefined` | `undefined` | no |
| `repository` | `DecafRepository<Model> \| undefined` | `undefined` | no |
| `required` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| KeyValue[] \| string[]` | `1` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `target` | `HTMLFormTarget` | `'_self'` | no |
| `theme` | `Partial<IFieldsetTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `updateOn` | `FieldUpdateMode` | `'change'` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `_dataChange` | `Model \| KeyValue \| KeyValue[] \| undefined` |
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
| `multipleChange` | `boolean` |
| `operationChange` | `string` |
| `ordenableChange` | `boolean` |
| `paramsChange` | `{}` |
| `pkChange` | `string` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `repositoryChange` | `DecafRepository<Model> \| undefined` |
| `routeChange` | `string` |
| `submitEvent` | `ICrudFormEvent` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/fieldset/README.md).
