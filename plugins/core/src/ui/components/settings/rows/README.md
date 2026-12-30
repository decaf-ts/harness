# rows

`<ngx-decaf-harness-settings-rows [rows]="...">` (`DcfHarnessSettingsRowsComponent`): the infinite list of the library
(`ngx-decaf-list`, type `infinite`) around the rows of a settings list. Used by Commands, Skills, Hooks, Projects and
the models of a provider; the agents picker draws it in a window, with a box.

```html
<ngx-decaf-harness-settings-rows #list [rows]="rows()">
  @for (row of rows() | slice: 0 : list.count(); track row.id) {
    <div role="listitem"><ngx-decaf-harness-settings-item [theme]="rowTheme" ... /></div>
  }
</ngx-decaf-harness-settings-rows>
```

- Draw it only when there are rows: the empty and loading states are of the caller.
- Each row is a `role="listitem"`: the list element is a `role="list"`.
- **Do not regress:** the rows are drawn from the live data of the caller, never from what the library list holds. The
  library reads its data once, and appends duplicates when an infinite list is refreshed.
- The page scrolls; the list has no scroll box of its own. The class `ion-content-scroll-host` is added only when the
  caller gives a box in `theme.scroller` (a list inside a window); with it the infinite scroll of the library listens
  to that box and not to the page.
- A box still clips: a menu, select panel or tooltip opened from a row needs the top layer or an overlay.
- **Do not regress:** the library loads more only on a scroll. While there are more rows and the scroll host (the page
  `ION-CONTENT` or the box of `theme.scroller`) does not overflow, the component asks for the next page by itself and
  stops as soon as the host overflows; it checks again on window resize and loads nothing while the host is hidden or
  has zero height. The auto-fill is bounded: a refresh that does not grow the count stops it until the rows, the
  viewport or `restart()` changes. This keeps a shorter `pageSize` (the provider models use 12) reachable on a tall
  window: 12 rows stay the first page on a normal one.
- **One list for each page:** two lists both load at the end of the page, so the first would hide its last rows. With
  several cards use `harnessSettingsRowsClass`. Hooks has two today and stays: its second list is short.
- `restart()` goes back to the first page, and to the top of its box when the list has one, when the rows are other ones;
  `showAll()` draws every row.

Spec: `rows.component.spec.ts`.

## A list read by page

A list that grows (the conversations of Archived, and anything use makes) is asked page by page: the server searches,
filters, orders and counts. Give `total`, `moreError` and `(moreEvent)`; without `total` every caller stays as it is.

```html
<ngx-decaf-harness-settings-rows #list [rows]="rows()" [total]="total()" [moreError]="moreError()" (moreEvent)="more()">
  @for (row of rows() | slice: 0 : list.count(); track row.id) {
    <div role="listitem"><ngx-decaf-harness-settings-item [label]="row.label" /></div>
  }
</ngx-decaf-harness-settings-rows>
```

- The library list counts its pages on `rows` plus an empty place for each row not read. So the same scroll of the page
  that drew more rows now also asks for them: `moreEvent` fires when `count()` passes the rows there are, and again after
  each answer while rows are still missing. The caller ignores it while it reads.
- With `moreError` set, `moreEvent` fires only on Retry: a server that is down is not asked in a loop. The wait and the
  failure of the next page are drawn after the rows, in `theme.state`; the first page is the business of the card.
- `restart()` holds `moreEvent` until the list is back on its first page.
- `HARNESS_SETTINGS_ROWS_PAGE` (60) is the default of `pageSize`; give `pageSize` to draw another number of rows at
  first and add that many on each scroll. While the first page fits a visible scroll host, more pages are added by
  themselves until it overflows, and checked again on resize.

## When to use it

The infinite list of a settings list (Commands, Skills, Hooks, provider models): the library
`ngx-decaf-list` around the rows of the caller, so the page scrolls and loads the next rows. For a list that grows give
`total`, `moreError` and `(moreEvent)`.

## Words

lista de configurações, lista infinita, lista paginada, linhas de configuração, settings list, infinite list, settings rows

## Not for

- A short static list that fits on one screen: `ngx-decaf-list` or a plain `@for`.
- The empty or loading state of the list: the caller draws `ngx-decaf-harness-settings-empty`.
- A table with columns: the library table components.

## Example

```html
<ngx-decaf-harness-settings-rows #list [rows]="rows()">
  @for (row of rows() | slice: 0 : list.count(); track row.id) {
    <div role="listitem"><ngx-decaf-harness-settings-item [label]="row.label" /></div>
  }
</ngx-decaf-harness-settings-rows>
```

## Common mistakes

- Draw it only when there are rows; empty and loading states are the caller's.
- Each row must be a `role="listitem"`; the list element is `role="list"`.
- Do not rely on the library list copy of the data; rows come from the live data of the caller.
- Call `restart()` when another set of rows is given.
- One list for each page: two lists both load at the end of the page, so the first would hide its last rows; with
  several cards use `harnessSettingsRowsClass`.
- A list inside a window gives a box in `theme.scroller`; on a page the page itself scrolls. A box still clips: a menu, select panel or tooltip opened from a row needs the top layer or an overlay.

## Accessibility

**Built in:** the list is a `role="list"` whose rows must be `role="listitem"`, and the infinite scroll listens to the
page (or to the `ion-content-scroll-host` box the caller gives in `theme.scroller`). `showAll()` is a public method
that turns off `loadMoreData` and draws every row, such as after adding one at the end; callers decide
when to use it. **You must provide:** the `role="listitem"` on every row and the translated text of
the rows.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `""` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `""` | no |
| `moreError` | `string \| null` | — | no |
| `pageSize` | `number` | `HARNESS_SETTINGS_ROWS_PAGE` | no |
| `refreshing` | `boolean` | `false` | no |
| `rows` | `readonly object[]` | — | yes |
| `theme` | `Partial<IHarnessSettingsRowsTheme>` | — | no |
| `total` | `number \| undefined` | — | no |
| `uid` | `string` | `'dcf-harness-settings-rows-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `moreEvent` | `void` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
