---
components:
  - selector: ngx-decaf-barcode
    intent: Renders a validated barcode SVG (GS1 DataMatrix, DataMatrix or QR) from a payload.
    triggers: [código de barras, barcode, qr code, etiqueta com código de barras, gs1 datamatrix]
    notFor:
      - when: reading or scanning a code with the camera
        use: ngx-decaf-scanner
      - when: showing a plain image
        use: ngx-decaf-image
---

# barcode

## Example

```html
<ngx-decaf-barcode
  [value]="payload"
  type="qrcode"
  [options]="{ scale: 4 }"
  label="component.barcode.label"
  (renderErrorEvent)="onRenderError($event)"
/>
```

## Common mistakes

- Empty or whitespace-only `value` shows the translated empty state instead of an error; a failed render clears the previous SVG and shows a translated `role="alert"`.
- `value` is passed to the encoder unchanged; trimming only detects empty input. GS1 application identifiers and check digits are the consumer's responsibility.
- Option overrides outside the renderer allowlist, out of range, or a payload over 4096 characters fail the render; `backgroundcolor` and zero or negative padding cannot remove the white background or the 1-unit quiet zone.
- `options` is optional; omit it to use `DEFAULT_BARCODE_OPTIONS`.
- Rendering is asynchronous and superseded inputs or destroyed components are dropped, so changing `value`, `type` or `options` replaces the rendered SVG.
- Import `DcfBarcodeComponent`, `BarcodeTypes` and `BarcodeType` from `@decaf-ts/for-angular/barcode`; `@bwip-js/browser` is an optional peer.

## Accessibility

**Built in:** the barcode container has `role="img"` with the translated `label` accessible name (default `component.barcode.label`); render failures use a translated `role="alert"`; empty input shows the translated empty state.
**You must provide:** a meaningful `label` translation key when the default is not specific enough (for example naming what the code encodes), and the payload's business validation (GS1 identifiers and check digits).

## API

<!-- api:start -->
### `ngx-decaf-barcode`

Class `DcfBarcodeComponent` · entry `@decaf-ts/for-angular/barcode`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `label` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `options` | `BarcodeRenderOptions['options']` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `type` | `BarcodeType` | `BarcodeTypes.datamatrix` | no |
| `uid` | `string` | `'dcf-barcode-${generateRandomValue()}'` | no |
| `value` | `string` | `''` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `optionsChange` | `BarcodeRenderOptions['options']` |
| `refreshingChange` | `boolean` |
| `renderErrorEvent` | `string` |
| `typeChange` | `BarcodeType` |
| `valueChange` | `string` |

<!-- api:end -->

## More

See the [component README](../../../src/barcode/components/barcode/README.md) and the [barcode entry README](../../../src/barcode/README.md) for the framework-agnostic helpers.
