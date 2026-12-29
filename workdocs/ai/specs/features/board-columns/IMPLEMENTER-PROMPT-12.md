# Implementer, board-columns slice 12: Linear and Zendesk

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 11 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person connects Linear and Zendesk in the same page and by the same rules; their tickets become cards and follow them.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html` (the list at the left). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/board-gitlab/` and everything slice 11 changed to add it: `git show --stat <commit of slice 11>`.
2. `node_modules/@decaf-ts/integrations/lib/esm/io/graphql/GraphqlService.js` (`request`, with `headers`); `lib/types/shared/http/HttpApiService.d.mts` (`HttpApiService`, `authHeaders`, `client`), entry `@decaf-ts/integrations/shared/http`.
3. `src/backend/core/board/sources.ts` (`BOARD_SOURCES` and the table of fields).

Both are added by the list of slice 11: package from the one before, `BOARD_SOURCES` with `group: "tickets"`, right after `jira`, the same files, the link in `node_modules`, not on by default. Icons: `ti-ticket` for Linear, whose mark the sprite of the library does not have, and `ti-headset` for Zendesk.

## Linear: `plugins/board-linear`, id `board.linear`, `linear`

Over `GraphqlService`, endpoint `https://api.linear.app/graphql`, with no field of address. The key goes in the header of each request, `Authorization: <key>`, with no `Bearer`: it is a personal key; `token` of the service is not given. Write in the README and in the report that no request was made to the real service. An answer with `errors` is a failure, with the first message, masked.
- Config: `teamKeys: string[]` (1 to 20, `/^[A-Z][A-Z0-9]{0,9}$/`).
- `intake`: `issues(first: 100, after: $after, orderBy: updatedAt, filter: { team: { key: { in: $keys } }, updatedAt: { gte: $since } })` with `nodes { id identifier title description url priority updatedAt state { name type } labels { nodes { name } } cycle { name number } }` and `pageInfo { hasNextPage endCursor }`; up to 10 pages; with no `since` the variable of the filter is left out.
- `externalId` = `identifier`; `externalStatus` = `state.name`; `status`, the guess with no mapping, by `state.type`: `completed` → `done`, `canceled` → `cancelled`, `started` → `in_progress`, else `todo`; `priority`: 1 `critical`, 2 `high`, 3 `medium`, 4 `low`, 0 none; `sprint: <cycle.name, or "Cycle " + number>`; no `comments`.
- `check`: `viewer { id }` and `teams(filter: { key: { in: $keys } }) { nodes { key } }`; a key that is missing → `Linear has no team "<key>"`.
- `knows`: `https://linear.app/<any>/issue/<KEY-1>` with a team of the config; `pick`: `issue(id: $identifier)` with the same fields.
- `writeStatus`: the state read first; `workflowStates(filter: { team: { key: { eq: $key } } }) { nodes { id name } }`; the one with the name (trimmed, no difference of case) → `issueUpdate(id: $identifier, input: { stateId: $stateId }) { success }`; none → `Linear has no state "<to>" in the team <key>`. `comment`: `commentCreate(input: { issueId: $id, body: $body }) { success }`, with the `id` of the issue; the text of GitHub, for Linear reads Markdown, with no `<details>`.
- Key in the vault: `LINEAR_BOARD_<8>`; prefixes `LINEAR_`, `HARNESS_LINEAR_`.

## Zendesk: `plugins/board-zendesk`, id `board.zendesk`, `zendesk`

`BoardZendeskService extends HttpApiService`, `serviceName = "Zendesk"`, `authHeaders` = `Authorization: Basic <base64 of "<username>/token:<key>">`.
- Config: `baseUrl` (`https://<name>.zendesk.com`, by `safeBaseUrl`, with no `network`), `username` (the e-mail of the account), `query` (0 to 500 characters, words of the search of Zendesk, empty is every ticket).
- `intake`: `GET /api/v2/search.json` with `query=type:ticket <query> updated>=<since, the day in ISO>`, `sort_by=updated_at`, `sort_order=desc`, `per_page=100`, `page` 1 to 10: the search gives at most 1,000. It ends with `next_page` null or a ticket older than `since`.
- `externalId` = the number as text; `title` = `subject`, else `Ticket <id>`; `description`; `externalStatus` = `status`, one of `new`, `open`, `pending`, `hold`, `solved`, `closed`; the guess: `solved` and `closed` → `done`, `pending` and `hold` → `blocked`, else `todo`; `priority`: `urgent` `critical`, `high` `high`, `normal` `medium`, `low` `low`; `labels` = `tags`; `externalUrl` = `<baseUrl>/agent/tickets/<id>`; no `comments`.
- `check` = `GET /api/v2/users/me.json`: a `401`, or the `id` of the user is null → `The key was refused`.
- `knows` = an address of that host with `/agent/tickets/<n>` or `/tickets/<n>`; `pick` = `GET /api/v2/tickets/show_many.json?ids=<up to 100>`.
- `writeStatus`: `to` one of `open`, `pending`, `hold`, `solved`; another → `Zendesk has no status "<to>" that can be written`; the ticket read first; `closed` → `A closed ticket of Zendesk cannot change`; else `PUT /api/v2/tickets/<id>.json` with `{ ticket: { status } }`. `comment` = the same route with `{ ticket: { comment: { body, public: false } } }`: a note of the team, **never** seen by the customer; plain text, by the form of Jira with no marks of code.
- A `429` → failure with `Zendesk asked to wait`, and the next interval tries again. Key: `ZENDESK_BOARD_<8>`; prefixes `ZENDESK_`, `HARNESS_ZENDESK_`.

## Map of the page

| Part of the base | Region | Component and exact props | Style | Text (`harness.board.sources.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| "Linear", "Zendesk" in the list | `left`, group Tickets, after Jira | rows of the list of slice 11 | as it is | the title of the source | slice 11 |
| Linear: teams and key | card 1 | model `BoardLinearConnectionForm`: `teamKeys` | of the kit | `teamKeys` | `BoardGithubConnectionForm` |
| Zendesk: address, account, key | card 1 | model `BoardZendeskConnectionForm`: `baseUrl`, `username` | of the kit | `baseUrl`, `username` | `BoardJiraConnectionForm` |
| Zendesk: filter | card 2, in the place of the JQL | text field | of the kit | `zendeskQuery` | `jql` |
| states to write | card 3: Linear the text field of slice 8; Zendesk the select of slice 10 with its four states | as there | as there | `state.open`, `state.pending`, `state.hold`, `state.solved` | slices 8 and 10 |
| comment | card 2, `writeEvidence`; for Zendesk its help says that it is a note of the team | as there | as there | `writeEvidenceZendesk` | slice 8 |

States: the ones of slice 7.

| Key (under `harness.board.sources`) | en | pt |
| --- | --- | --- |
| `teamKeys` | Teams, by their keys, separated by commas | Equipes, pelas chaves, separadas por vírgulas |
| `zendeskQuery` | Only the tickets that match (search of Zendesk) | Só os tickets que correspondem (pesquisa do Zendesk) |
| `state.pending` / `state.hold` / `state.solved` | Pending / On hold / Solved | Pendente / Em espera / Resolvido |
| `writeEvidenceZendesk` | A note of the team: the customer does not see it. | Uma nota da equipe: o cliente não a vê. |

## Tests first

`plugins/board-linear/tests/unit/provider.test.ts` and `plugins/board-zendesk/tests/unit/provider.test.ts` (new; the client is given, with answers of the forms above): items, pages and end, `since`, `check` right and refused, `knows`, `pick`, each state written, already there, none; the header of the key, and no key in an error.
`plugins/board-zendesk/tests/unit/provider.test.ts` also: "a comment is never public".
`tests/integration/core/board/board-sync.test.ts` (add): "Linear is read and written as the others"; "Zendesk is read and written as the others".
`sources.component.spec.ts` (add): the two in "draws the parts of the map for each source". `tests/unit/plugins/board-bundles.test.ts` (add): the two bundles.

## Checks

```bash
npm --prefix plugins/board-linear run build && npm --prefix plugins/board-zendesk run build && npm --prefix plugins/extensions-marketplace run build && npm --prefix plugins/board run build
npx vitest run plugins/board-linear/tests plugins/board-zendesk/tests plugins/extensions-marketplace/tests tests/integration/core/board tests/integration/server/board-sources.test.ts tests/unit/plugins/board-bundles.test.ts tests/unit/structure   # all pass
npx vitest run tests/integration/server/live-route-coverage.test.ts tests/integration/server/p9v-plugin-contributions-live.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

READMEs of the two plugins; the module map of the root `AGENTS.md`; door 6 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **No new component**, except one this page names as new. The order is: use the ready one as it is; give it the content or the input it takes; add an input to it, in the plugin that owns it. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens. No colour literal, no size by hand, no `style`, no `styles:`, no semantic class. The dark pair is in the same class string. A button you add takes `fill`, `color` and `size`, never `[unstyled]`; a select or an input takes no `className` of look.
- Action buttons are aligned to the RIGHT, the main one last. In a window: `<div dcfModalFooter>`, with no class of its own.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px, where the parts of a row wrap.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A public comment in Zendesk. A call to the real Linear or Zendesk in a test.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/board-columns/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-board-columns-12.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
