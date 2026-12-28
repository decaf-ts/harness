---
components:
  - selector: ngx-decaf-crud-wizard
    intent: Multi-step CRUD wizard that validates each page before navigation and submits the combined form.
    triggers: [assistente de etapas, formulário em etapas, multi-step form wizard, step form]
    notFor:
      - when: a single-page form is enough
        use: ngx-decaf-crud-form
      - when: tabs show independent content
        use: ngx-decaf-tab
---

# crud-wizard

## Example

```html
<ngx-decaf-crud-wizard
  [children]="steps"
  [pages]="3"
  [pageTitles]="titles"
  [paginated]="true"
  [startPage]="1"
  [handlers]="{ pageChange: savePage }"
  (pageEvent)="onPage($event)"
  (submitEvent)="onSubmit($event)"
>
  <ngx-decaf-button wizardActions fill="clear" [label]="'actions.save_draft'" (clickEvent)="saveDraft()" />
</ngx-decaf-crud-wizard>
```

To save each step before moving on, start from the [wizard-with-save-gate block](../blocks/wizard-with-save-gate/block.md).

## Common mistakes

- `startPage` is 1-based and clamped to the page range; `pages` as an array wins over `pageTitles`.
- Each child's `props.page` assigns it to a page; `[paginated]="false"` renders every section with a single submit.
- Next validates only the active group and does not advance while invalid; Back never validates and is disabled on page 1.
- In a modal child with `notifyOnInvalidSubmit`, an invalid final page emits `ComponentEventNames.ValidationError` instead of submitting; an invalid earlier page only shows its field errors.
- The final submit merges all page groups into one flat payload.
- `pageEvent` emits for each completed page (`completed: true`, that page's data only) and for each page shown after a Next/Back move (`completed: false`). In the sectioned mode there is one completed event, on Submit, with `page: 1` and the data of every section; read the merged payload from `submitEvent`.
- The optional page gate lives under the `handlers` key `pageChange` (`CRUD_WIZARD_PAGE_CHANGE_HANDLER`), not under `pageEvent`; `false`, a rejection or a synchronous throw keeps the page and typed data, while `true` or nothing moves on. An error is only logged: show the message yourself, without awaiting it. While a gate promise is pending Next and Back are disabled and the button shows a spinner.
- The gate runs on the last page too, before `submitEvent`, and again when the user goes back and completes the same page: save with an upsert.
- `wizardActions` (direct children, paginated mode only) places your actions between Back and Next on every page, with no wrapper. They sit inside the form, so a native button needs `type="button"`; the wizard does not disable them while the gate is pending. For a model-driven wizard put them inside `ngx-decaf-renderer`, where the attribute is not needed.

## Accessibility

**Built in:** translated `aria-label` on the steps nav; `aria-current="step"` on the active step badge; step titles and descriptions translated; Previous disabled on page 1; spinner while loading; the page-gate wait announces through the spinner status region and `aria-busy` on the form.
**You must provide:** a visible label or `ariaLabel` on every projected action; a visible message when the gate refuses a page; translated page title/description keys and the `locale` catalog keys `.previous`, `.next`, `.submit`, `.cancel`, `.saving` in both locales.

## API

<!-- api:start -->
### `ngx-decaf-crud-wizard`

Class `DcfCrudWizardComponent` · entry `@decaf-ts/for-angular`.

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
| `locale` | `string` | `'component.crud_wizard'` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `method` | `'get' \| 'post' \| 'event'` | `'event'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `notifyOnInvalidSubmit` | `boolean` | `false` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `page` | `number` | `1` | no |
| `pageTitles` | `CrudWizardSection[]` | `[]` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `paginated` | `boolean` | `true` | no |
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
| `startPage` | `number` | `1` | no |
| `subType` | `string \| undefined` | — | no |
| `target` | `HTMLFormTarget` | `'_self'` | no |
| `theme` | `Partial<ICrudWizardTheme>` | — | no |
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
| `pageEvent` | `ICrudWizardPageEvent` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `submitEvent` | `ICrudFormEvent` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/crud-wizard/README.md).
