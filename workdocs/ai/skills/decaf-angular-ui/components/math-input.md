---
components:
  - selector: ngx-decaf-math-input
    intent: Standalone LaTeX formula input backed by the lazily loaded MathLive math-field element.
    triggers: [campo matemático, entrada de fórmula, math input, latex input, fórmula matemática no formulário]
    notFor:
      - when: plain single-line text or numeric entry
        use: ngx-decaf-input
      - when: an editable curve that outputs a LaTeX formula
        use: ngx-decaf-curve-editor
---

# math-input

## Example

```html
<ngx-decaf-math-input
  name="formula"
  [label]="'Formula'"
  [(value)]="latex"
  [placeholder]="'Type a formula'"
  [required]="true"
  [disabled]="false"
  (inputEvent)="onFormulaInput($event)"
/>
```

## Common mistakes

- `mathlive` is an optional peer loaded lazily after the first render; when the import fails the field stays inert and the component does not throw. It has no validation or persistence policy of its own.
- `value` is the inherited `unknown` model (a LaTeX string in practice); typing updates it and emits the inherited `inputEvent` with `{ value, event }`. The initial value is forced through MathLive commands so the rendered formula never stays blank.
- `disabled || readonly` sets MathLive's `readOnly`; the component never derives disabled state from surrounding forms.
- `placeholder` is resolved imperatively: with `translatable` on (default) a translation key is translated, and it re-resolves on language change. Model routes pass translation keys as props.
- `size` defaults to `large` (`small | default | large`); each size sets a token-based `min-height` floor so fractions, integrals and limits grow the field.
- Override formula typography, padding and toggle size through `--dcf-math-font-size-*`, `--dcf-math-padding-block`, `--dcf-math-padding-inline`, `--dcf-math-toggle-size` and `--dcf-math-toggle-gap` on the host or an ancestor; `className` padding does not apply.
- The virtual keyboard is pinned to `manual`; its close button and Escape dismiss it and return focus to the field, and route navigation hides it.
- **Never plain `[hidden]` on this host**: the inherited `hidden` model input swallows it and the host stays visible. Hide it with `[attr.hidden]="cond ? '' : null"`.

## Accessibility

**Built in:** a `label` renders through `ngx-decaf-label` linked by `for` to the field id (the field falls back to the translated `component.math_input.field` name when unlabeled); `aria-invalid` and `aria-describedby` follow the error and helper ids; focus uses the single inherited text-field indicator; the MathLive virtual keyboard close button has a translated label, `aria-keyshortcuts="Escape"` and a 32px target.
**You must provide:** a visible `label` (or an equivalent accessible name), translated `placeholder`/`hint` keys (or `[translatable]="false"` with literal text), and the host action that saves or evaluates the LaTeX.

## API

<!-- api:start -->
### `ngx-decaf-math-input`

Class `DcfMathInputComponent` · entry `@decaf-ts/for-angular/math`.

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
| `size` | `InputFieldSize` | `ElementSizes.large` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IInputFieldTheme & IMathInputTheme>` | — | no |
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
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/math/components/math-input/README.md) and the [math entry README](../../../src/math/README.md).
