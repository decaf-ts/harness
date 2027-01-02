# onboarding-account

`ngx-decaf-harness-onboarding-account` (`DcfHarnessOnboardingAccountComponent`): content of the
account step of the onboarding window (slot `onboarding.step`, panel `core.account`, order 40,
always skippable and never required). The window draws the title ("Your account"), the
description, the buttons (Finish, Skip) and the status line; this component draws only the fields.

- With no account: the one-line explanation that without an account other computers only get in
  with a token and with one they sign in with it or a token, then user name, password and
  confirmation with their errors. Finish creates the account (`PUT /auth/account`); the session
  cookie signs the browser in, so no login screen follows. The server answers the account token
  once: the step stays and shows it in the token box with a Copy button; the next Finish leaves.
  Finish with all three fields empty creates nothing.
- With an existing account: only the line saying an account already exists with its user name;
  nothing is created and Finish lets the person end.
- A mismatch or an out-of-bounds value marks its field and takes the focus; the server's refusal
  (managed on the computer, too many attempts, any other reason) shows under the fields.
- All rules and state live in `DcfHarnessOnboardingAccountService`
  (`src/ui/onboarding/onboarding-account.service.ts`); the panel hooks (`complete`, `closed`)
  delegate to it. Texts live in the core plugin catalogue under `onboarding.account.*`.

Contract spec: `onboarding-account.component.spec.ts` (`npm run test:frontend`).
