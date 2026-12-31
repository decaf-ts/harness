# Account login and the Default project checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src plugins harness-plugin-sdk bin desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run door: `npx vitest run tests/integration/server/account-door.test.ts --reporter=verbose`
Run auth: `npx vitest run tests/integration/server/account-auth.test.ts --reporter=verbose`
Run approve: `npx vitest run tests/integration/server/account-approval.test.ts --reporter=verbose`
Run cli: `npx vitest run tests/integration/cli/account-command.test.ts --reporter=verbose`
Run project: `npx vitest run tests/integration/core/project/default-project.test.ts --reporter=verbose`
Run patch: `npx vitest run tests/unit/bin/patch-env-token.test.ts --reporter=verbose`
Plan: `.specs/features/account-login/plan.md`

Each test title starts with its check id in brackets (`[C1] ...`); the proof line is that mark. The
frontend runner takes only include globs, so those proofs are judged by exit code.
The door tests boot the real server and speak HTTP and WebSocket to it; no guard is tested by
calling it by hand. 35 checks in 5 slices · 7 one-way doors · 0 open.

## Checks

### S1 - Account, door and command

**C1** - With no account, each entry answers as before: loopback without token admits; non-loopback without token refuses (REST, stream, plugin route, attachment, `/updates` SSE and WebSocket); `/host` from loopback admits; with a token only the bearer passes (AC 1)
Proof: run door | ✓ [C1]

**C2** - With an account and no session, each of REST, boot plugin route, run-time enabled plugin route, `/events/stream`, `/updates` SSE, `/updates` WebSocket, attachment upload, `RemoteMethodGuard` route and `/host` API route is refused from loopback (AC 2)
Proof: run door | ✓ [C2]

**C3** - A session cookie, and the bearer token, each open every entry of C2; a session stream needs no new `sessionId`; `GET /auth/session` answers `200` with `admitted`, `account`, `session` and the username (AC 3)
Proof: run door | ✓ [C3]

**C4** - Webhook, `/files-preview`, `/git-preview`, branding image and `/host/shell` answer with no session as before (AC 4)
Proof: run door | ✓ [C4]

**C5** - Admitted `full` and `limited` devices keep their routes; `GET /auth/session` answers both `admitted: true`; a remote-entry request with a valid cookie and no admitted device stays refused (AC 4, AC 5, AC 52)
Proof: run door | ✓ [C5]

**C6** - A garbage account file gives `503` to a caller without token or device, on a guarded route and on `/auth/session`, `/auth/login`, `/auth/logout`, `PUT /auth/account` and `/auth/account/password`; no account file behaves as C1 (AC 6)
Proof: run door | ✓ [C6]

**C7** - `PUT /auth/account` creates once with `201` and a cookie on loopback without token and with the bearer under a token; two at once give one `201` and one `409` (AC 7, AC 8)
Proof: run auth | ✓ [C7]

**C8** - Creation is refused and stores nothing for: non-loopback without token from loopback, token configured without bearer, limited device, forwarded address of another computer (AC 8)
Proof: run auth | ✓ [C8]

**C9** - User name and password bounds answer `400`; the stored rows hold no password; `/model` style generated routes for both tables answer `404` (AC 9, door 2)
Proof: run auth | ✓ [C9]

**C10** - Login answers the cookie with `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age` as door 3, `Secure` only over HTTPS; wrong user and wrong password give the same `401` body; a malformed body is `400`, a foreign Origin `403`, no account `409` (AC 10, door 3)
Proof: run auth | ✓ [C10]

**C11** - Five wrong then right is `429` with `Retry-After`; 20 parallel wrong hash at most 5; non-loopback addresses share 50; success clears (AC 11)
Proof: run auth | ✓ [C11]

**C12** - Logout refuses the old cookie at once and closes its open SSE stream and WebSocket within 2 s, leaving another session open; a logout with a foreign Origin is `403` (AC 12)
Proof: run door | ✓ [C12]

**C13** - A password change needs the current one, ends the other sessions and their connections, keeps the caller through a new cookie; with no account it is `404` (AC 13)
Proof: run door | ✓ [C13]

**C14** - With a server running on a temporary data folder, `harness account set` in a second process closes the door, and run again ends the sessions, both within 2 s and with no restart; the password is read from standard input and appears in no output (AC 14, door 6)
Proof: run cli | ✓ [C14]

**C15** - Creating the first account closes the streams opened without a credential (AC 15)
Proof: run door | ✓ [C15]

**C16** - Limit 1 day refuses and deletes a session created 2 days ago; raising the limit does not revive it; with no limit a 1000 day old session used yesterday is admitted (AC 16)
Proof: run auth | ✓ [C16]

**C17** - Environment `7`, empty and `0` give 7 days, none, none; a stored value replaces it; `abc`, `-1` and `4000` stop the start (AC 17, AC 34)
Proof: run auth | ✓ [C17]

**C18** - Two requests inside 24 h write once and send no cookie; after 24 h one write and one cookie (AC 18)
Proof: run auth | ✓ [C18]

**C19** - A login removes expired, old-generation and 400-day-idle rows and keeps at most 50 (AC 19)
Proof: run auth | ✓ [C19]

**C20** - A session approves with nothing configured (loopback and non-loopback) and with the auth token configured; not with only the approval token or desktop secret; the PIN is asked when on; limited device unchanged; the creator plugin's direct `verifyApprovalAccess` follows the same rule (AC 20, door 4)
Proof: run approve | ✓ [C20]

**C21** - The log of a failed and a successful login, a lockout and a password change holds no password, typed user name, token or hash (AC 21)
Proof: run auth | ✓ [C21]

**C35** - The desktop pack list holds the password command, and it sets the password of a temporary data folder (AC 53)
Proof: `npx vitest run tests/unit/desktop/account-command.test.ts`

### S2 - Signing in from the page

**C22** - A guarded route with `admitted: false` shows `/login?returnTo=...`; after login the page loads that address; `//x`, `https://x`, `\\x` load Home; every route of `AppRoutes` but `login` has the guard (AC 22)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/**/sign-in*.spec.ts'`

**C23** - No answer within 5 s lets the page through, `503` shows the cannot-read text; a `401` followed by `admitted: false` goes to login; a `401` followed by `admitted: true` stays; with no account and `admitted: true` no login is ever shown (AC 23, AC 26, AC 51)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/**/sign-in*.spec.ts'`

**C24** - The login screen shows wrong and limited errors on itself, keeps the user name; shows the button of the token only with `token: true`; it opens the library modal with the token form, which keeps a right one and tells a wrong one without keeping it; both forms come from the models of the core plugin; with `account: false` shows the command line text instead of the password form (AC 24, AC 25)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/**/login*.spec.ts'`

**C25** - With page `localhost` and API `127.0.0.1` the API base takes `localhost`; with another origin fetch and HttpClient send credentials, with the same origin nothing is added; the saved token is deleted after a login by password, creation and sign-out; the footer button is absent with neither session nor token (AC 27, AC 28, AC 29)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/**/api-credentials*.spec.ts'`

**C26** - `patch-env` writes `apiToken: ''` with `HARNESS__AUTH__TOKEN` and `HARNESS_API_TOKEN` set in the env file (AC 30)
Proof: run patch | ✓ [C26]
Proof: `test -z "$(git show HEAD:src/frontend/src/environments/environment.ts | grep -E "apiToken: *'[^']+'")"`

**C27** - With an account, `PUT /general-settings` with a session cookie and no other credential answers `200`, and without it `401`; the desktop shell sends its window cookie (AC 31)
Proof: run door | ✓ [C27]
Proof: `cargo test --manifest-path desktop/src-tauri/Cargo.toml close_to_tray_sends_the_window_cookie`

### S3 - Account in Settings

**C28** - The Account block creates when there is none, changes the password and signs out when there is one, marks a mismatch and a short password without a request, and tells a limited device it is managed on the computer (AC 32, AC 33, AC 35)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/components/account/*.spec.ts'`

**C29** - `sessionDays` saved `1` survives a restart and refuses a 2 day old open session on its next request (AC 34, door 5)
Proof: run auth | ✓ [C29]

### S4 - Last onboarding step

**C30** - The window lists `core.account` after `workspaces.onboarding`, always skippable; Skip on a middle step shows the next one without `complete()`; a stored step id from before continues there (AC 36, AC 37, AC 41)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/components/onboarding*/*.spec.ts'`

**C31** - Finish and Skip on the last step store `done` and open the new workspace; with the workspace step skipped, Home; creating the account leaves no login screen; an existing account creates nothing; the button reads "Finish"/"Concluir" (AC 38, AC 39, AC 40, AC 42)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/components/onboarding*/*.spec.ts'`

### S5 - Default project

**C32** - Default is created once (also with two creations at once, after a rename, with key `DEFAULT` taken); its folders are the unheld, unexcluded, non-task, non-linked-worktree workspaces; a new workspace appears; a worktree follows its main checkout; another project takes a folder without `move`, two other projects get `409` on create (main and list), update, assign and add; hand removal survives a restart; taken then removed returns to Default; a worktree of an unregistered main has no project; pause and archive answer `409` (AC 43, AC 44, AC 45, AC 46, AC 47, AC 48)
Proof: run project | ✓ [C32]

**C33** - With an unchanged Default: card order among old and new cards, visible columns, budget decision, new conversation mode and model, and branch name equal those of a folder with no project; a task stamped `default` is updated after its folder moved (AC 49, AC 50)
Proof: run project | ✓ [C33]

**C34** - Every new component, panel, layout and tag keeps the plugin structure contract (AGENTS.md, plugins)
Proof: `npx vitest run tests/unit/structure`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| entries of the door (9) | REST C2 · boot plugin route C2 · run-time plugin route C2 · events stream C2 · updates SSE C2 · updates WebSocket C2 · attachment C2 · method guard C2 · host API C2 | - |
| callers (9) | anonymous loopback C2 · session C3 · bearer C3 · full device C5 · limited device C5 · remote entry without device C5 · webhook C4 · preview ticket C4 · static files C4 | - |
| `GET /auth/session` statuses (2) | 200 C3 · 503 C6 | - |
| `POST /auth/login` statuses (7) | 200 C10 · 400 C10 · 401 C10 · 403 C10 · 409 C10 · 429 C11 · 503 C6 | - |
| `POST /auth/logout` statuses (3) | 200 C12 · 403 C12 · 503 C6 | - |
| `PUT /auth/account` statuses (6) | 201 C7 · 400 C9 · 401 C8 · 403 C8 · 409 C7 · 503 C6 | - |
| `POST /auth/account/password` statuses (7) | 200 C13 · 400 C9 · 401 C13 · 403 C8 · 404 C13 · 429 C11 · 503 C6 | - |
| one-way doors (7) | 1 C5 · 2 C9 · 3 C10 · 4 C20 · 5 C29 · 6 C14 · 7 C32 | - |
| approval configuration (4) | nothing C20 · auth token C20 · approval token only C20 · desktop secret only C20 | - |
| ways a session ends (5) | logout C12 · change C13 · reset C14 · limit C16 · idle or cap C19 | - |
| onboarding endings (3) | finish C31 · skip last C31 · skip middle C30 | - |
| ways a folder is assigned (4) | create project C32 · update main folder C32 · assign workspace C32 · add workspace C32 | - |

## Swept

- validation: C9, C17
- failure modes: C6
- idempotency: C7, C32
- authorization: C2, C8, C20
- concurrency: C7, C11, C32
- data lifecycle: C19, C16
- dependency failure: C6
- state transitions: C13, C14, C15
- observability: C21

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** nothing yet; login screen, Settings block and onboarding step are to be walked in the running app by whoever may start it
