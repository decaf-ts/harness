---
components:
  - selector: ngx-decaf-cron-selector-field
    intent: Decaf CRUD form field that wraps the cron builder for model-driven forms and validation.
    triggers: [campo de agendamento cron, campo cron, cron schedule field, cron form field, agendamento recorrente no formulário]
    notFor:
      - when: a standalone cron builder outside a form
        use: ngx-decaf-cron-builder
      - when: picking a single date or time
        use: ngx-decaf-date-picker
---

# cron-selector-field

## Example

```html
<ngx-decaf-cron-selector-field
  name="schedule"
  [label]="'Schedule'"
  [required]="true"
  [operation]="operation"
  [allowEmpty]="true"
  [collapsable]="true"
  [describeCron]="false"
  [multiple]="true"
/>
```

## Common mistakes

- Extends `DcfCrudFieldComponent`: use it inside a Decaf form/model route, not as a standalone builder. The form control, validation state and operation context come from the inherited form-field contract.
- The field is optional unless the inherited `required` input is set. `allowEmpty` is effectively true for every non-required field, even when its input is false; for required fields it lets the builder start closed behind the eye button.
- Required fields seed `defaultCron` (`'0 9 * * *'`) only on CREATE and never change an optional field's initial value; otherwise the builder starts blank (`cronValue` is `''`).
- Closing the builder keeps the cron value on required fields and clears it (`setValue('')`) on optional ones. `[collapsable]="false"` keeps the builder open and shows a clear button for an optional value.
- `multiple` defaults to `true` here (the builder's own default is `false`) and `describeCron` defaults to `false`. `hideDaily`, `hideInterval`, `hideWeekly`, `hideFields` and `compact` are forwarded to the builder.
- READ and DELETE operations, or `readonly`, render the builder's read-only view, drop the header and toggle, and ignore builder changes.
- **Never plain `[hidden]` on this host**: the inherited `hidden` model input swallows it and the host stays visible. Hide it with `[attr.hidden]="cond ? '' : null"`.

## Accessibility

**Built in:** the label, required mark and error text are translated; the eye toggle and clear icon buttons carry translated `aria-label` and `title`, and the toggle announces when closing discards the value; the error renders through `ngx-decaf-field-error` only outside read-only operations; the embedded builder supplies its own group, live region and accessible controls.
**You must provide:** a meaningful `label` (or translation key), the field's validation constraints (`required`), and translated catalog entries when overriding the default texts.

## API

<!-- api:start -->
### `ngx-decaf-cron-selector-field`

Class `DcfCronSelectorFieldComponent` · entry `@decaf-ts/for-angular/cron`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `accept` | `string \| string[] \| undefined` | `undefined` | no |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `allowEmpty` | `boolean` | `false` | no |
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
| `collapsable` | `boolean` | `true` | no |
| `compact` | `boolean` | `false` | no |
| `describeCron` | `boolean` | `false` | no |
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
| `hideDaily` | `boolean` | `false` | no |
| `hideFields` | `boolean` | `false` | no |
| `hideInterval` | `boolean` | `false` | no |
| `hideWeekly` | `boolean` | `false` | no |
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
| `multiple` | `boolean` | `true` | no |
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
| `theme` | `Partial<ICronSelectorFieldTheme>` | — | no |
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

See the [component README](../../../src/cron/components/cron-selector-field/README.md) and the [cron entry README](../../../src/cron/README.md).
