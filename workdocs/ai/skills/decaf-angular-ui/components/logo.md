---
components:
  - selector: ngx-decaf-logo
    intent: Brand logo block switching between a collapsed icon and the expanded wordmark with title.
    triggers: [logotipo, logo, marca, brand logo, logo do app]
    notFor:
      - when: the whole top bar
        use: ngx-decaf-header
      - when: a plain wordmark text outside the menu brand block
        use: ngx-decaf-text
---

# logo

## Example

```html
<ngx-decaf-logo
  [collapsed]="collapsed()"
  title="Decaf App"
  alt="Decaf logo"
  subtitle="v1.0.0"
  iconSrc="assets/images/decaf-logo-icon.svg"
  logoSrc="assets/images/decaf-logo.svg"
  logoSrcDark="assets/images/decaf-logo-white.svg"
/>
```

## Common mistakes

- The collapsed hover/focus reveal needs a Tailwind `group` ancestor; the menu panel supplies it.
- Icon and wordmark are exclusive in every settled state (the crossfade uses `visibility`); do not render both at once. Opening reveals the full logo left to right.
- `collapsed` is a plain input and is not wired to `NgxMenuService`; the consumer passes the rail state.
- `alt` is independent from `title`; when omitted images fall back to `title || 'Logo'`, and an explicit empty `alt` stays empty.
- `iconSrc`, `logoSrc` and `logoSrcDark` are optional and fall back, in order, to the `logo` of `provideDecafEnvironment` (`icon`, `src`, `srcDark` then `src`) and then the built-in Decaf assets. Pass `logoSrcDark` together with `logoSrc`, or the dark scheme shows the environment/built-in logo.

## Accessibility

**Built in:** Images carry alternative text with a title fallback; light/dark sources follow `NgxMediaService`; the hidden layer leaves the accessibility tree through `visibility`; global reduced-motion guard.

**You must provide:** A meaningful `title` or explicit `alt`, the `group` ancestor when using the collapsed state, and your own asset paths only when you do not use the environment `logo` or the built-in assets.

## API

<!-- api:start -->
### `ngx-decaf-logo`

Class `DcfLogoComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `alt` | `string \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `collapsed` | `boolean` | `false` | no |
| `iconSize` | `LogoDimension \| undefined` | `undefined` | no |
| `iconSrc` | `string \| undefined` | `undefined` | no |
| `logoHeight` | `LogoDimension \| undefined` | `undefined` | no |
| `logoSrc` | `string \| undefined` | `undefined` | no |
| `logoSrcDark` | `string \| undefined` | `undefined` | no |
| `logoWidth` | `LogoDimension \| undefined` | `undefined` | no |
| `subtitle` | `string` | `''` | no |
| `theme` | `Partial<ILogoTheme>` | — | no |
| `title` | `string` | `''` | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/utils/logo/README.md).
