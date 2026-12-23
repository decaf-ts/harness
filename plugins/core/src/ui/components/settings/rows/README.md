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
- **Do not regress:** the page of 50 rows is taller than a 4K window. The library loads more only on a scroll, so a
  first page that fits would leave the other rows out of reach.
- `restart()` goes back to the first page when the rows are other ones; `showAll()` draws every row.

Spec: `rows.component.spec.ts`.
