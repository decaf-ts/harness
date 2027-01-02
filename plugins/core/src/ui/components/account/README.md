# account

`ngx-decaf-harness-account` (`DcfHarnessAccountComponent`): the account block of Settings > General
(block `account` of the first tab, drawn above the `sessionDays` field of `GeneralSettings`). The
card title, the `sessionDays` field and its save come from the settings group
(`plugins/core/src/ui/helpers/settings-tabs.ts`, `ACCOUNT_GROUP`); this component draws only the
account itself.

- Reads the answer of `GET /auth/session` from `DcfHarnessAuthService` (`state`, `session`) and
  asks it once at start. A `503` (`unreadable`) tells the account cannot be read on this computer.
- With no account: user name, password and confirmation with "Create account". Submitting calls
  `PUT /auth/account` through `createAccount` of the core handlers, deletes a saved bearer token
  and asks the session again, so the block switches to the signed-in view.
- With an account: the user name, the generate-token button, the change-password form (current,
  new password and confirmation) and Sign out. The button calls `POST /auth/account/token` through
  `generateAccountToken`; its text is "Generate new token" when the session answer says the account
  already has a token (`accountToken`) and "Generate token" otherwise. The token value is shown
  once in the token box with a Copy button; generating a new one replaces the box and the
  previous token stops working while open sessions stay. Submitting the password form calls
  `POST /auth/account/password` through `changeAccountPassword` (the server answers a new cookie
  and ends the other sessions). A wrong current password marks that field. Sign out calls
  `signOutAccount` (logs out, deletes a saved token and loads `/login`).
- Creating the account (`PUT /auth/account`) also answers its one-time account token; the block
  shows it once in the token box with its Copy button.
- A mismatch, a user name outside 1..64 characters or a password outside 8..200 characters marks
  the field under which the message shows and sends nothing
  (`plugins/core/src/ui/helpers/account-rules.ts`).
- A limited device (`session.limited`, or a `403` on a write) is told the account is managed on the
  computer and is offered no form, nor the token button; `POST /auth/account/token` answers it `403`.

Inputs: `theme` (partial `IHarnessAccountTheme`, merged over `harnessAccountTheme`). No outputs.
Texts live in the core plugin catalogue under `settings.general.account.*`.

Contract spec: `account.component.spec.ts` (`npm run test:frontend`).
