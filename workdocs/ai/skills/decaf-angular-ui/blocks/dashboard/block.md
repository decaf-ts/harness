---
block: dashboard
intent: A responsive grid of summary cards for an overview screen.
triggers: [dashboard, painel de indicadores, cards de resumo, tela inicial, overview cards, dashboard grid]
uses: [ngx-decaf-container, ngx-decaf-card-title, ngx-decaf-grid, ngx-decaf-col, ngx-decaf-card, ngx-decaf-badge, ngx-decaf-progress]
editable: [card content, translate keys, grid gap]
leaveAlone: [ngx-decaf-card-title.ariaLevel, ngx-decaf-progress.max]
---

# dashboard

Template block for a summary screen: a page title, a responsive `ngx-decaf-grid` of half-width
`ngx-decaf-col` cells (`width` is a fraction such as `1-2` or `1-3`), each holding an `ngx-decaf-card` with a metric, a badge and a progress bar.

`card.title` is translated by the card (`translatable`); `description` and the badge `content` are printed as
received, so the block translates them with the pipe.

Decaf way wiring: put `ngx-decaf-card-title` (`ariaLevel="1"` for the page title, `"2"` for
section headings) and the metrics grid into a page model (`@uichild` sections) rendered through
the default route page; the data comes from a service or repository owned by an
`NgxEventHandler`. See the `decaf-angular-pages` skill.

The `.ts` file only hosts the template for strict template compilation; do not copy it as an
app page.
