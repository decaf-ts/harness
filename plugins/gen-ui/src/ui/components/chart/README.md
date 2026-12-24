# DcfHarnessGenUiChartComponent (`ngx-decaf-harness-gen-ui-chart`)

Draws the `echart` node of a generated block. The type name stays because saved conversations hold it.

```html
<ngx-decaf-harness-gen-ui-chart [node]="node" [state]="state" />
```

| Node | Drawn as |
|:--|:--|
| `bar` (also no preset) | `ngx-decaf-apex-bar-chart` |
| `line`, `bigline` / `area` | `ngx-decaf-apex-line-chart`, plain / filled |
| `pie`, `radar`, `gauge` | pie, radar, radial (half gauge) |
| `scatter`, `funnel`, `heatmap`, `treemap` | the Apex component of the family |
| `sankey`, `graph`, `wordCloud` | a table of `links`, `series` or `data` under the title |
| only a raw `option` | the title and a notice that the format is no longer drawn |

The conversion is the pure `chartView` of `../../helpers/chart-view`. Series colours are the node `palette`,
else the colours of the node when every mark has one, else the kit palette. The Apex components are used only
inside `@defer`; a failure to load or to draw shows the `chart.failed` notice.
