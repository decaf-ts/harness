---
components:
  - selector: ngx-decaf-graph-home
    internal: true
---

# graph-home

## Example

```html
<ngx-decaf-graph-home />
```

## Common mistakes

- Shipping it as-is: the three tab panels currently render placeholder card text (`aaa`, `bbb`, `ccc`) that must be replaced with real content.
- Expecting inputs or outputs to switch tabs: the component has none; `selectTab()` is only callable programmatically.

## Accessibility

**Built in:** The tab strip is a `role="tablist"` with `role="tab"` buttons carrying `aria-selected`, and the content section is a `role="tabpanel"`.
**You must provide:** real panel content, an accessible name for the tab panel (`aria-label` or `aria-labelledby`), translated tab labels (currently static English), and arrow-key roving between tabs.

## API

<!-- api:start -->
### `ngx-decaf-graph-home`

Class `GraphHomeComponent` · entry `@decaf-ts/for-angular/diagrams` · internal part.

No inputs or outputs.

<!-- api:end -->

## More

See the [component README](../../../src/diagrams/components/graph/components/home/README.md).
