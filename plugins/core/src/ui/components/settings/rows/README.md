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
- The rows scroll in a box of their own (`scroller` in `theme.ts`), with a maximum height; a short list keeps its height. The
  class `ion-content-scroll-host` makes the infinite scroll of the library listen to that box and not to the page.
- **Do not regress:** the page of 40 rows is taller than the box can get. The library loads more only on a scroll, so a
  first page that fits would leave the other rows out of reach.
- **Do not regress:** the box clips. A menu, select panel or tooltip opened from a row needs the top layer or an overlay.
- `restart()` goes back to the first page and to the top when the rows are other ones; `showAll()` draws every row.

Spec: `rows.component.spec.ts`.

## When to use it

The infinite list of a settings list (Commands, Skills, Hooks, provider models): the library
`ngx-decaf-list` around the rows of the caller, with a scroll box of its own.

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
- Call `restart()` when another set of rows is given, and remember the box clips: menus need the top layer.

## Accessibility

**Built in:** the list is a `role="list"` whose rows must be `role="listitem"`, and the scroll box is
the `ion-content-scroll-host` the library infinite scroll listens to. `showAll()` is a public method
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
