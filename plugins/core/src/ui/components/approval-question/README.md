# approval question

`ngx-decaf-harness-approval-question` (`DcfHarnessApprovalQuestionComponent`, `@decaf-ts/harness-core/ui`):
the one question of a wide action refused with `401`, used by the agent pane, the team run, the workflow
canvas and the board with `DcfHarnessApprovalService` (`@decaf-ts/harness-core/ui/common`).

| Input | Meaning |
|:--|:--|
| `prompt` | `{ secret: "pin" \| "token", pinLength }` from the service |
| `pinLabel` | text key of the PIN field label; defaults to `harness.approval.pin` (the confirmation PIN) |
| `testId` | prefix of the data-testid hooks (`<testId>`, `-token`, `-pin`, `-submit`, `-cancel`) |
| `theme`, `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | component contract |

`submitEvent` sends what was typed (trimmed, not empty); `cancelEvent` closes the question. The PIN uses
`ngx-decaf-harness-pin` with a translated label: `harness.approval.pin` by default, overridden by `pinLabel` when
another PIN is asked; the credential uses `ngx-decaf-label` and `ngx-decaf-input` (password) with
`harness.approval.token`.

Flow (`DcfHarnessApprovalService`): each screen takes its own owner with `owner()`; the question, its retry
and any credential typed belong to that owner and die with it. `request(error, access, retry)` shows the
question on a `401` when `GET /approvals/access` names a secret; `headers()` sends the PIN once and the configured
credential for the screen; `submit(typed)` repeats the refused action; `cancel()` closes without retrying;
`release()` closes the question and drops the retry and credential when the screen is destroyed.

## When to use it

The one question of a wide action refused with `401`: asks for the PIN or the configured
credential. Screens use it through `DcfHarnessApprovalService`.

## Words

pedir PIN, pedir senha, pedir token, aprovação, credencial, approval, ask for pin, password prompt, confirm access

## Not for

- Setting or changing the PIN in settings: `ngx-decaf-harness-pin` in `change` mode.
- A regular password field: the library `ngx-decaf-input` with `type="password"`.
- A generic confirm or alert: `presentModalConfirm` / `presentModalAlert`.

## Example

```html
<ngx-decaf-harness-approval-question
  [prompt]="prompt()"
  (submitEvent)="submit($event)"
  (cancelEvent)="cancel()"
/>
```

## Common mistakes

- Take `prompt` from the service; a secret is `pin` or `token` and only the service knows the flow.
- Create one owner per screen with `owner()`: the question, retry and typed credential die with it.
- Do not remember the typed credential yourself; `release()` drops it.
- `submitEvent` sends the trimmed value and never an empty one.

## Accessibility

**Built in:** the PIN uses `ngx-decaf-harness-pin` with a translated label (`harness.approval.pin`
by default, `pinLabel` overrides it); the credential uses `ngx-decaf-label` with `for` and a password `ngx-decaf-input` with
`autocomplete="off"`; Save and Cancel are text buttons. **You must provide:** the owning service
that opens the question only on a 401 and handles its submit and cancel events.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `""` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `""` | no |
| `pinLabel` | `string` | `"harness.approval.pin"` | no |
| `prompt` | `HarnessApprovalPrompt` | — | yes |
| `refreshing` | `boolean` | `false` | no |
| `testId` | `string` | `"approval-question"` | no |
| `theme` | `Partial<IHarnessApprovalQuestionTheme>` | — | no |
| `uid` | `string` | `'dcf-harness-approval-question-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `cancelEvent` | `void` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `submitEvent` | `string` |

<!-- api:end -->
