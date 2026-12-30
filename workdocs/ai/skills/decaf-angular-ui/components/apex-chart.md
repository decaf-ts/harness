---
components:
  - selector: ngx-decaf-apex-chart
    intent: Base ApexCharts chart component; renders a bar chart by default and shares the Apex data, palette and form behavior.
    triggers: [gráfico apex genérico, gráfico base apex, apex base chart, apex chart]
    notFor:
      - when: the chart must render with ECharts
        use: ngx-decaf-chart
      - when: a bar chart is wanted directly
        use: ngx-decaf-apex-bar-chart
---

# apex-chart

## Example

```html
<ngx-decaf-apex-chart
  operation="READ"
  [config]="{ title: 'Monthly sales', xField: 'month', yField: 'sales' }"
  [data]="rows"
  [colors]="['#465fff', 'var(--dcf-color-danger)']"
  [height]="320"
  (chartErrorEvent)="onChartError($event)"
/>
```

## Common mistakes

- The base renders the `bar` family by default (`APEX_DEFAULT_TYPE`); pick the family wrapper instead of assuming a line chart.
- `apexcharts` is an optional peer loaded lazily on the first render; install it only in apps that use the Apex components.
- `data` is a writable model; a one-way `[data]` binding still works.
- `CREATE` and `UPDATE` render the decorated configuration form above the chart; `READ` hides it.
- Add `src/assets/theme/overrides/apexcharts.scss` to the consumer `angular.json` styles after `ionic.scss` for the `.apexcharts-*` rules.

## Accessibility

**Built in:** wrapper with `role="figure"` and the chart title or translated family name as accessible name; `aria-details` links a visually hidden mapped data table (at most 200 rows, caption announces the full count); a polite live status region announces loading, empty results and load errors; translated empty state. ApexCharts' accessibility layer stays enabled (`role="application"` with tabindex for keyboard navigation, legend items `role="button"` with `tabindex="0"`) and its labels are translated and rebuilt on language change. Dark palette follows `enableDarkMode`.
**You must provide:** a meaningful `title` or the translated catalog keys, and `xField`/`yField` matching real row field names so the hidden table is readable.

## API

<!-- api:start -->
### `ngx-decaf-apex-chart`

Class `DcfApexChartComponent` · entry `@decaf-ts/for-angular/charts`.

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
| `colors` | `readonly string[] \| undefined` | — | no |
| `cols` | `number \| string[]` | `1` | no |
| `config` | `ChartConfigInput \| ApexRadialChartConfig` | `undefined` | no |
| `data` | `readonly unknown[] \| undefined` | `undefined` | no |
| `dataset` | `ChartDatasetBinding` | — | no |
| `datasetQuery` | `VirtualDatasetQuery` | — | no |
| `deepMerge` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `flexMode` | `boolean \| undefined` | `undefined` | no |
| `fullscreen` | `boolean` | `false` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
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
| `configChange` | `ChartConfigInput \| ApexRadialChartConfig` |
| `configChangedEvent` | `ChartConfig` |
| `dataChange` | `readonly unknown[] \| undefined` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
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

See the [component README](../../../src/charts/components/apex/apex-chart/README.md).
