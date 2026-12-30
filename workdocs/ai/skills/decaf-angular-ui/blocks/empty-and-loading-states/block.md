---
block: empty-and-loading-states
intent: The loading, empty and populated states of a data view with consistent feedback.
triggers: [estado vazio, carregando, loading e vazio, sem resultados, empty state, loading state, skeleton list]
uses: [ngx-decaf-loading, ngx-decaf-spinner, ngx-decaf-empty-state, ngx-decaf-card]
editable: [messages, translate keys, button action]
leaveAlone: [ngx-decaf-empty-state.title, one indicator per flag]
---

# empty-and-loading-states

The states of a data view, one indicator per state:

1. `loading()`: the first read, shown inline with `ngx-decaf-spinner` (it has its own `role="status"`);
2. `saving()`: a blocking write, shown with the full-screen `ngx-decaf-loading` overlay;
3. empty: `ngx-decaf-empty-state` with a title, subtitle and action, translated by the component;
4. populated: the content card.

`message` on the overlay and `label` on the spinner are printed as received, so the block translates them.
The flags live in the `NgxEventHandler` in a page model; strings come from the app i18n catalogs.

Copy `template.html` and the signals of `block.component.ts`.
