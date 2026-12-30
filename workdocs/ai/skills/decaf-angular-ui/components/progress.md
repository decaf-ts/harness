---
components:
  - selector: ngx-decaf-progress
    intent: Accessible determinate or indeterminate progress bar with optional label and palette rules.
    triggers: [barra de progresso, progress bar, progresso de upload, percentage bar, barra de porcentagem]
    notFor:
      - when: an indeterminate wait indicator
        use: ngx-decaf-spinner
      - when: an interactive numeric slider
        use: ngx-decaf-range
---

# progress

## Example

```html
<ngx-decaf-progress [value]="completed" [max]="total" label="Upload progress" ariaLabel="Upload progress" />
<ngx-decaf-progress [indeterminate]="true" ariaLabel="Loading results" />
```

## Common mistakes

- In indeterminate mode `aria-valuenow` and `aria-valuetext` are omitted and no percent label renders.
- Palette thresholds always use a 0-100 scale compared with the rounded displayed percent, even when `max` differs from 100.
- The first palette rule that matches wins; unparsable rules or empty colors are skipped.
- Class colors in `palette` must be emitted by the consumer's Tailwind build; hex values always apply.
- Keep exactly one fill color source per render: palette, gradient or default, never two.

## Accessibility

**Built in:** Inner track renders `role="progressbar"` with `aria-valuemin`, resolved `aria-valuemax`, determinate `aria-valuenow`/`aria-valuetext`, and `aria-label`/`aria-labelledby` (visible `label` fallback); invalid values clamp safely; the animated fill is `aria-hidden`.

**You must provide:** An accessible name through `ariaLabel` or `ariaLabelledBy`, translated `label`, and contrast-safe custom palette colors.

## API

<!-- api:start -->
### `ngx-decaf-progress`

Class `DcfProgressComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLabel` | `string \| undefined` | `undefined` | no |
| `ariaLabelledBy` | `string \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `gradient` | `boolean` | `false` | no |
| `indeterminate` | `boolean` | `false` | no |
| `label` | `string \| undefined` | `undefined` | no |
| `labelPosition` | `ProgressLabelPosition` | `'above'` | no |
| `locale` | `string` | `''` | no |
| `max` | `number` | `100` | no |
| `palette` | `IProgressPaletteEntry[]` | `[]` | no |
| `refreshing` | `boolean` | `false` | no |
| `size` | `ProgressSize` | `'default'` | no |
| `theme` | `Partial<IProgressTheme>` | — | no |
| `uid` | `string` | `''` | no |
| `value` | `number` | `0` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/progress/README.md).
