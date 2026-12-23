# pin

`ngx-decaf-harness-pin` (`DcfHarnessPinComponent`, `@decaf-ts/harness-core/ui`): the PIN of the harness,
on the library `ngx-decaf-pin`.

| Input | Meaning |
|:--|:--|
| `mode` | `input` (default) asks a PIN; `change` asks the current one, then the new one twice |
| `length` | digits asked (`input`) or of the new PIN (`change`); `0` unknown: password field |
| `currentLength` | `change`: digits of the saved PIN, `0` unknown, `null` none saved (starts at the new one) |
| `check` | `change`: `(pin) => Promise<void>`, rejects with `status` 401 or 429 |
| `label`, `name`, `error`, `theme`, `className` | text key and name of the asked field, failure of the host, classes |

`completeEvent` (`change`): `{ currentPin, pin }`. In `input` the host reads `value()`.

- It calls no server and keeps no PIN beyond its life.
- Do not regress: the new PIN page opens only after `check` accepted the current one; a refusal or a
  host `error` empties the boxes.

Contract spec: `pin.component.spec.ts` (`npm run test:frontend`).
