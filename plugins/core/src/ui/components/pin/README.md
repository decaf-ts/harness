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

## When to use it

The PIN of the harness on the library `ngx-decaf-pin`: ask for a PIN (`input`) or change it
(`change`, asking the current one and then the new one twice).

## Words

PIN, senha numérica, código de acesso, pin input, passcode, change pin

## Not for

- A text password: the library `ngx-decaf-input` with `type="password"`.
- The full 401 approval flow: `ngx-decaf-harness-approval-question`.
- Saving the PIN to the server: the host owns the call; `check` only verifies the current PIN, and the host saves the new one on `completeEvent`.

## Example

```html
<ngx-decaf-harness-pin #pin mode="input" [length]="4" label="harness.pin.current" />
```

## Common mistakes

- In `input` mode the host reads `pin.value()`; `completeEvent` is for `change` mode.
- `[length]="0"` means the length is unknown and falls back to a password field.
- In `change`, the new PIN page opens only after `check` accepted the current one; a refusal or a host `error` empties the boxes.
- Pass `label` as a translation key; it names the asked field.

## Accessibility

**Built in:** the boxes are the library PIN component with its intro and confirm texts; the
unknown-length fallback is a password input with a label; the Continue button exists only on the
`current` page of `change` (in `input` the host reads `value()`); a refusal or host error renders in
`role="alert"`. **You must provide:** a translated `label`, the `length` when it is known, and in
`change` mode a `check` callback that rejects with status 401 or 429.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `check` | `(pin: string) => Promise<void>` | — | no |
| `className` | `string` | `""` | no |
| `currentLength` | `number \| null` | `null` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `error` | `string \| null` | `null` | no |
| `label` | `string` | `"harness.pin.current"` | no |
| `length` | `number` | `4` | no |
| `locale` | `string` | `""` | no |
| `mode` | `HarnessPinMode` | `"input"` | no |
| `name` | `string` | `"harness-pin"` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<IHarnessPinTheme>` | — | no |
| `uid` | `string` | `'dcf-harness-pin-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `completeEvent` | `IHarnessPinChange` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
