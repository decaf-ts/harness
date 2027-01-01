---
components:
  - selector: ngx-decaf-tab
    intent: Accessible tab widget with a tab list and projected or template-driven tab panels.
    triggers: [abas de conteúdo, painel em abas, content tabs, tabbed panel]
    notFor:
      - when: a multi-step form with validation is needed
        use: ngx-decaf-crud-wizard
      - when: collapsible form groups are needed
        use: ngx-decaf-fieldset
      - when: a navigation sidebar is needed
        use: ngx-decaf-menu
---

# tab

## Example

```html
<ngx-decaf-tab
  [items]="tabs"
  [(activeIndex)]="active"
  position="top"
  mode="default"
  (tabChangeEvent)="onTab($event)"
>
  <ng-template dcfTabPanel let-item let-index="index">
    <p>{{ item.title | translate }}</p>
  </ng-template>
</ngx-decaf-tab>
```

## Common mistakes

- The output is `tabChangeEvent`, not `tabChange`; it emits `{ index, item }` once when a different enabled tab activates.
- Item titles are direct translation keys; no locale prefix is added.
- Without the `dcfTabPanel` template, projected content renders once and stays mounted; its panel id and label follow the selected tab.
- The optional `handler` runs after `tabChangeEvent` emission with `(index, item)`.
- Disabled tabs are `aria-disabled` and native `disabled`, and keyboard navigation skips them.
- `ariaLabel` names the `tablist` (translation key or raw text); omitted, no `aria-label` is rendered.
- With no selection (`activeIndex` negative or out of range) no tab is selected and the first enabled tab keeps the only tab stop.

## Accessibility

**Built in:** `role="tablist"`/`tab`/`tabpanel` with `aria-controls`, `aria-selected`, `aria-orientation`; optional `ariaLabel` on the tab list; roving `tabindex="0"` on the selected tab or, with no selection, the first enabled tab; WAI-ARIA keyboard (arrows wrap and skip disabled, Home/End, Enter/Space); per-mode visible focus; empty fallback panel is `empty:hidden`; every `aria-controls`/`aria-labelledby` resolves and hidden panels stay unfocusable.
**You must provide:** tab `items` with title keys, unique panel content or template, `position`/`mode`, and a `handler` when activation needs side effects.

## API

<!-- api:start -->
### `ngx-decaf-tab`

Class `DcfTabComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeIndex` | `number` | `0` | no |
| `ariaLabel` | `string \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `handler` | `UIFunctionLike` | — | no |
| `items` | `ITabItem[]` | `[]` | no |
| `mode` | `TabMode` | `'default'` | no |
| `position` | `TabPosition` | `'top'` | no |
| `theme` | `Partial<ITabTheme>` | — | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `activeIndexChange` | `number` |
| `tabChangeEvent` | `{ index: number; item: ITabItem }` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/tab/README.md).
