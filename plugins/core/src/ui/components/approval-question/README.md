# approval question

`ngx-decaf-harness-approval-question` (`DcfHarnessApprovalQuestionComponent`, `@decaf-ts/harness-core/ui`):
the one question of a wide action refused with `401`, used by the agent pane, the team run, the workflow
canvas and the board with `DcfHarnessApprovalService` (`@decaf-ts/harness-core/ui/common`).

| Input | Meaning |
|:--|:--|
| `prompt` | `{ secret: "pin" \| "token", pinLength }` from the service |
| `testId` | prefix of the data-testid hooks (`<testId>`, `-token`, `-pin`, `-submit`, `-cancel`) |
| `theme`, `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | component contract |

`submitEvent` sends what was typed (trimmed, not empty); `cancelEvent` closes the question. The PIN uses
`ngx-decaf-harness-pin` with `label="harness.approval.pin"`; the credential uses `ngx-decaf-label` and
`ngx-decaf-input` (password) with `harness.approval.token`.

Flow (`DcfHarnessApprovalService`): each screen takes its own owner with `owner()`; the question, its retry
and any credential typed belong to that owner and die with it. `request(error, access, retry)` shows the
question on a `401` when `GET /approvals/access` names a secret; `headers()` sends the PIN once and the configured
credential for the screen; `submit(typed)` repeats the refused action; `cancel()` closes without retrying;
`release()` closes the question and drops the retry and credential when the screen is destroyed.
