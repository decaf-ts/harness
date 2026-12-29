---
components:
  - selector: ngx-decaf-crud-field
    intent: Model-driven form field adapter that dispatches a decorated model property to the matching library form element.
    triggers: [campo de formulário dinâmico, campo do renderer, model-driven form field, dynamic crud field]
    notFor:
      - when: a single standalone form control is enough
        use: ngx-decaf-input
      - when: the whole entity form is rendered
        use: ngx-decaf-crud-form
---

# crud-field

## Example

```html
<ngx-decaf-crud-field
  name="status"
  type="select"
  [options]="statusOptions"
  [parentForm]="form"
  [required]="true"
/>
```

## Common mistakes

- Never bind plain `[hidden]` on this host; use `[attr.hidden]="cond ? '' : null"` because the inherited form-field `hidden` model input swallows it.
- Nested fields sharing a leaf name need `[path]` so control lookup does not bind the wrong control.
- Options run through the pipeline (mapper, translation, leading empty select row); the `fieldOptionsRegistry` entry wins over the declared `options`, and settings are re-invoked only for a new function reference.
- Read-only and hidden rules are engine-owned; READ/DELETE have no form group.
- Error and helper render independently; `getErrors()` comes before the cached message.

## Accessibility

**Built in:** the wrapper renders no label of its own: the delegated control renders it; error renders `role="alert"` with instance-unique ids and the control references error then helper through `aria-describedby`; every id derives from the field input id.
**You must provide:** `label`, `type`, validation constraints, `path` for nested fields and `helperText` when needed; translated option texts.

## API

<!-- api:start -->
### `ngx-decaf-crud-field`

Class `DcfCrudFieldComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `accept` | `string \| string[] \| undefined` | `undefined` | no |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `arrayItem` | `boolean \| undefined` | `undefined` | no |
| `autocomplete` | `string` | `'off'` | no |
| `autofocus` | `boolean` | `false` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `checked` | `boolean` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `clearInput` | `boolean` | `false` | no |
| `col` | `string` | `''` | no |
| `different` | `string \| undefined` | — | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `equals` | `string \| undefined` | — | no |
| `error` | `boolean` | `false` | no |
| `errorPrefix` | `string` | `'* '` | no |
| `events` | `CallbackRegistry` | — | no |
| `fieldOptionsRegistry` | `WritableSignal<Record<string, CrudFormFieldOptions>> \| Record<string, CrudFormFieldOptions> \| undefined` | `undefined` | no |
| `fill` | `'outline' \| 'solid'` | `'outline'` | no |
| `for` | `string` | `''` | no |
| `formControl` | `FormControl \| undefined` | — | no |
| `formGroup` | `FormParent \| undefined` | `undefined` | no |
| `format` | `string \| undefined` | — | no |
| `greaterThan` | `string \| undefined` | — | no |
| `greaterThanOrEqual` | `string \| undefined` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `helperText` | `string \| undefined` | `undefined` | no |
| `hidden` | `boolean \| CrudOperationKeys[]` | `false` | no |
| `hint` | `string \| undefined` | `undefined` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inputmode` | `'none' \| 'text' \| 'tel' \| 'url' \| 'email' \| 'numeric' \| 'decimal' \| 'search'` | `'text'` | no |
| `isCodeHidden` | `boolean` | `true` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
| `length` | `number` | `4` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `string` | `''` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxFileSize` | `number` | `1` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `mode` | `RadioMode` | `'default'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `mustConfirmCode` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `onlyNumbers` | `boolean` | `true` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `options` | `CrudFormFieldOptions \| undefined` | `undefined` | no |
| `optionsMapper` | `KeyValue \| ((option: KeyValue) => InputOption)` | — | no |
| `page` | `number \| undefined` | — | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormGroup \| FormControl \| undefined` | — | no |
| `path` | `string` | `''` | no |
| `pattern` | `string \| undefined` | — | no |
| `placeholder` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `readonly` | `boolean` | `false` | no |
| `reasonPosition` | `PinReasonPosition` | `'above'` | no |
| `reasonText` | `string \| undefined` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showIcon` | `boolean` | `false` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `switcher` | `boolean` | `false` | no |
| `theme` | `Partial<ICrudFieldTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `unknown` | `'text' as string` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `unknown` | — | no |
| `valueType` | `'base64' \| 'files'` | `'base64'` | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `blurEvent` | `FocusEvent` |
| `changeEvent` | `InputChangeEventDetail \| { value: (string \| number)[] }` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `errorChange` | `boolean` |
| `eventsChange` | `CallbackRegistry` |
| `focusEvent` | `FocusEvent` |
| `formControlChange` | `FormControl \| undefined` |
| `formGroupChange` | `FormParent \| undefined` |
| `handlersChange` | `CallbackRegistry` |
| `hiddenChange` | `boolean \| CrudOperationKeys[]` |
| `initializedChange` | `boolean` |
| `inputEvent` | `InputInputEventDetail` |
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
| `successChange` | `boolean` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/crud-field/README.md).
