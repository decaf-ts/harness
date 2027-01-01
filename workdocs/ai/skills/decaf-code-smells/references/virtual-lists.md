# Virtual lists (S5)

## S5 - hand-rolled windowing of a long list

**Signal.** A template or component that slices a list by the container `scrollTop` / `clientHeight`,
builds its own top and bottom spacer `div`s, measures rows with a private `ResizeObserver`, or pulls
Angular CDK `cdk-virtual-scroll-viewport` for a list of rows with variable heights.

**Why.** That code re-derives keyed height measurement, spacer math, scroll container discovery
(`ion-content`'s real scroller lives behind `getScrollElement()` or its shadow `.inner-scroll`),
focus preservation and offset tracking for content above the list, and each copy gets one of those
wrong (rows jump after a filter, keyboard focus dies while scrolling, content above a changing header
shifts the window). The library already ships the directive and needs no CDK dependency.

**Fix.** Render the rows with `*dcfVirtualFor` (`src/lib/directives/virtual-for/README.md`):

```html
<div class="h-96 overflow-y-auto">
  <div *dcfVirtualFor="let row of rows(); key: keyOf; estimate: 48; overscan: 200">
    {{ row.label }}
  </div>
</div>
```

- `keyOf` is an arrow property returning a stable, unique identity (`row.id`); keys are stringified,
  so `1` and `'1'` collide. Do not use the list index, or a filter keeps the old row's height.
- Do not wrap the row element: the directive inserts embedded views and spacers as direct siblings
  of its template anchor; wrap the scroll container instead.
- `ion-content` with a closed shadow root needs `scroller: <element>`; the directive cannot reach a
  closed shadow tree.
- `#vf="dcfVirtualFor"` exposes `scrollTo(key: string): boolean`; an unknown key leaves the scroll
  untouched and returns `false`.
- Pure helpers (`windowRange`, `rowOffset`, `rowHeight`, `VirtualRowObserver`) are exported from the
  library barrel for migrating an existing hand-rolled list; prefer the directive itself.

Reference implementation: [`virtual-for.directive.ts`](../../../../../src/lib/directives/virtual-for/virtual-for.directive.ts),
[`virtual-list.ts`](../../../../../src/lib/directives/virtual-for/virtual-list.ts), story
[`virtual-for.stories.ts`](../../../../../src/lib/directives/virtual-for/virtual-for.stories.ts) and
contracts in [`README.md`](../../../../../src/lib/directives/virtual-for/README.md). Specs:
`virtual-for.directive.spec.ts` and `virtual-list.spec.ts`.
