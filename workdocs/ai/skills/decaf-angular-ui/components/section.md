---
components:
  - selector: ngx-decaf-section
    intent: Themed section wrapper around a decorated layout, without form semantics.
    triggers: [seção, section, bloco de layout, área da página com título]
    notFor:
      - when: a card surface for arbitrary content
        use: ngx-decaf-card
      - when: a grouped form fieldset
        use: ngx-decaf-fieldset
---

# section

## Example

```html
<ngx-decaf-section
  title="Filters"
  [children]="definitions"
  [cols]="2"
  [framed]="true"
  [outline]="true"
  [padding]="'small'"
/>
```

## Common mistakes

- In `flexMode`, `auto` columns keep their content width at every size and a `ngx-decaf-card-title` sharing its row loses its bottom margin, so inline buttons centre on the title.
- A `@uichild` replaces the linked model's props wholesale: declare `className`, `flexMode`, `match`, `framed` and other section knobs on the `@uichild` props, not only on the child model's `@uilayout`.
- Never list `ngx-decaf-section` in `providers` or `static ngxProviders`; it registers through `@Dynamic()` from the barrel.
- The layout always renders in `read` operation; the section is presentation only.
- The uid is bound only on the host element; the inner `<section>` carries no id.

## Accessibility

**Built in:** Renders a semantic `<section>` with the host id, forwards the layout `title` as a translated heading, and applies no form semantics.

**You must provide:** A meaningful `title` when the section forms a landmark, and translated title keys.

## API

<!-- api:start -->
### `ngx-decaf-section`

Class `DcfSectionComponent` · entry `@decaf-ts/for-angular`.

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
| `centered` | `boolean` | `true` | no |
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
| `framed` | `boolean` | `false` | no |
| `fullscreen` | `boolean` | `false` | no |
| `gap` | `FormLayoutGap \| undefined` | `FormLayoutGaps.small` | no |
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
| `outline` | `boolean \| undefined` | `undefined` | no |
| `padding` | `SectionPadding \| undefined` | `undefined` | no |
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
| `rounded` | `boolean \| undefined` | `undefined` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| KeyValue[] \| string[]` | `1` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showCancelButton` | `boolean \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `target` | `HTMLFormTarget` | `'_self'` | no |
| `theme` | `Partial<ISectionTheme>` | — | no |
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

See the [component README](../../../src/lib/components/section/README.md).
