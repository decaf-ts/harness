---
components:
  - selector: ngx-decaf-field-error
    intent: Standalone validation error message rendered below a form control.
    triggers: [mensagem de erro, field error, erro de validação, texto de erro do campo]
    notFor:
      - when: a page-level status or warning banner
        use: ngx-decaf-alert
---

# field error

## Example

```html
<ngx-decaf-field-error [error]="errorMessage" [errorId]="'email-error'" />
```

## Common mistakes

- An empty string, `undefined` or `null` renders nothing.
- The text is interpolated, not HTML; pass an already formatted/translated message.
- Do not add an absolute-position rule to the host: it was removed after pulling the message out of flow.

## Accessibility

**Built in:** Wrapper renders `role="alert"`, breaks long words and ignores empty messages.

**You must provide:** Connect the control with `aria-describedby` pointing at `errorId` (the form fields do this), and provide the translated message.

## API

<!-- api:start -->
### `ngx-decaf-field-error`

Class `DcfFieldErrorComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `error` | `string` | `''` | no |
| `errorId` | `string` | `''` | no |
| `theme` | `Partial<IErrorMessageTheme>` | — | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/form-elements/error-message/README.md).
