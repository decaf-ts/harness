---
components:
  - selector: ngx-decaf-checkbox
    intent: Checkbox box or toggle-switch control for boolean or option-group selection.
    triggers: [caixa de seleção, checkbox, marcar opção, interruptor, switch, toggle]
    notFor:
      - when: mutually exclusive single choice
        use: ngx-decaf-radio
      - when: multiple choices from a dropdown list
        use: ngx-decaf-multi-select
  - selector: ngx-decaf-radio
    intent: Radio button or radio options group for a single choice, with checkbox/switcher visual modes.
    triggers: [botão de rádio, radio, escolher uma opção, grupo de opções exclusivas, single choice]
    notFor:
      - when: multiple choices allowed
        use: ngx-decaf-checkbox
      - when: a dropdown for one value
        use: ngx-decaf-select
  - selector: ngx-decaf-select
    intent: Single-selection dropdown (custom combobox by default, optional Ionic select) with search above six options.
    triggers: [seleção suspensa, select, menu de seleção, escolher uma opção na lista, single select]
    notFor:
      - when: an action menu with clickable items
        use: ngx-decaf-dropdown
      - when: multiple values allowed
        use: ngx-decaf-multi-select
      - when: a visible list of radio options
        use: ngx-decaf-radio
  - selector: ngx-decaf-multi-select
    intent: Multi-value selection dropdown with selected chips and keyboard listbox support.
    triggers: [seleção múltipla, multi select, multiseleção, várias opções, tags selecionadas]
    notFor:
      - when: a single selected value
        use: ngx-decaf-select
      - when: a visible group of checkboxes
        use: ngx-decaf-checkbox
---

# form choice fields

## Example

```html
<ngx-decaf-checkbox
  name="terms"
  [label]="'Accept terms'"
  [checked]="accepted"
  (changeEvent)="onTerms($event)"
/>
<ngx-decaf-radio
  name="plan"
  [label]="'Plan'"
  [value]="plan()"
  [checked]="plan() === 'basic'"
  (changeEvent)="onPlan($event)"
/>
<ngx-decaf-select
  name="country"
  [label]="'Country'"
  [options]="countries"
  [(value)]="country"
  (changeEvent)="onCountry($event)"
/>
<ngx-decaf-multi-select
  name="tags"
  [label]="'Tags'"
  [options]="tags"
  [(selected)]="picked"
  (selectionChangeEvent)="onTags($event)"
/>
```

## Common mistakes

- `required` is announced with `aria-required` on the control. Disabled fields use `DISABLED_FIELD_CLASSES` (no opacity); do not add opacity on top.
- Checkbox: bind `[checked]` and `(changeEvent)`, never `(checkedChange)`; the internal value-to-checked effect emits `checkedChange` on first render.
- Checkbox boolean inputs need a real binding: a bare `switcher` attribute is an empty string (falsy). Write `[switcher]="true"`.
- Radio `checked` is a one-way input; there is no `checkedChange` output. `handleChange` re-emits the current `value()` signal.
- Multi-select emits the full array on `selectionChangeEvent` only; it never emits the inherited string `changeEvent`.
- Never bind plain `[hidden]` on these form-field hosts; use `[attr.hidden]="cond ? '' : null"`.
- `native` defaults to `true` on select; pass `[native]="false"` only when the Ionic select surface is wanted.

## Accessibility

**Built in:** Native labels; checkbox switcher exposes `role="switch"`; radio groups render `role="radiogroup"` with `aria-labelledby`; select and multi-select expose a `role="combobox"` trigger (`aria-expanded`, `aria-controls`, `aria-activedescendant`) and `role="listbox"` options with `aria-selected`, Arrow/Home/End/Enter/Escape/Tab keyboard navigation, and per-chip remove labels; errors bind `aria-invalid` and `aria-describedby`.

**You must provide:** Option labels (translated when `translatable` is set), a `label` for each control, and disabled states for unavailable options.

## API

<!-- api:start -->
### `ngx-decaf-checkbox`

Class `DcfCheckboxComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'center'` | no |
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
| `color` | `'blue' \| 'gray'` | `'blue'` | no |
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
| `indeterminate` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inline` | `boolean` | `false` | no |
| `inputmode` | `'none' \| 'text' \| 'tel' \| 'url' \| 'email' \| 'numeric' \| 'decimal' \| 'search'` | `'text'` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'end'` | no |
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
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `switcher` | `boolean` | `false` | no |
| `theme` | `Partial<ICheckboxTheme>` | — | no |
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
| `checkedChange` | `boolean` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `errorChange` | `boolean` |
| `eventsChange` | `CallbackRegistry` |
| `focusEvent` | `FocusEvent` |
| `formControlChange` | `FormControl \| undefined` |
| `formGroupChange` | `FormParent \| undefined` |
| `handlersChange` | `CallbackRegistry` |
| `hiddenChange` | `boolean \| CrudOperationKeys[]` |
| `indeterminateChange` | `boolean` |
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
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-radio`

Class `DcfRadioComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'center'` | no |
| `allowEmptySelection` | `boolean` | `false` | no |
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
| `color` | `'blue' \| 'gray'` | `'blue'` | no |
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
| `inline` | `boolean` | `false` | no |
| `inputmode` | `'none' \| 'text' \| 'tel' \| 'url' \| 'email' \| 'numeric' \| 'decimal' \| 'search'` | `'text'` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'end'` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `string` | `''` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `mode` | `RadioMode` | `'default'` | no |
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
| `size` | `'md' \| 'sm'` | `'md'` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IRadioTheme>` | — | no |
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
| `optionsChange` | `(SelectOption \| CheckboxOption)[] \| undefined` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `successChange` | `boolean` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-select`

Class `DcfSelectComponent` · entry `@decaf-ts/for-angular`.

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
| `cancelText` | `string` | `'Cancel'` | no |
| `checked` | `boolean` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `clearInput` | `boolean` | `false` | no |
| `col` | `string` | `''` | no |
| `compareWith` | `string \| SelectCompareFn \| null \| undefined` | `undefined` | no |
| `controlled` | `boolean` | `false` | no |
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
| `interface` | `SelectInterface` | `'popover'` | no |
| `interfaceOptions` | `unknown` | — | no |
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
| `native` | `boolean` | `true` | no |
| `okText` | `string` | `'OK'` | no |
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
| `selectedText` | `string \| null \| undefined` | `undefined` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<ISelectTheme>` | — | no |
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
| `cancelEvent` | `void` |
| `changeEvent` | `InputChangeEventDetail \| { value: (string \| number)[] }` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `dismissEvent` | `void` |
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
| `openEvent` | `void` |
| `operationChange` | `string` |
| `optionsChange` | `(SelectOption \| CheckboxOption)[] \| undefined` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `successChange` | `boolean` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-multi-select`

Class `DcfMultiSelectComponent` · entry `@decaf-ts/for-angular`.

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
| `cancelText` | `string` | `'Cancel'` | no |
| `checked` | `boolean` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `clearInput` | `boolean` | `false` | no |
| `col` | `string` | `''` | no |
| `compareWith` | `string \| SelectCompareFn \| null \| undefined` | `undefined` | no |
| `controlled` | `boolean` | `false` | no |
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
| `interface` | `SelectInterface` | `'popover'` | no |
| `interfaceOptions` | `unknown` | — | no |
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
| `native` | `boolean` | `true` | no |
| `okText` | `string` | `'OK'` | no |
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
| `selected` | `(string \| number)[]` | `[]` | no |
| `selectedText` | `string \| null \| undefined` | `undefined` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<ISelectTheme>` | — | no |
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
| `cancelEvent` | `void` |
| `changeEvent` | `InputChangeEventDetail \| { value: (string \| number)[] }` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `dismissEvent` | `void` |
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
| `openEvent` | `void` |
| `operationChange` | `string` |
| `optionsChange` | `(SelectOption \| CheckboxOption)[] \| undefined` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `selectedChange` | `(string \| number)[]` |
| `selectionChangeEvent` | `(string \| number)[]` |
| `successChange` | `boolean` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [checkbox README](../../../src/lib/components/form-elements/checkbox/README.md), the [radio README](../../../src/lib/components/form-elements/radio/README.md), the [select README](../../../src/lib/components/form-elements/select/README.md) and the [multi-select README](../../../src/lib/components/form-elements/multi-select/README.md).
