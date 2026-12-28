---
components:
  - selector: ngx-decaf-camera
    intent: Live camera preview with device switch, torch control and still capture from one getUserMedia stream.
    triggers: [câmera, camera preview, webcam, tirar foto, visão ao vivo da câmera]
    notFor:
      - when: scanning a QR or barcode from the camera
        use: ngx-decaf-scanner
      - when: showing a stored photo
        use: ngx-decaf-image
---

# camera

## Example

```html
<ngx-decaf-camera #camera facing="environment" (failedEvent)="onCameraError($event)" />
<button type="button" (click)="photo = camera.capture()" [disabled]="camera.state() !== 'ready'">Take photo</button>
```

## Common mistakes

- `capture()` is synchronous and throws `Error('camera not ready')` outside `state() === 'ready'`; guard the capture control with `state()`.
- The component owns one `getUserMedia` stream and stops every track on `stop()` and on destroy. It stores nothing: the caller owns the returned `data:` URL.
- `mirrored` defaults from `facing` (`user` flips, `environment` does not); the captured frame is never flipped even when the preview is.
- `toggleTorch()` only applies when `hasTorch()` is true; browsers expose `torch` only on some rear cameras.
- `switchDevice()` restarts with the next `videoinput` device, wrapping to the first and doing nothing with one device.
- A stream that resolves after `stop()` or destroy is stopped and never attached.
- `error` hides the preview and renders the translated `camera.errors.<reason>` paragraph with `role="alert"`; no input turns it off, so a host that also shows a message from `failedEvent` must accept both.
- Real cameras, torch and permission prompts are not covered by unit tests (the media API is mocked); verify them on a device.

## Accessibility

**Built in:** the `<video>` carries the `label` accessible name (empty uses the translated `camera.preview`); `starting` shows a `role="status"` `aria-busy` spinner with translated `camera.loading`; `error` hides the preview and exposes the translated reason with `role="alert"`.
**You must provide:** a meaningful `label` when the default is not specific enough; visible capture, switch-device and torch controls wired to `capture()`, `switchDevice()` and `toggleTorch()`; any additional translated error text your screen shows from `failedEvent`.

## API

<!-- api:start -->
### `ngx-decaf-camera`

Class `DcfCameraComponent` · entry `@decaf-ts/for-angular/camera`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `autostart` | `boolean` | `true` | no |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `facing` | `CameraFacing` | `'user'` | no |
| `fullscreen` | `boolean` | `false` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `label` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `mirrored` | `boolean \| undefined` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `uid` | `string` | `'dcf-camera-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `devicesFoundEvent` | `MediaDeviceInfo[]` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `failedEvent` | `ICameraError` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `readyEvent` | `void` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [camera entry README](../../../src/camera/README.md).
