---
block: detail-with-tabs
intent: A record detail screen whose sections switch through a tab component.
triggers: [detalhe com abas, abas de detalhe, detalhes em abas, detail with tabs, tabbed detail, record tabs]
uses: [ngx-decaf-container, ngx-decaf-card, ngx-decaf-tab, ngx-decaf-empty-state, ngx-decaf-button]
editable: [tab items, panel content, translate keys]
leaveAlone: [the dcfTabPanel template]
---

# detail-with-tabs

A detail card with tabs. The content of each tab lives in the `<ng-template dcfTabPanel>` inside
`ngx-decaf-tab`, which renders it in the panel that each tab controls. Content placed after the tag instead is
outside every `tabpanel`.

`items[].title` is a translation key; `[(activeIndex)]` follows the selected tab.

Copy `template.html` and the members of `block.component.ts` it reads. When the record is still loading, use the
loading block. See the `decaf-angular-pages` and `decaf-angular-renderer` skills for the page model form.
