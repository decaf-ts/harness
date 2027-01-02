# Account token

**Approved**: 2027-01-01 - user: "Foca em fazer o login como a gente combinou. E deixa esse lance do token do servidor para outro momento, beleza? Deixa como tá ele agora."

## Problem

An account holds a user name and a password only. The person has no token of their own to sign in with:
the "Sign in with a token" button of the login screen accepts only the server token, which an operator
typed into the environment.

After this ships, creating an account gives the person a token, shown once, that signs them in.

## Skills

| Skill | Why it applies |
|:--|:--|
| `harness-plugin`, `harness-ui-components`, `harness-ui` | the token panel and the account screens live in the core plugin |
| `harness-settings` | the Account block is part of Settings > General |
| `decaf-angular`, `decaf-angular-testing` | library components and screen specs |
| `typescript`, `vitest` | server code and its tests |
| `accessibility-audit` | copy button, one-time panel, error states |
| `code-reviewer` | independent review |

## Shape

This reuses `AccountService`, its sessions and its attempt limit. The rules run in the server, reached
by the tests under `tests/`.

1. account creation -> `AuthController` (exists) -> `AccountService` (exists) - generates the token,
   stores its hash (door 1), answers the value once
2. token sign-in -> `AuthController` (exists) - an account token opens a session through `AccountService`
3. out: `DcfHarnessLoginPageComponent` (exists), `DcfHarnessAccountComponent` (exists) and
   `DcfHarnessOnboardingAccountComponent` (exists) read the new answers

```mermaid
flowchart TD
    A[AuthController] --> B[AccountService]
    B --> C[DcfHarnessLoginPageComponent]
    B --> D[DcfHarnessAccountComponent]
    B --> E[DcfHarnessOnboardingAccountComponent]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| stored data | `harness_accounts` gains a token hash; an old account has none until the person generates one |
| readers | login screen, Account block, onboarding account step |

```mermaid
erDiagram
    Account ||--o{ AccountSession : "signs in"
```

New: one optional field of `Account`. One-way constraint: only the hash is stored (door 1).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /auth/account` | `username`, `password` | `username`, `token` | `201`, `400`, `401`, `403`, `409` as today | unchanged |
| `GET /auth/session` | nothing | `admitted`, `account`, `session`, `token`, `limited`; while admitted with an account `username` and `accountToken` (boolean only) | `200`, `503` | anyone; `accountToken` says whether the account has a token, never its value |
| `POST /auth/token-login` | `token` | `kind` (`account` with `username` and session cookie, or `server`) | `200`, `400`, `401`, `429` | anyone, rate limited like the password sign-in |
| `POST /auth/account/token` | nothing | `token` | `200`, `401`, `403`, `503` | the signed-in person; a limited device gets `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. account token storage | `Account.tokenHash = sha256(token)`, token of 32 random bytes, base64url | the value in clear: a copy of the data would open the account |

## Criteria

### S1: The account has a token of the person (P1)

**Acceptance Criteria**

1. WHEN the person presses Finish on the account step of the onboarding THEN the system SHALL create the account, show its token once with a copy button, and leave only on the next press
2. WHEN the account is created in Settings THEN the system SHALL show its token once, with a copy button
3. The system SHALL store only the hash of the account token and SHALL NOT write the value to a log
4. WHEN the person submits the account token on "Sign in with a token" THEN the system SHALL open a session as the password sign-in does
5. WHEN the person submits the server token there THEN the page SHALL keep it as it does today
6. IF the token is neither THEN the system SHALL refuse with the present wrong-token text and count the attempt
7. WHEN the person generates a new token in the Account block THEN the system SHALL show it once and SHALL refuse the previous one
8. WHILE the account has no token, the Account block SHALL offer to generate one
9. IF a limited device asks for a new token THEN the system SHALL answer `403`
10. WHEN the password changes, from the screen or `harness account set`, THEN the system SHALL keep the token

## Out of scope

| Excluded | Why |
| --- | --- |
| The server token | the owner: it stays as it is |
| The account token as a bearer token of the API | sign-in only |
| Moving the login screen into the core plugin | waits for the owner |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Sessions when a new token is generated | open sessions stay | replacing a key does not sign out | n |
| `harness account set` on a new account | creates no token | the terminal has no one-time panel | n |

**Open questions:** none - the assumptions above are defaults.

## Differences from the source

None - the product matches the source

## Sources

- the owner, conversation of 2027-01-01 - binding - account token shown once; Settings regenerates it; server token unchanged
