---
author: claude-code/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
date: 2026-12-24
status: open
---

# Apex charts of the library: lone points, values of a stack and values of a donut

For the library `@decaf-ts/for-angular`, entry `charts` (`components/apex/apex-options`, `buildApex*Options`). Found while completing the `chart` node of Gen UI. Read in the source of the library and of ApexCharts 8.10.1, not confirmed in a browser. No public input of the chart components changes any of these.

| # | What | Where | Wanted |
|:--|:--|:--|:--|
| 1 | A point of a line with a gap at both sides has no segment, and `markers.size` is fixed at 0. ApexCharts may add its own dot for such a point (`showNullDataPoints`), of 1 px radius at these stroke widths | `buildApexLineOptions` | A marker for a lone point, or a `markers` option |
| 2 | `dataLabels.enabled` is fixed at `false`, so the value cannot be printed inside a stacked segment | `buildApexBarOptions` | An option for the labels, hidden where the segment is short |
| 3 | The tooltip of a stacked bar shows the segment only | `buildApexBarOptions` | The total of the category too |
| 4 | The legend of a donut shows names, with no value or percentage | `buildApexPieOptions` | An option to show both |

## The table for screen readers

`tableRows` stops at 200 rows. This is announced: the caption has `component.chart.table_truncated` ("Showing 200 of 240 rows"), in English and Portuguese, and `chart/colors.spec.ts` checks it. What is missing is a way to reach the other rows: a `chart` of 8 series and 60 points has 480. Wanted: an input for the limit.

## Until then

Gen UI lists the lone points under the chart (`lone` of `seriesRows`, `plugins/gen-ui/src/ui/helpers/chart-view.ts`), and `SKILL.md` no longer promises 2, 3 and 4. When the library has them, remove the list, restore the text of the skill and update PARITY.md.

## Decision of the owner

2026-12-25: no full parity, the reference uses another chart engine (ours is Apex); only bugs are fixed. Item 1 (lone point not visible) is being fixed in the library. Items 2, 3 and 4 and the limit of the table for screen readers are not done.
