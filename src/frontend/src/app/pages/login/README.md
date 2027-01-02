# Login page

The application-owned login screen (`DcfHarnessLoginPageComponent`, selector
`app-login-page`, route `/login`). It is the one screen `src/frontend` mounts itself:
the core plugin's light `@decaf-ts/harness-core/ui/shell` entry serves its decorated
forms (`AccountSignInForm`, `AccountTokenForm`), handlers (`ACCOUNT_SIGN_IN_HANDLERS`,
`ACCOUNT_TOKEN_HANDLERS`) and `DcfHarnessAuthService`, so the screen draws with every
plugin off.

## Inputs and outputs

No inputs and no outputs. The destination after sign-in and bearer token storage come
from `HARNESS_AUTH_APP` (provided in `app.config.ts`).

## States

- Admitted (`admitted: true`, including no account on an open loopback server):
  nothing is drawn and the page leaves at once for `signInDestination(router.url)` (Home when
  `/login` had no safe `returnTo`).
- `GET /auth/session` unreadable (`state.kind === "unreadable"`, or `503`):
  `[data-testid="login-unreadable"]` says the account cannot be read.
- No account (`account: false`): `[data-testid="login-account-missing"]` shows
  `harness account set` instead of the password form.
- Account present (`account: true`): `[data-testid="login-sign-in-form"]` draws
  `AccountSignInForm` with its submit; wrong or limited errors appear above it
  (`[data-testid="login-error"]`) and keep the user name.
- Brand (`[data-testid="login-brand"]`) over the heading.
- The token button (`[data-testid="secondary-btn"]` beside Sign in, `[data-testid="login-token-button"]` alone when
  there is no account) opens the
  shared `ngx-decaf-dialog` with `AccountTokenForm`; the focus lands on the token field once the
  form is drawn, only while the dialog still holds the focus (moving focus elsewhere first stops
  the watch, and it never outlives the dialog), and a wrong token is told inside the modal
  (`[data-testid="login-token-error"]`) and is not saved. Escape closes the modal and returns
  focus to the button. The token is checked with `POST /auth/token-login`: an account token
  (`kind: "account"`) opens a session through the cookie, deletes a saved bearer token and loads
  the destination; the configured server token (`kind: "server"`) is saved as before; any other
  token shows the wrong-token text and counts the attempt (a lockout shows the limited text).

## Tests

`login.page.spec.ts` covers C24 (states, errors, token modal focus/Escape and saving)
with mocked `HarnessUiApi` and `HARNESS_AUTH_APP`.
