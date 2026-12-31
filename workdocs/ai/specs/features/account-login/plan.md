# Account login and the Default project

**Requested**: 2026-12-31, owner
**Approved**: 2026-12-31 - user: "Delega um subagent usando o Sonnet mesmo para utilizar speclean para escrever o plano de implementação do login, já com a decisão da senha que tomamos e com as alterações do onboard. E vai delegar Claude para implementar." (the order to implement was given before the plan was written; the plan was not reviewed by the owner, its unconfirmed defaults are under Assumptions)

## Problem

A person has nothing of their own to sign in with. The only login screen asks for the server token
(`HARNESS__AUTH__TOKEN`), keeps it in the browser's local storage, and no screen leads to it: a
server that refuses the page shows empty screens. A development build also copies that token into a
versioned file of the page. On a fresh installation no project exists, so a person who never opens
the Projects page has work that belongs to nothing.

When this ships, a person can create a user name and password, stays signed in until they sign out,
and any screen leads to the login screen when the server needs one. The account is optional in every
case. Every installation has a project named "Default" that holds the folders no other project holds.

## Shape

This reuses the door that already decides who gets in (the guards of `bootstrap.ts`, `createTokenRule`,
`UpdatesDoor`, `PluginHttpRegistry`), the `verifyApprovalAccess` rule, the onboarding window, the one
`GeneralSettings` model and `ProjectService`. The rules that change an outcome (admission, session
expiry, attempt limit, project membership) run in `src/backend/core` and `src/backend/server`, where
integration tests reach them over real HTTP.

1. a request or upgrade arrives -> remote entry / local page (exists) -> Host and Origin guard (exists)
2. `AccountGate` (door 1), one middleware before every other check: reads the cookie, asks `AccountService` (door 2) whether the session is valid, marks the request
3. the existing guards (exists: REST, stream, plugin routes, `/updates`, `RemoteMethodGuard`, `HostAccessGuard`) read the mark and, when an account exists, stop accepting "it is on this computer" as enough
4. `verifyApprovalAccess` (exists) reads the same mark for approvals (door 4)
5. `POST /auth/login` -> `AccountService` checks the attempt limit and the hash, writes `AccountSession`, answers a cookie
6. the page asks `GET /auth/session` (door 1); not admitted -> the login screen (application, `src/frontend`), then back where the person was going

```mermaid
sequenceDiagram
    participant P as Page
    participant G as AccountGate
    participant A as AccountService
    participant D as Guards
    participant V as verifyApprovalAccess
    P->>G: 1. request with cookie
    G->>A: 2. session valid?
    A-->>G: 2. account exists, session
    G->>D: 3. marked request
    D->>V: 4. approval asked
    D-->>P: 4. answer or 401
    P->>A: 5. POST /auth/login
    A-->>P: 5. Set-Cookie
    P->>D: 6. GET /auth/session
```

**Who gets in once an account exists**

| Caller | Gets in | Why |
| --- | --- | --- |
| browser or desktop window on this computer | only with a session | the account would protect nothing otherwise, and a browser cannot be told from another local process |
| other process on this computer calling HTTP with no credential | no | same reason |
| `harness` command line, SDK, ACP | yes, unchanged | they boot the runtime in their own process or speak over stdio; no HTTP call of theirs was found |
| Claude or Codex CLI tools the harness launches | yes, unchanged | in-process or stdio bridge, no HTTP call back |
| bearer `HARNESS__AUTH__TOKEN` | yes | scripts and command line keep working |
| host token and desktop secret on `/host` | yes, where they work today | unchanged |
| admitted remote device (`plugins/remote`) | yes, `full` and `limited` rules unchanged | its admission is its own sign-in (`RemoteAccessService`) |
| request forwarded by the remote entry with no admitted device | no | unchanged |
| signed webhook, `/files-preview/<ticket>`, `/git-preview/<ticket>`, `GET /branding/logo`, `GET /branding/favicon` | yes, unchanged | own credential in the request, or public image |
| static page files (local page, remote entry, `/host/shell`, dev server) | yes, unchanged | the login screen has to load |
| `GET /auth/session`, `POST /auth/login`, `POST /auth/logout` | yes (Host and Origin guards still apply) | the way in |

While no account exists, every row above behaves exactly as before this change.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "trusted because it is local" now holds only while no account exists; read today by `createRestAuthGuard`, `createStreamAuthGuard`, `createTokenRule`, `PluginHttpRegistry`, `decideRemoteMethodAccess`, `decideHostAccess`, `ApprovalAccessService.grant` |
| domain | a folder with no project now belongs to "Default"; read today by `ProjectService.projectOf`/`holds` callers: board, tasks, costs, budgets, bindings, branch names, stopped checks |
| stored data | two new tables; one row in `harness_projects` created at the first start; no backfill of tasks, costs or workspaces |
| readers | Settings > General, onboarding window, menu footer, Projects page, cost report grouped by project |

```mermaid
erDiagram
    Account ||--o{ AccountSession : "has"
    Project ||--o{ Workspace : "holds"
```

New: `Account`, `AccountSession`. One-way constraints: one account row (door 2), one default project id (door 7).

```mermaid
stateDiagram-v2
    [*] --> NoAccount
    NoAccount --> HasAccount : create in onboarding, settings or command
    HasAccount --> HasAccount : password change or reset ends every other session
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /auth/session` | cookie or bearer | `admitted`, `account`, `token` (the server has a token configured; added in S2), `session`, `username` when admitted | `200`, `503` | anyone who passes the Host guard |
| `POST /auth/login` | `username`, `password` | cookie | `200`, `400`, `401`, `403`, `409`, `429`, `503` | anyone who passes Host and Origin; `403` bad Origin, `409` no account |
| `POST /auth/logout` | cookie | cleared cookie | `200`, `403`, `503` | anyone who passes Host and Origin; `403` bad Origin |
| `PUT /auth/account` | `username`, `password` | cookie | `201`, `400`, `401`, `403`, `409`, `503` | a caller the door already admits; `401` otherwise, `403` limited device or forwarded from another computer without the token |
| `POST /auth/account/password` | `current`, `password` | new cookie | `200`, `400`, `401`, `403`, `404`, `429`, `503` | an admitted caller; `401` wrong current password or not admitted, `403` limited device, `404` no account |

Command: `harness account set [--username <name>]` creates the account or replaces its password. The
password is typed twice on a terminal, or read from standard input; never from an argument or an
environment variable. Exit `0` on success, not `0` with one line of reason otherwise.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. One admission mark, resolved once | `withSignedIn(headers, sessionKey)` / `isSignedIn(headers)` in `harness-plugin-sdk/src/shared/` beside `remote-visitor.ts`, symbol `Symbol.for("decaf.harness.signed-in")`; set only by `createAccountGate` in `src/backend/server/auth/`, never for a remote-entry request; every guard reads it and asks `accounts.exists()` before its "local is enough" branch | each guard reading the cookie itself: seven copies of one decision, and one forgotten copy is an open door |
| 2. Account and session records | `@table("harness_accounts")` `Account { id: "owner"; username; passwordHash; salt; cookieKey; generation; createdAt; updatedAt }`; `@table("harness_account_sessions")` `AccountSession { id: sha256(token); generation; createdAt; usedAt }`; both `expose("never")`; scrypt, asynchronous, 64 bytes, 16-byte salt | a signed cookie with a list of revoked ids (the reference project): needs a signing secret, and revoking everything needs every id |
| 3. Cookie | `harness_session_<cookieKey>=<32 random bytes, base64url>; Path=/; HttpOnly; SameSite=Strict; Max-Age=<seconds>` plus `Secure` when the request came over HTTPS; `Max-Age` = the smaller of 400 days and what is left of the limit; sent again, and `usedAt` written, at most once in 24 h | renew on every request: a write per request. One fixed name: two installations on one host overwrite each other, cookies ignore the port |
| 4. A session is a human approval credential | `verifyApprovalAccess` answers `via: "session"` for a marked request when `HARNESS__AUTH__TOKEN` is set, or when neither `HARNESS__APPROVAL__TOKEN` nor `HARNESS__HOST__DESKTOP_SECRET` is set; the PIN is asked for `session` as for `auth-token` | session never approves: with the token out of the page, a person could use the app and no longer approve |
| 5. Session limit | `GeneralSettings.sessionDays: string` (`""` installation default, `"0"` no limit, `"1"`..`"3650"` days), env `HARNESS__AUTH__SESSION_DAYS` (empty or `0` no limit) | a number field with a magic value for "not set"; a second settings model |
| 6. Password command | `harness account set`, writing through `AccountService` in the CLI runtime; the server learns of it by re-reading the account row at most once a second and comparing `generation` | a reset route or token: a way in for a stranger; a disk read per request |
| 7. Default project | `harness_projects` row with `id: "default"`, name `Default`, key `DEFAULT` (or `DEFAULT-2`...), `excludedWorkspaceIds?: string[]`; membership is derived, no folder id is stored in it | storing folder ids in it: needs a backfill, a hook on every workspace creation, and two holders when a real project takes a folder |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Account, door and command (P1)

The server can hold an account and refuses callers without a session; with no account nothing changes.

**Acceptance Criteria**

1. WHILE no account exists the system SHALL answer every route, stream and upgrade exactly as before this change, on a loopback and on a non-loopback bind, with and without the token
2. WHEN an account exists THEN the system SHALL answer `401` to a caller with no session and no bearer token on a REST route, a plugin route (mounted at boot and enabled at run time), a live event stream, the attachment upload, a `RemoteMethodGuard` route and a `/host` API route, and SHALL close an `/updates` socket (server-sent and WebSocket)
3. WHEN an account exists THEN the system SHALL admit, on each of those entries, a valid session cookie and the bearer token where the token is accepted today, and no `sessionId` query parameter SHALL newly be required of a session
4. WHEN an account exists THEN admitted remote devices, signed webhooks, preview tickets, branding images and static page files SHALL answer as before
5. WHEN a session is used on any entry THEN the system SHALL mark no request forwarded by the remote entry from a cookie
6. IF the account record exists and cannot be read THEN the system SHALL answer `503` to a caller that has neither the token nor an admitted device, and SHALL never treat it as "no account"
   - account file replaced by garbage -> refused, not opened; no account file at all -> open as before
7. WHEN `PUT /auth/account` arrives from a caller the door admits and no account exists THEN the system SHALL create it, answer `201` and set the session cookie
8. IF `PUT /auth/account` arrives from a caller the door does not admit, a limited device, or (with neither the token nor an admitted `full` device) with a forwarded address of another computer THEN the system SHALL refuse it and store nothing
   - non-loopback bind, no token, from this computer -> `401` (command only); token configured, loopback, no bearer -> `401`; second creation -> `409`; two at once -> one `201`, one `409`
9. The system SHALL accept a user name of 1 to 64 characters after trimming and a password of 8 to 200 characters, answer `400` otherwise, and store only `passwordHash` and `salt`
10. WHEN `POST /auth/login` carries the right user name (case ignored) and password THEN the system SHALL answer `200` with the cookie of door 3; IF either is wrong THEN `401` with one same message for both
11. IF one address fails 5 times in 15 minutes THEN the system SHALL answer `429` with `Retry-After` for 15 minutes, counting an attempt before its hash is computed; addresses outside this computer SHALL also share a limit of 50; a success clears the address
    - 5 wrong then right -> `429`; 20 parallel wrong -> at most 5 hashed
12. WHEN `POST /auth/logout` carries a session THEN the system SHALL delete that session at once, clear the cookie and close the open streams and sockets of that session within 2 seconds
13. WHEN the password changes or is reset THEN the system SHALL end every other session and close its connections; `POST /auth/account/password` requires the current password and answers a new cookie to its caller
14. WHEN `harness account set` runs while a server runs on the same data THEN the server SHALL apply it within 2 seconds without a restart: a new account closes the door, a new password ends the sessions
15. WHEN the first account is created THEN streams and sockets opened without any credential SHALL close within 2 seconds
16. The system SHALL check expiry on every request from the stored session: with a limit of N days a session older than N days from its login is refused and deleted, whatever its cookie says
    - limit 1, session 2 days old -> `401`; limit changed to none -> a deleted session stays deleted; no limit, session 1000 days old used yesterday -> admitted
17. The system SHALL take the limit from `HARNESS__AUTH__SESSION_DAYS` until a stored setting replaces it, and SHALL refuse to start on a value that is not empty or a whole number from 0 to 3650
18. WHILE a session is in use the system SHALL write it and send the cookie again at most once in 24 hours, so a limit of "none" outlives the browser's cookie cap
19. WHEN a login stores a session THEN the system SHALL delete sessions of an older generation, past the limit or unused for 400 days, and keep at most 50, dropping the longest unused
20. WHEN a session approves under door 4 THEN the system SHALL ask the PIN where `auth-token` would ask it; with only an approval token or desktop secret configured a session SHALL not approve; a limited device SHALL be judged as before
21. The system SHALL log sign-in, refusal, lockout, sign-out, password change and reset with the peer address, and never a password, a typed user name, a token or a hash

### S2: Signing in from the page (P1)

A person signs in, goes where they were going, and signs out.

**Acceptance Criteria**

22. WHEN any route but `/login` is opened and `GET /auth/session` says `admitted: false` THEN the page SHALL show the login screen and, after a successful login, load the address the person asked for
    - `returnTo` accepts only a path that starts with one `/` and holds no `\`; anything else gives Home
23. WHEN a request is answered `401` and `GET /auth/session` then says not admitted THEN the page SHALL go to the login screen; a `401` for a PIN or approval on an admitted page SHALL stay where it is
24. WHEN the login is wrong or limited THEN the login screen SHALL say so on itself and keep the user name
    - the screen accepts both ways: user name and password, and, WHERE `token` is true, a button "Sign in with a token" / "Entrar com token" that opens the modal of the for-angular library with a second form (the token and its submit); a typed token is checked with `GET /auth/session` before it is kept, and a wrong one is told in the modal and not kept
    - the two forms are decorated models of the core plugin (`plugins/core`), with their handlers and the session service; the application only mounts the screen and says where to go after signing in
25. WHILE no account exists and the server refuses the page THEN the login screen SHALL offer the token when `token` is true, and SHALL show, instead of the password form, that the account is created on the computer that runs the harness with `harness account set`
26. The system SHALL never show the login screen to a person with no account on a server that admits them
27. WHEN the page and the API are on different origins THEN fetch, HttpClient, event streams and WebSocket SHALL carry the cookie, and a loopback API address SHALL use the loopback name of the page (`localhost` or `127.0.0.1`)
28. WHILE a token typed at the login screen (now or in the old form) is in local storage the page SHALL keep sending it, and SHALL delete it after a successful login by password, account creation or sign-out
29. WHEN the person signs out THEN the page SHALL call `POST /auth/logout`, delete the saved token and show the login screen; the footer button SHALL be drawn only when there is a session or a saved token
30. The system SHALL keep the server token out of the page build: `bin/patch-env.mjs` SHALL write `apiToken: ''` whatever the environment holds, and the versioned `environment.ts` SHALL hold an empty `apiToken`
31. WHEN the desktop app saves the close-to-tray choice while an account exists THEN it SHALL send the session cookie of its own window, and no new secret SHALL open a route
51. WHEN `GET /auth/session` gives no answer within 5 seconds or the server cannot be reached THEN the page SHALL not treat it as `admitted: false` and SHALL ask again on the next `401`; WHEN it answers `503` THEN the login screen SHALL say the account cannot be read
52. WHILE a remote device is admitted, `full` or `limited`, `GET /auth/session` SHALL answer it `admitted: true`, and the page SHALL never send it to the login screen
53. WHERE the harness is the installed desktop app the package SHALL hold a documented command that sets the password of the app's own data

### S3: Account in Settings (P1)

Settings > General holds the account and how long a login lasts.

**Acceptance Criteria**

32. WHILE no account exists the Account block of Settings > General SHALL offer user name, password and confirmation; WHILE one exists it SHALL show the user name, a change-password form (current, new, confirmation) and Sign out
33. WHEN the two new passwords differ, or one is too short, THEN the block SHALL mark the field and send nothing
34. The system SHALL draw `sessionDays` with that block, keep what was saved after a restart, and apply a shorter value to sessions already open
    - stored `""` -> the environment value; stored `"0"` with env `7` -> no limit
35. IF the device is limited THEN the block SHALL say the account is managed on the computer, and the server SHALL refuse its writes

### S4: The account as the last onboarding step (P2)

Onboarding ends with an optional account, and the person ends at their workspace.

**Acceptance Criteria**

36. The onboarding window SHALL show "Your account" (`core.account`, order 40) after the workspace step, with `skippable: true` in every case and whatever address the server listens on
37. WHEN Skip is pressed on a step that is not the last THEN the window SHALL show the next step without running that step's `complete()`
38. WHEN the window ends, by finishing or by Skip on the last step, THEN it SHALL store `done` and open the workspace just created, or Home when the workspace step was skipped
39. WHEN the account step creates the account THEN the browser SHALL be signed in and no login screen SHALL follow
40. WHILE an account already exists the step SHALL say so, create nothing and let the person finish
41. WHEN a stored step id is from before this change THEN the window SHALL continue at that step and reach the account step at the end
42. The finishing button SHALL read "Finish" / "Concluir", and the step SHALL say in one line that without an account other computers only get in with a token, and with an account or a token

### S5: The Default project (P2, independent of S1 to S4)

Every folder belongs to a project.

**Acceptance Criteria**

43. WHEN the server starts and no project has the id `default` THEN the system SHALL create it once, named `Default`
    - two starts at once -> one row; a user project with key `DEFAULT` -> key `DEFAULT-2`; renamed then restarted -> no second one
44. The system SHALL count as folders of Default every registered workspace that no other project holds, that is not excluded, not the folder of a task, and not a linked git worktree
45. WHEN a linked worktree is asked for its project THEN the system SHALL answer the project of its main checkout, as today
46. WHEN another project takes a folder of Default, by any way of assigning a folder, THEN the system SHALL accept it without `move`; between two other projects the system SHALL answer `409` without `move` (or `reassign`) on create (main folder and list), update, assign and add
47. WHEN a folder is removed from Default by hand THEN the system SHALL keep it out after restarts; adding it to Default again, or another project taking it, clears the exclusion; a folder removed from another project therefore returns to Default
    - a linked worktree whose main checkout is not a registered folder -> no project
48. IF pause or archive is asked for Default THEN the system SHALL answer `409`, and the Projects page SHALL offer neither for it
49. WHILE Default is unchanged the system SHALL give a folder with no other project the same behaviour as before: board cards and their order, columns, budgets, approval mode and model of new conversations, branch names and prompts
50. WHEN a task stamped `default` is changed after its folder moved to another project THEN the system SHALL accept the change

## Out of scope

| Excluded | Why |
| --- | --- |
| project name in onboarding, Home by projects | the owner resumes this later |
| several users, roles, companies, renaming the user, deleting the account | not asked |
| login across different sites (page and API on unrelated domains) | a `SameSite=Strict` cookie does not travel there; the bearer token still works |
| moving old tasks and costs into Default | they behave as today; only new rows are stamped |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| days counted from | the login, not the last use | "how long the session lasts" | n |
| setting against environment | the stored setting wins | same order as the approval mode against `HARNESS__SANDBOX__MODE` | n |
| a browser that got the token from the built `environment.ts` or typed none | types the token once at the login screen, or creates an account, once `apiToken` is emptied | the build never holds the token; this includes development setups | n |
| approval from a session on a non-loopback server with no other credential | allowed, PIN asked when on | the password is that server's human credential | n |
| a browser with no saved token on a token-only server with no account | types the token at the login screen, as today | owner, 2026-12-31: the login accepts both | y |
| first account on a non-loopback bind with no token | command only | the owner asked not to loosen the door | n |
| forgotten password on the packaged desktop app | a command shipped in the package (criterion 53) | the package carries the compiled backend; no launcher for the command line was found in it | n |
| Default pause and archive | refused | keeps any new workspace able to start work | n |
| folder removed from a real project | returns to Default | "workspaces with no project belong to it" | n |
| new tasks and costs of a Default folder | stamped `default`, so reports show "Default" instead of no project | it is a real project | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- the owner's decisions of 2026-12-31 - binding - everything in the criteria not marked above
- the reference project's login (scrypt hash, signed cookie, revocation, install step) - non-binding - behaviour reference only; this design differs in door 2
