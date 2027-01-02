---
components:
  - selector: ngx-decaf-ascii
    intent: Renders an animated ASCII-art piece on a <pre> or <canvas> surface.
    triggers: [arte ASCII, ascii art, animação em ascii, texto ascii animado, ascii piece]
    notFor:
      - when: rendering plain text as block letters as a banner
        use: ngx-decaf-ascii-banner
  - selector: ngx-decaf-ascii-banner
    intent: Draws text as an ASCII block-letter banner using the ascii renderer.
    triggers: [banner ascii, texto em letras ascii, ascii banner, título em ascii, letreiro ascii]
    notFor:
      - when: rendering a named or custom ASCII piece instead of text
        use: ngx-decaf-ascii
---

# ascii

## Example

```html
<ngx-decaf-ascii piece="donut" label="Donut" />
<ngx-decaf-ascii [piece]="rust" [options]="{ text: 'hello' }" />
<ngx-decaf-ascii piece="night-coast" [mono]="true" [fps]="12" />

<ngx-decaf-ascii-banner text="hello" [options]="{ color: '#f97316', shadow: 'rounded' }" />
<ngx-decaf-ascii-banner text="hello" [color]="['#f97316', '#f778ba']" effect="type" />
```

## Common mistakes

- Import the `/ascii` entry (`@decaf-ts/for-angular/ascii`) where the component is used: the
  components register themselves through `@Dynamic()` when the entry is evaluated.
- `piece` accepts a piece object or a piece name; a string name loads lazily, and stale loads after
  a change or destroy are ignored.
- A coloured piece draws on `<canvas>` unless `mono` forces a `<pre>`; `fps` overrides
  `options.fps`.
- `options` is compared through `JSON.stringify`; values that do not survive JSON serialization are
  not forwarded and circular options fall back to empty options.
- In `ngx-decaf-ascii-banner`, individual `banner()` inputs override the same key in `options`
  (shallow merge). Text the selected font cannot draw logs a warning and renders nothing.

## Accessibility

**Built in:** the rendered `<pre>`/`<canvas>` has `role="img"` and an `aria-label` accessible name
(defaults to the loaded piece `meta.name`, the banner name, or the requested name while loading).
**You must provide:** a meaningful `label` whenever the piece name is not descriptive enough.

## API

<!-- api:start -->
### `ngx-decaf-ascii`

Class `DcfAsciiComponent` · entry `@decaf-ts/for-angular/ascii`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `fps` | `number \| undefined` | `undefined` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `label` | `string \| undefined` | `undefined` | no |
| `locale` | `string` | `''` | no |
| `mono` | `boolean` | `false` | no |
| `options` | `MountOptions \| undefined` | `undefined` | no |
| `piece` | `AsciiPieceInput \| null \| undefined` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<IAsciiTheme>` | — | no |
| `uid` | `string` | `'dcf-ascii-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

### `ngx-decaf-ascii-banner`

Class `DcfAsciiBannerComponent` · entry `@decaf-ts/for-angular/ascii`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `color` | `BannerOptions['color']` | `undefined` | no |
| `effect` | `BannerOptions['effect']` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `fill` | `BannerOptions['fill']` | `undefined` | no |
| `font` | `BannerOptions['font']` | `undefined` | no |
| `fps` | `number \| undefined` | `undefined` | no |
| `gap` | `BannerOptions['gap']` | `undefined` | no |
| `glint` | `BannerOptions['glint']` | `undefined` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `label` | `string \| undefined` | `undefined` | no |
| `locale` | `string` | `''` | no |
| `max` | `BannerOptions['max']` | `undefined` | no |
| `mono` | `boolean` | `false` | no |
| `name` | `BannerOptions['name']` | `undefined` | no |
| `options` | `BannerOptions` | — | no |
| `pad` | `BannerOptions['pad']` | `undefined` | no |
| `pixel` | `BannerOptions['pixel']` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `shadow` | `BannerOptions['shadow']` | `undefined` | no |
| `shadowColor` | `BannerOptions['shadowColor']` | `undefined` | no |
| `size` | `BannerOptions['size']` | `undefined` | no |
| `speed` | `BannerOptions['speed']` | `undefined` | no |
| `text` | `string` | `''` | no |
| `theme` | `Partial<IAsciiBannerTheme>` | — | no |
| `type` | `BannerOptions['type']` | `undefined` | no |
| `uid` | `string` | `'dcf-ascii-banner-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
