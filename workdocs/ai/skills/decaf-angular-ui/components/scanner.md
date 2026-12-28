---
components:
  - selector: ngx-decaf-scanner
    intent: Camera barcode and QR code reader that filters formats and emits raw decoded text or failures.
    triggers: [ler código de barras, escanear qr code, leitor de código de barras, barcode reader, qr code scanner]
    notFor:
      - when: a still photo or camera capture without decoding
        use: ngx-decaf-camera
---

# scanner

## Example

```html
<ngx-decaf-scanner
  [formats]="['ean_13', 'qr_code']"
  [showClose]="true"
  (scannedEvent)="handleCode($event)"
  (failedEvent)="handleError($event)"
  (closedEvent)="closeScanner()"
/>
```

## Common mistakes

- The component emits raw text: it does not parse GS1 or any payload. Parse `scannedEvent.text` in the host.
- Consumers of `/scanner` install `@zxing/ngx-scanner`, `@zxing/library` and `@zxing/browser`; the library declares them as dev dependencies only, and `/camera` never needs them.
- The component registers itself through `@Dynamic()` when `/scanner` is evaluated; never list it in route, model or `app.config.ts` providers.
- Unset `formats` defaults to `data_matrix`, `code_128` and `qr_code`; unknown format strings are ignored, and all-unknown falls back to the default set.
- `pauseAfterScan` (default 2000 ms) is timestamp based, with no timer; reads inside the window are dropped.
- `showCropMask` is a decorative overlay only; decoding still reads the whole frame.
- A typed manual code emits `format: null` and `source: 'manual'`; blank input disables Confirm, and Confirm trims and clears.
- `fullscreen` pins the scanner with `fixed inset-0` above the page; without it the scanner fills its container width.
- Specs stub `@zxing/ngx-scanner` through `vi.mock`, so real decoding, cameras and torch need device verification.

## Accessibility

**Built in:** Toolbar with `role="toolbar"` and a translated name; icon actions carry translated labels and the torch exposes `aria-pressed`; loading renders as a named status with `aria-busy`; camera and modal actions move focus inside and return it to the element that had it; manual entry submits on Enter; the crop mask is decorative.

**You must provide:** A container with usable width and height, the `scanner.*` translations in the app catalogs when English defaults are not wanted, and host handling of `scannedEvent`, `failedEvent` and `closedEvent`.

## API

<!-- api:start -->
### `ngx-decaf-scanner`

Class `DcfScannerComponent` · entry `@decaf-ts/for-angular/scanner`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `allowManualInput` | `boolean` | `true` | no |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `formats` | `readonly string[] \| undefined` | `undefined` | no |
| `fullscreen` | `boolean` | `false` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `locale` | `string` | `''` | no |
| `manualMaxLength` | `number` | `SCANNER_MANUAL_MAX_LENGTH` | no |
| `pauseAfterScan` | `number` | `SCANNER_PAUSE_AFTER_SCAN` | no |
| `refreshing` | `boolean` | `false` | no |
| `showClose` | `boolean` | `false` | no |
| `showCropMask` | `boolean` | `true` | no |
| `uid` | `string` | `'dcf-scanner-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `closedEvent` | `void` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `failedEvent` | `IScannerError` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `scannedEvent` | `ScanResult` |

<!-- api:end -->

## More

See the [component README](../../../src/scanner/README.md).
