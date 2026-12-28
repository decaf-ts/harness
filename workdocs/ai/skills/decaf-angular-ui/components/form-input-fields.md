---
components:
  - selector: ngx-decaf-date-picker
    intent: Flatpickr date, range or time-mode picker with a localized editable input.
    triggers: [seletor de data, date picker, calendário para data, escolher data, intervalo de datas]
    notFor:
      - when: time-only selection
        use: ngx-decaf-time-picker
      - when: a full embedded month calendar
        use: ngx-decaf-calendar
  - selector: ngx-decaf-time-picker
    intent: Flatpickr time-only picker emitting an H:i string.
    triggers: [seletor de hora, time picker, escolher horário, campo de horário]
    notFor:
      - when: picking a date or date range
        use: ngx-decaf-date-picker
  - selector: ngx-decaf-file-input
    intent: Single file picker with base64 or FileList value and chosen-file preview.
    triggers: [campo de arquivo, file input, selecionar arquivo, upload de um arquivo, anexo único]
    notFor:
      - when: drag-and-drop or multiple file upload
        use: ngx-decaf-file-upload
      - when: choosing a folder path
        use: ngx-decaf-folder-input
  - selector: ngx-decaf-pin
    intent: PIN or OTP entry with one box per digit and an optional confirmation step.
    triggers: [código pin, pin, otp, código de verificação, caixa de dígitos]
    notFor:
      - when: free text entry
        use: ngx-decaf-input
      - when: entering a password
        use: ngx-decaf-password-field
  - selector: ngx-decaf-multi-input
    intent: Repeatable list of single-value rows with add, remove, reorder and a flat array value.
    triggers: [lista de valores, multi input, vários campos de texto, repetir campo, editable list of values]
    notFor:
      - when: structured child models or objects
        use: ngx-decaf-fieldset
      - when: free-form multi-line text
        use: ngx-decaf-text-area
  - selector: ngx-decaf-range
    intent: Native range slider for numeric values with an optional value readout.
    triggers: [controle deslizante, slider, faixa de valor, range, barra deslizante]
    notFor:
      - when: typed numeric entry
        use: ngx-decaf-input
      - when: read-only progress display
        use: ngx-decaf-progress
---

# form input fields

## Example

```html
<ngx-decaf-date-picker name="startsAt" [label]="'Start date'" [(value)]="startsAt" />
<ngx-decaf-time-picker name="startsAtTime" [label]="'Start time'" [(value)]="startsAtTime" />
<ngx-decaf-file-input name="avatar" [label]="'Avatar'" [accept]="'image/*'" [maxFileSize]="2" />
<ngx-decaf-pin name="otp" [label]="'Code'" [length]="4" (codeCompleteEvent)="onCode($event)" />
<ngx-decaf-multi-input name="tags" [label]="'Tags'" [(value)]="tags" />
<ngx-decaf-range name="volume" [label]="'Volume'" [min]="0" [max]="100" [(value)]="volume" />
```

## Common mistakes

- `required` is announced with `aria-required` on the control. Disabled fields use `DISABLED_FIELD_CLASSES` (no opacity); do not add opacity on top.
- Date and time values stay ISO strings (`Y-m-d` and `H:i`); Flatpickr's `time_24hr: false` only changes the picker UI.
- `defaultDate`/`defaultTime` are read once on init; changing them later does not reconfigure Flatpickr.
- Never bind `formControlName` to the native file input: writing a non-empty value throws `InvalidStateError`. The component wires the control itself.
- File input in `files` mode keeps `value` as the file name while the control receives the `FileList`; do not force them equal.
- PIN partial entries never emit `codeCompleteEvent`; read-only views stay masked.
- The range fill mirrors the browser midpoint while no value exists; never write the display value back into the model.
- Multi-input has no FormArray machinery; its `value` model is the clean payload array.
- Never bind plain `[hidden]` on these form-field hosts; use `[attr.hidden]="cond ? '' : null"`.

## Accessibility

**Built in:** Labels associated with controls; `aria-invalid`/`aria-describedby` with error then helper id; errors render `role="alert"`; range exposes `aria-valuenow` and a translated fallback `aria-label`; PIN boxes carry `sr-only` digit labels and a `role="alert"` mismatch message; date and time clear buttons have translated `aria-label`s; file input has a polite status live region.

**You must provide:** Labels, translated keys in both catalogs, accepted-type and size hints, and manual verification of Flatpickr keyboard interaction (jsdom does not exercise it).

## API

<!-- api:start -->
### `ngx-decaf-date-picker`

Class `DcfDatePickerComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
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
| `defaultDate` | `string \| Date \| string[] \| Date[] \| undefined` | — | no |
| `different` | `string \| undefined` | — | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `equals` | `string \| undefined` | — | no |
| `error` | `boolean` | `false` | no |
| `errorPrefix` | `string` | `'* '` | no |
| `events` | `CallbackRegistry` | — | no |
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
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `string` | `''` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `mode` | `'single' \| 'multiple' \| 'range' \| 'time'` | `'single'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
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
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IDatePickerTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `unknown` | `'text' as string` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `blurEvent` | `FocusEvent` |
| `changeEvent` | `InputChangeEventDetail \| { value: (string \| number)[] }` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `dateChangeEvent` | `{ selectedDates: Date[]; dateStr: string; instance: flatpickr.Instance; }` |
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

### `ngx-decaf-time-picker`

Class `DcfTimePickerComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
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
| `defaultTime` | `string \| Date \| undefined` | — | no |
| `different` | `string \| undefined` | — | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `equals` | `string \| undefined` | — | no |
| `error` | `boolean` | `false` | no |
| `errorPrefix` | `string` | `'* '` | no |
| `events` | `CallbackRegistry` | — | no |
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
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `string` | `''` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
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
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<ITimePickerTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `unknown` | `'text' as string` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `unknown` | — | no |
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
| `timeChangeEvent` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-file-input`

Class `DcfFileInputComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `accept` | `string \| string[] \| undefined` | `undefined` | no |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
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
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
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
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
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
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `selectionPreview` | `boolean` | `true` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IFileInputTheme>` | — | no |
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
| `maxFileSizeChange` | `number` |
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

### `ngx-decaf-pin`

Class `DcfPinComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
| `arrayItem` | `boolean \| undefined` | `undefined` | no |
| `autocapitalize` | `string \| undefined` | `undefined` | no |
| `autocomplete` | `string` | `'off'` | no |
| `autofocus` | `boolean` | `false` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `checked` | `boolean` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `clearInput` | `boolean` | `false` | no |
| `code` | `string \| number \| undefined` | `undefined` | no |
| `col` | `string` | `''` | no |
| `confirmText` | `string \| undefined` | `undefined` | no |
| `different` | `string \| undefined` | — | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `equals` | `string \| undefined` | — | no |
| `error` | `boolean` | `false` | no |
| `errorPrefix` | `string` | `'* '` | no |
| `events` | `CallbackRegistry` | — | no |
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
| `initialFocusField` | `number` | `0` | no |
| `initialized` | `boolean` | `false` | no |
| `inputMode` | `string` | `'numeric'` | no |
| `inputmode` | `'none' \| 'text' \| 'tel' \| 'url' \| 'email' \| 'numeric' \| 'decimal' \| 'search'` | `'text'` | no |
| `introText` | `string \| undefined` | `undefined` | no |
| `isCodeHidden` | `boolean` | `true` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isFocusingOnLastByClickIfFilled` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `isPrevFocusableAfterClearing` | `boolean` | `true` | no |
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
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `mustConfirmCode` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `onlyNumbers` | `boolean` | `true` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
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
| `resetOnMismatch` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showIcon` | `boolean` | `false` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IPinTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `PinInputType` | `'tel'` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `blurEvent` | `FocusEvent` |
| `changeEvent` | `InputChangeEventDetail \| { value: (string \| number)[] }` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `codeChangeEvent` | `string` |
| `codeCompleteEvent` | `IPinCodeCompleteEvent` |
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

### `ngx-decaf-multi-input`

Class `DcfMultiInputComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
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
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `'component.multi_input'` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `string` | `''` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxItems` | `number \| undefined` | `undefined` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `'MultiInputComponent'` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `ordenable` | `boolean` | `true` | no |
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
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IMultiInputTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `unknown` | `'text' as string` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `unknown` | — | no |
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
| `ordenableChange` | `boolean` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `successChange` | `boolean` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-range`

Class `DcfRangeComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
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
| `compareWith` | `string \| SelectCompareFn \| null \| undefined` | `undefined` | no |
| `different` | `string \| undefined` | — | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `equals` | `string \| undefined` | — | no |
| `error` | `boolean` | `false` | no |
| `errorPrefix` | `string` | `'* '` | no |
| `events` | `CallbackRegistry` | — | no |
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
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `number` | `100` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `number` | `0` | no |
| `minlength` | `number \| undefined` | — | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `optionMapper` | `Record<string, 'text' \| 'value'> \| UIFunctionLike` | — | no |
| `options` | `(SelectOption \| CheckboxOption)[] \| undefined` | — | no |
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
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showValue` | `boolean` | `false` | no |
| `size` | `RangeSize` | `'default'` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | `1` | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IRangeTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `unknown` | `'text' as string` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `number` | `0` | no |
| `valueSuffix` | `string` | `''` | no |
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
| `optionsChange` | `(SelectOption \| CheckboxOption)[] \| undefined` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `successChange` | `boolean` |
| `valueChange` | `number` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [date picker README](../../../src/lib/components/form-elements/date-picker/README.md), the [time picker README](../../../src/lib/components/form-elements/time-picker/README.md), the [file input README](../../../src/lib/components/form-elements/file-input/README.md), the [pin README](../../../src/lib/components/form-elements/pin/README.md), the [multi-input README](../../../src/lib/components/form-elements/multi-input/README.md) and the [range README](../../../src/lib/components/form-elements/range/README.md).
