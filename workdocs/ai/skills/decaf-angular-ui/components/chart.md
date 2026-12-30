---
components:
  - selector: ngx-decaf-chart
    intent: Generic ECharts chart component; renders the line family and shares its behavior with the ECharts wrappers.
    triggers: [gráfico echarts genérico, gráfico base echarts, generic echarts chart, chart widget]
    notFor:
      - when: bars are needed
        use: ngx-decaf-bar-chart
      - when: slices of a total are needed
        use: ngx-decaf-pie-chart
      - when: an x/y point plot is needed
        use: ngx-decaf-scatter-chart
      - when: the ApexCharts look or the colors input is needed
        use: ngx-decaf-apex-chart
---

# chart

## Example

```html
<ngx-decaf-chart
  operation="READ"
  [config]="{ title: 'Monthly revenue', xField: 'month', yField: 'revenue' }"
  [data]="rows"
  [height]="320"
  (chartErrorEvent)="onChartError($event)"
/>
```

## Common mistakes

- `ngx-decaf-chart` renders the line family; use `ngx-decaf-bar-chart`, `ngx-decaf-pie-chart` or `ngx-decaf-scatter-chart` for those families.
- `data` is a one-way input here (not a model); direct rows take precedence over `dataset`.
- There is no `colors` input: colors follow the `--dcf-color-*` token chains.
- `CREATE` and `UPDATE` render the decorated configuration form above the chart; `READ` hides it.
- The `config` model also emits `configChange`; inherited `submitEvent` and `listenEvent` carry form events.
- `echarts` is an optional peer loaded on demand on the first render; install it only in apps that use the ECharts components. A failed load shows the load-error state and emits `chartErrorEvent` with the `Error` (loader failure as `cause`); the next render retries.

## Accessibility

**Built in:** canvas with `role="img"` and an accessible name from the title or the translated family label; `aria-details` links a visually hidden mapped data table (at most 200 rows, caption announces the full count); a polite live status region announces loading, empty results and load errors; translated empty state; palette tokens, dark mode, reduced motion and forced-colors decals.
**You must provide:** a meaningful `title` or the translated catalog keys, and `xField`/`yField` matching real row field names so the hidden table is readable.

## API

<!-- api:start -->
### `ngx-decaf-chart`

Class `DcfChartComponent` · entry `@decaf-ts/for-angular/charts`.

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
