---
components:
  - selector: ngx-decaf-image
    intent: Single image with optional caption figure and width control.
    triggers: [imagem, image, foto, figura com legenda, picture]
    notFor:
      - when: several images in a grid
        use: ngx-decaf-image-grid
  - selector: ngx-decaf-image-grid
    intent: Responsive one-to-three column image grid over an images array with optional captions.
    triggers: [grade de imagens, image grid, galeria de imagens, collage de fotos]
    notFor:
      - when: a single image
        use: ngx-decaf-image
      - when: a fixed demo layout
        use: ngx-decaf-responsive-image
  - selector: ngx-decaf-responsive-image
    intent: Fixed-layout responsive image demo that renders hard-coded SVG assets.
    triggers: [imagem responsiva de exemplo, responsive image demo, imagem fixa responsiva]
    notFor:
      - when: consumer-supplied image sources
        use: ngx-decaf-image
  - selector: ngx-decaf-two-column-image-grid
    intent: Fixed two-column image grid demo that renders hard-coded SVG assets.
    triggers: [grade de imagens em duas colunas, two-column image grid, galeria demonstrativa de duas colunas]
    notFor:
      - when: a data-driven image grid
        use: ngx-decaf-image-grid
  - selector: ngx-decaf-three-column-image-grid
    intent: Fixed three-column image grid demo that renders hard-coded SVG assets.
    triggers: [grade de imagens em três colunas, three-column image grid, galeria demonstrativa de três colunas]
    notFor:
      - when: a data-driven image grid
        use: ngx-decaf-image-grid
---

# image

## Example

```html
<ngx-decaf-image src="assets/hero.jpg" alt="Team photo" caption="Our team" [width]="480" />
<ngx-decaf-image-grid
  [images]="[{ src: 'a.jpg', alt: 'A' }, { src: 'b.jpg', alt: 'B', caption: 'B caption' }]"
  [columns]="2"
/>
```

## Common mistakes

- The grid tracks by `image.src`; duplicate `src` values break Angular's `@for` uniqueness.
- The subfolder variants are hard-coded demos with hard-coded assets; use `ngx-decaf-image` or `ngx-decaf-image-grid` for real content.
- `width` sets the `<img>` attribute and drops `w-full`; non-numeric strings have undefined rendering behavior.
- `alt` is never replaced by the caption; a missing `alt` renders as an empty string.
- The subfolder variants accept only the `theme` override input.

## Accessibility

**Built in:** `alt` is forwarded to every rendered `<img>`; a non-empty caption renders a semantic `<figure>` and `<figcaption>`.

**You must provide:** A meaningful `alt` for informative images (empty for decorative ones), and caption text that is not the only description of the image.

## API

<!-- api:start -->
### `ngx-decaf-image`

Class `DcfImageComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `alt` | `string` | `''` | no |
| `caption` | `string` | `''` | no |
| `className` | `string` | `''` | no |
| `loading` | `'eager' \| 'lazy'` | `'lazy'` | no |
| `src` | `string` | — | yes |
| `theme` | `Partial<IImageTheme>` | — | no |
| `width` | `unknown` | — | no |

### `ngx-decaf-image-grid`

Class `DcfImageGridComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `columns` | `1 \| 2 \| 3` | `2` | no |
| `images` | `{ src: string; alt?: string; caption?: string }[]` | — | yes |
| `loading` | `'eager' \| 'lazy'` | `'lazy'` | no |
| `theme` | `Partial<IImageGridTheme>` | — | no |

### `ngx-decaf-responsive-image`

Class `DcfResponsiveImageComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `theme` | `Partial<IResponsiveImageTheme>` | — | no |

### `ngx-decaf-two-column-image-grid`

Class `DcfTwoColumnImageGridComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `theme` | `Partial<ITwoColumnImageGridTheme>` | — | no |

### `ngx-decaf-three-column-image-grid`

Class `DcfThreeColumnImageGridComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `theme` | `Partial<IThreeColumnImageGridTheme>` | — | no |

<!-- api:end -->

## More

See the [image README](../../../src/lib/components/image/README.md), the [responsive-image README](../../../src/lib/components/image/responsive-image/README.md), the [two-column-image-grid README](../../../src/lib/components/image/two-column-image-grid/README.md) and the [three-column-image-grid README](../../../src/lib/components/image/three-column-image-grid/README.md).
