---
components:
  - selector: ngx-decaf-layout
    intent: Metadata-driven responsive row and column layout for decorated child renderers.
    triggers: [layout de formulário, form layout, organizar campos em linhas, layout responsivo de campos]
    notFor:
      - when: simple static rows or columns of projected content
        use: ngx-decaf-flex
      - when: a complete form with submit handling
        use: ngx-decaf-crud-form
  - selector: ngx-decaf-grid
    intent: Responsive grid container that lays direct children out in rows and columns.
    triggers: [grade, grid, grade responsiva, colunas em grade, responsive grid]
    notFor:
      - when: a one-dimensional row of items
        use: ngx-decaf-flex
      - when: tabular data with headers and rows
        use: ngx-decaf-table
  - selector: ngx-decaf-flex
    intent: Flex container applying justify, align, direction, wrap and gap classes to its children.
    triggers: [linha flexível, flex, alinhar itens em linha, flex row]
    notFor:
      - when: a multi-column responsive grid
        use: ngx-decaf-grid
      - when: a single column cell inside a grid
        use: ngx-decaf-col
  - selector: ngx-decaf-col
    intent: Column cell with a width fraction, breakpoint, first-column and hidden states.
    triggers: [coluna, col, largura de coluna, column width]
    notFor:
      - when: the grid or flex container itself
        use: ngx-decaf-grid
---

# layout

## Example

```html
<ngx-decaf-layout
  [children]="definitions"
  [rows]="1"
  [cols]="2"
  gap="small"
  breakpoint="medium"
/>

<ngx-decaf-grid gap="small" [match]="true" className="mb-4">
  <ngx-decaf-col width="1-2" breakpoint="medium">Left</ngx-decaf-col>
  <ngx-decaf-col width="1-2" breakpoint="medium">Right</ngx-decaf-col>
</ngx-decaf-grid>
```

## Common mistakes

- Do not set `flexMode` by hand: `@uilayout` drives the layout (`colsMode` boolean -> flex, number -> grid).
- Never mutate the `children` input; the layout forwards decorated definitions unchanged.
- The raw fraction is the contract: `cols: 9` emits `dcf-width-1-9@m`; do not expect GCD reduction. Width classes exist only up to 6 columns: a fraction with a larger denominator matches no class, and `width.scss`'s `[class*="dcf-width"]` rule gives the column `width: 100%` (the whole row), so keep `cols` and flex weights at 6 or below.
- `ngx-decaf-col` passes resolved fractions through; only `half`/`full` map for standalone use.
- In grid mode a child whose row exceeds `cols` lands in the last declared row; only flex mode with a single row grows.

## Accessibility

**Built in:** Layout/grid/flex/col render no Ionic elements; row titles render as translated full-width columns; child components keep their own accessibility contracts.

**You must provide:** Translated row title keys, meaningful structure inside cells, and an accessible reading order in the declared rows.

## API

<!-- api:start -->
### `ngx-decaf-layout`

Class `DcfLayoutComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `breakpoint` | `UIMediaBreakPointsType \| string \| undefined` | `UIMediaBreakPoints.MEDIUM` | no |
| `cardBody` | `'default' \| 'small' \| 'blank'` | `'default'` | no |
| `cardType` | `'clear' \| 'shadow'` | `'clear'` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `UIModelMetadata[] \| IComponentProperties[] \| FieldDefinition[] \| KeyValue[] \| undefined` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `cols` | `number \| string[]` | `1` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `flexMode` | `boolean` | `false` | no |
| `gap` | `LayoutGridGap \| string` | `LayoutGridGaps.collapse` | no |
| `grid` | `boolean` | `true` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `maxColsLength` | `number` | `6` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `page` | `number` | `1` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormParent \| undefined` | `undefined` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| KeyValue[] \| string[]` | `1` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<ILayoutTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |
| `wrapItems` | `boolean` | `false` | no |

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
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-grid`

Class `DcfGridComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `bordered` | `boolean` | `false` | no |
| `childWidth` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `divider` | `boolean` | `false` | no |
| `gap` | `LayoutGridGap \| string` | `'small'` | no |
| `match` | `boolean` | `false` | no |
| `theme` | `Partial<IGridTheme>` | — | no |

### `ngx-decaf-flex`

Class `DcfFlexComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `align` | `'stretch' \| 'top' \| 'middle' \| 'bottom' \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `direction` | `'row' \| 'row-reverse' \| 'column' \| 'column-reverse' \| undefined` | — | no |
| `gap` | `LayoutGridGap \| string` | `''` | no |
| `justify` | `'left' \| 'center' \| 'right' \| 'between' \| 'around' \| undefined` | — | no |
| `theme` | `Partial<IFlexTheme>` | — | no |
| `wrap` | `'wrap' \| 'nowrap' \| 'wrap-reverse' \| undefined` | — | no |

### `ngx-decaf-col`

Class `DcfColComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `breakpoint` | `UIMediaBreakPointsType \| string` | `'medium'` | no |
| `className` | `string` | `''` | no |
| `first` | `boolean` | `false` | no |
| `hidden` | `boolean` | `false` | no |
| `theme` | `Partial<IColTheme>` | — | no |
| `width` | `string` | `''` | no |

<!-- api:end -->

## More

See the [layout README](../../../src/lib/components/layout/README.md), the [col README](../../../src/lib/components/layout/col/README.md), the [flex README](../../../src/lib/components/layout/flex/README.md) and the [grid README](../../../src/lib/components/layout/grid/README.md).
