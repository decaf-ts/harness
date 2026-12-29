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

## Accessibility

**Built in:** `role="tablist"`/`tab`/`tabpanel` with `aria-controls`, `aria-selected`, `aria-orientation`; roving `tabindex="0"`; WAI-ARIA keyboard (arrows wrap and skip disabled, Home/End, Enter/Space); per-mode visible focus; empty fallback panel is `empty:hidden`.
**You must provide:** tab `items` with title keys, unique panel content or template, `position`/`mode`, and a `handler` when activation needs side effects.

## API

<!-- api:start -->
### `ngx-decaf-tab`

Class `DcfTabComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeIndex` | `number` | `0` | no |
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
