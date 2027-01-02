# Account token checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`; `npm run lint`
Run api: `npx vitest run tests/integration/server/account-token.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/access-tokens/plan.md`

11 checks in 1 slice · 1 one-way door · 0 open

## Checks

### S1 - the account token

**C1** - `PUT /auth/account` answers `201` with `username` and a `token`; the Account row holds `tokenHash = sha256(token)` and no file of the data holds the value (AC 3)
Proof: run api | ✓ stores only the hash of the account token

**C2** - `POST /auth/token-login` with that token answers `200` `{kind:"account", username}` with a session cookie that `GET /auth/session` admits (AC 4)
Proof: run api | ✓ signs in with the account token

**C3** - The same route with the configured server token answers `200` `{kind:"server"}`, sets no cookie and counts no attempt; any other token answers `401`, counts an attempt, and `429` comes at the password limit; a body without `token` answers `400` (AC 5, 6)
Proof: run api | ✓ tells a server token and limits wrong tokens

**C4** - `POST /auth/account/token` answers `200` with a new token, the previous one answers `401`, open sessions stay; with no session `401`; a limited device `403` (AC 7, 9)
Proof: run api | ✓ replaces the account token

**C5** - A password change and `setAccount` keep `tokenHash`; an account without one still signs in by password and gains one by `POST /auth/account/token` (AC 8, 10)
Proof: run api | ✓ keeps the token across a password change

**C6** - On the account step of the onboarding, Finish creates the account, shows the token with a copy button and stays; the next Finish leaves; empty fields and an existing account finish as today (AC 1)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/components/onboarding-account/**/*.spec.ts'`

**C7** - The Account block shows the token once with a copy button after creating the account and after "Generate new token"; the button is offered to any signed-in account and not to a limited device (AC 2, 7, 8)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/components/account/**/*.spec.ts'`

**C8** - On the login screen the token modal opens a session with an account token and leaves as the password sign-in does; keeps a server token as today; shows the wrong-token text otherwise (AC 4, 5, 6)
Proof: `npm run test:frontend -- 'src/app/pages/login/**/*.spec.ts'`

**C9** - The token value reaches no log line of creation, sign-in or replacement (AC 3)
Proof: run api | ✓ logs no token

**C10** - The structure tests accept the changed plugin screens
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`

**C11** - The other answers of the account routes stay as they are (AC 2, 5)
Proof: `npx vitest run tests/integration/server/account-door.test.ts tests/integration/server/account-auth.test.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `PUT /auth/account` statuses (5) | `201` C1 · `400` C11 · `401` C11 · `403` C11 · `409` C11 | - |
| `POST /auth/token-login` statuses (4) | `200` C2, C3 · `400` C3 · `401` C3 · `429` C3 | - |
| `POST /auth/account/token` statuses (3) | `200` C4 · `401` C4 · `403` C4 | - |
| door 1 (1) | hash only C1 | - |

## Swept

- validation: C3
- failure modes: existing - account writes go through the `AccountService` write queue
- idempotency: C4
- authorization: C3, C4
- concurrency: existing - the `AccountService` write queue
- data lifecycle: C5
- dependency failure: existing - `503` when the account record cannot be read
- state transitions: C4, C5
- observability: C9

## Handoff

- **Settled mid-build:** C6, C7 and C8 proof commands rewritten as spec globs relative to `src/frontend` (the folder paths selected no test); claims unchanged
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** server token generation (owner: another moment)
- **Walked:** not walked: the owner validates in the browser
