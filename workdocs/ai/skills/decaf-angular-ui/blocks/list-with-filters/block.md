---
block: list-with-filters
intent: A model-backed list with a filter builder above it.
triggers: [lista com filtros, listar com filtro, lista filtrável, list with filters, filtered list, filterable list]
uses: [ngx-decaf-container, ngx-decaf-filter, ngx-decaf-list]
editable: [the listed model, createItem, translate keys]
leaveAlone: [filterEvent and searchEvent wiring to the list]
---

# list-with-filters

A filtered list. `ngx-decaf-filter` builds an `IFilterQuery` from the `@index()` properties of the model and
`#list` receives it: `list.handleFilter($event)` queries the repository again, `list.handleSearch($event)` runs
the free-text search.

The list reads through the model repository, so the app must have an adapter registered. `filter` on the list is
a read-only input for another purpose and there is no `query` input: call the two methods.

To put the filter in a side panel, wrap it in `ngx-decaf-offcanvas` (`[(isOpen)]`, `[overlay]="true"`), close the panel
in the `filterEvent` handler and set `[disableSort]="true"` below about 500px of width: the sort picker shares the
row with the filter and cuts its chips.

A model with no `@index()` property makes the filter show a plain search bar.

Copy `template.html`, the fields of `block.component.ts` and use your own model in place of `product.model.ts`.
In a page model, do the same calls from an `NgxEventHandler` on the captured list (`decaf-angular-pages`).
