# rows

`<ngx-decaf-harness-settings-rows [rows]="...">` (`DcfHarnessSettingsRowsComponent`): the infinite list of the library
(`ngx-decaf-list`, type `infinite`) around the rows of a settings list. Used by Commands, Skills, Hooks and the models
of a provider.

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
- **Do not regress:** the first page is 60 rows, taller than the window. The library loads more only on a scroll, so a
  first page that fits would leave the other rows out of reach.
- **One list for each page:** two lists both load at the end of the page, so the first would hide its last rows. With
  several cards use `harnessSettingsRowsClass`. Hooks has two today and stays: its second list is short.
- `restart()` goes back to the first page, and to the top of its box when the list has one, when the rows are other ones;
  `showAll()` draws every row.

Spec: `rows.component.spec.ts`.

## When to use it

The infinite list of a settings list (Commands, Skills, Hooks, provider models): the library
`ngx-decaf-list` around the rows of the caller, so the page scrolls and loads the next rows.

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
- A list inside a window gives a box in `theme.scroller`; on a page the page itself scrolls.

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
| `refreshing` | `boolean` | `false` | no |
| `rows` | `readonly object[]` | — | yes |
| `theme` | `Partial<IHarnessSettingsRowsTheme>` | — | no |
| `uid` | `string` | `'dcf-harness-settings-rows-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
