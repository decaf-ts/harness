# DcfHarnessGenUiSvgComponent (`ngx-decaf-harness-gen-ui-svg`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The inline `svg` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`). An `svg` node carries raw SVG markup (`code`), an optional `title` and an optional `height`. The component runs the markup through `sanitizeSvg` — an element/attribute allowlist that is the security boundary — and only then bypasses Angular's HTML sanitizer so SVG presentation elements survive. Rejected markup renders a localized `image.failed` fallback.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-svg
  [code]="node.code"              <!-- string; default '' -->
  [title]="node.title ?? null"    <!-- string | null; default null -->
  [height]="node.height ?? null"  <!-- number | null; default null -->
/>
```

| Member           | Default        | Contract                                                                                                                                                                        |
| ---------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code`           | `''`           | Input; raw SVG markup, sanitized before rendering.                                                                                                                              |
| `title`          | `null`         | Input; rendered as the themed `figcaption` when provided.                                                                                                                     |
| `height`         | `null`         | Input; caps the drawing only: published as `--svg-max-height` on the figure and consumed as `max-height` by the injected `svg`. The figure has no height bound of its own and grows with the title and the drawing. |
| `fallback`       | `image.failed` | Localized fallback text resolved at construction.                                                                                                                               |
| `html`           | Computed       | `SafeHtml \| null`; `null` when the cleaned markup is empty. |
| `uid`            | Generated      | `IDecafComponent` instance id (`dcf-genui-svg-<random>`).                                                                                                                       |
| `className`      | `''`           | Caller classes appended to the root slot.                                                                                                                                       |
| `elementClass`   | Computed       | Root slot plus caller classes, bound on the figure.                                                                                                                             |
| `locale`         | `''`           | Shared `IDecafComponent` locale model.                                                                                                                                          |
| `refreshing`     | `false`        | Shared `IDecafComponent` refresh model.                                                                                                                                         |
| `enableDarkMode` | `true`         | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.                                                                                               |

## Sanitizer boundary (do not weaken)

- **Allowlist first.** `sanitizeSvg` (`src/gen-ui/sanitize.ts`) parses the markup as XML,
  rejects parser errors and non-`svg` roots, removes every element outside the allowlist
  (`svg`, `g`, shapes, `text`/`tspan`, `defs`/gradients/`clipPath`/`mask`/`pattern`/`marker`/
  `symbol`, `title`, `desc`, `use`), strips event handlers and `style`, and permits
  `href`/`xlink:href` only for same-document `#fragment` references.
- **Bypass second.** `DomSanitizer.bypassSecurityTrustHtml` runs only on the non-empty cleaned
  markup; empty input returns `null` and the template renders the fallback. The spec spies the
  bypass and asserts it receives the cleaned string and is never called for rejected markup.
- **Rejected markup** (empty, malformed XML, non-SVG root) renders the localized
  `image.failed` paragraph with no figure.
- `src/gen-ui/sanitize.ts` is never edited by this component; it has no other HTML sink.

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-svg` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-svg` + `data-slot="root"` | Figure root, joined with `className`, carrying the `[ngStyle]` `--svg-max-height` custom property. |
| `title`           | `data-slot="title"`   | Optional title `figcaption`.                                  |
| `frame`           | `data-slot="frame"`   | Frame div holding the sanitized SVG through `[innerHTML]`.    |
| `empty`           | `data-slot="empty"`   | Localized fallback paragraph.                                 |

The stylesheet keeps only the host geometry, the R7 `::ng-deep svg` sizing rule (the SVG is
injected through `[innerHTML]`) and the dark palette mixin; every other visual lives as palette
utilities in `theme.ts`.

## Gotchas

- **Keep the root hook and the `data-slot` attributes stable.** Consumers, the component spec and
  the stories select on `dcf-genui-svg` and the `data-slot` values.
- **Layout and colours live as palette utilities in `theme.ts`.** The figure margin, title and
  fallback steps are palette utility strings with `dark:` pairs; the stylesheet keeps only host
  geometry, the injected-SVG sizing rule under `dcf-genui-svg` and the dark palette mixin.
- **The height bound is behavior, not styling.** `figureStyle()` publishes only the
  `--svg-max-height` custom property through `[ngStyle]`; do not move it into a class.
- **The cap belongs to the svg, never to the figure.** A `max-height` on the figure also bounds
  the `figcaption` title, so a `height` that fits the drawing leaves no room for the title and
  the drawing paints past the card bottom (~6px on the 220px Dispatch windows block; ~28px in
  the standalone story). The figure therefore carries no height bound and grows with its
  content; the `::ng-deep svg` rule consumes `--svg-max-height` as
  `max-height: var(--svg-max-height, none)` (`none` keeps `height: null` uncapped) and the
  card's padding below the drawing stays. The spec asserts the figure has no `max-height` style.
- **Security review of the allowlist is a merge gate.** Do not relax the allowlist, the
  bypass order or the fallback without an explicit decision.

## Spec

```bash
npm run test:fast -- --include='**/svg*.spec.ts'
```

`genui-svg.component.spec.ts` proves the valid sanitized render, hostile markup stripping with safe shapes surviving, the sanitize-before-bypass order, the title/height behavior, the empty/malformed/non-SVG-root fallbacks with the localized message, the Portuguese fallback, the three theme slots, the `IDecafComponent` surface and dark reaction, and the renderable registration.
