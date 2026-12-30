---
components:
  - selector: ngx-decaf-pie-chart
    intent: ECharts pie chart showing each row's share of a total.
    triggers: [gráfico de pizza, gráfico de setores, pie chart, participação por categoria]
    notFor:
      - when: the ApexCharts donut with the total in the hole is required
        use: ngx-decaf-apex-pie-chart
      - when: comparing values side by side as bars
        use: ngx-decaf-bar-chart
      - when: showing proportional tiles in a rectangle
        use: ngx-decaf-apex-treemap-chart
---

# pie-chart

## Example

```html
<ngx-decaf-pie-chart
  operation="READ"
  [config]="{ title: 'Revenue by region', nameField: 'category', valueField: 'total' }"
  [data]="rows"
  [height]="320"
  (chartErrorEvent)="onChartError($event)"
/>
```

## Common mistakes

- `data` is a one-way input; when set it wins over `dataset`, and a newer request discards an older load.
- `nameField` and `valueField` default to `name` and `value`; `radius` defaults to `'60%'`.
- There is no `colors` input: slices follow the palette token chains and receive decal patterns in dark and forced-colors modes.
- `CREATE` and `UPDATE` render the decorated configuration form above the chart; `READ` hides it.

## Accessibility

**Built in:** canvas with `role="img"` and an accessible name from the title or the translated chart-family label; `aria-details` links a visually hidden mapped data table (at most 200 rows, caption announces the full count); a polite live status region announces loading, empty results and load errors; translated empty state; palette tokens, dark mode, reduced motion and forced-colors decals.
**You must provide:** a meaningful `title` or the translated catalog keys, and `nameField`/`valueField` matching real row field names so the hidden table is readable.

## API

<!-- api:start -->
### `ngx-decaf-pie-chart`

Class `DcfPieChartComponent` · entry `@decaf-ts/for-angular/charts`.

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
| `config` | `ChartConfigInput` | `undefined` | no |
| `data` | `readonly unknown[]` | — | no |
| `dataset` | `ChartDatasetBinding` | — | no |
| `datasetQuery` | `VirtualDatasetQuery` | — | no |
| `deepMerge` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `flexMode` | `boolean \| undefined` | `undefined` | no |
| `fullscreen` | `boolean` | `false` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `height` | `number \| string` | `320` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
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
| `subType` | `string \| undefined` | — | no |
| `target` | `HTMLFormTarget` | `'_self'` | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `updateOn` | `FieldUpdateMode` | `'change'` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `chartErrorEvent` | `unknown` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `configChange` | `ChartConfigInput` |
| `configChangedEvent` | `ChartConfig` |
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
| `submitEvent` | `ICrudFormEvent` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/charts/components/echarts/chart/README.md).
