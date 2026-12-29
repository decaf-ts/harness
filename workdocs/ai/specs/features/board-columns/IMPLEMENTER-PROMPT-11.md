# Implementer, board-columns slice 11: GitLab, and the list of integrations of the base

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 10 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person connects GitLab, also a server inside his own network, as he connects Jira and GitHub; the page has the list with groups and search, ready for more sources.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/board-github/` whole (package, `src/`, `tests/`): the model of a source plugin. Where a source is named besides its folder: `git grep -ln "harness-board-github" -- ':!workdocs' ':!plugins/board-github'`, and `PLUGIN_ICONS` in `src/shared/constants/plugin-icons.ts`.
2. `node_modules/@decaf-ts/integrations/lib/esm/devops/gitlab/GitlabService.js` and its types.
3. `src/backend/core/board/BoardSyncService.ts` (`settings`, `save`, the name of the key), `sources.ts`.
4. `plugins/board/src/ui/components/sources/` (slices 7 to 10), its service, handler and models.
5. `harness-plugin-sdk/package.json`, `src/`: how a sub-entry is exported.
6. `plugins/skills/src/ui/components/`: a list of the settings with `ngx-decaf-harness-settings-rows` and a search.

## A guard of addresses for all, once

`provider.ts` of Jira and of GitHub have the same functions (`canonicalHost` to `safeBaseUrl`, `secretName`, `environmentSecretResolver`). Move them, as they are, to `harness-plugin-sdk/src/source.ts`, sub-entry `@decaf-ts/harness-plugin-sdk/source`, and import them in the two plugins, whose tests pass unchanged. The name of the service and the prefixes enter as arguments.
`safeBaseUrl(value, { service, allowHttp?, network? })`: with `network: true` an address of the network of the person passes (10., 172.16. to 172.31., 192.168., 100.64. to 100.127., `fc00::/7`) and also this computer (`localhost`, 127., `::1`); `0.0.0.0`, 169.254., `fe80::/10`, `ff00::/8` and the names of `UNSAFE_METADATA_HOSTS` other than `localhost` never do. `https` always.
`BoardSourceConfig` gains `network: boolean` (default `false`), for `jira`, `github` and `gitlab`: a company server is often inside, and until now it was refused with no way out.

## GitLab

**`plugins/board-gitlab/`**, package `@decaf-ts/harness-board-gitlab`, id `board.gitlab`, made file by file from `plugins/board-github`, contribution `{ kind: "boardSource", id: "gitlab", title: "GitLab", order: 40 }`. The class `BoardGitlabService extends GitlabService` gives, over `client`:
- `issuesPage({ page, state, since })` = `GET <projectPath>/issues` with `order_by=updated_at`, `sort=desc`, `scope=all`, `per_page=100`, `updated_after`;
- `issue(iid)`, `setState(iid, "close" | "reopen")` = `PUT <projectPath>/issues/<iid>` with `{ state_event }`.
The provider: `externalId` = `<path of the project>#<iid>`, from `references.full`; `externalStatus` = `open` for `opened`, else `closed`; `labels` as they come, and the title of the milestone as `sprint: <title>`; `comments` = `user_notes_count`; `updatedAt` = `updated_at`; `externalUrl` = `web_url`; pages, `since` and the end as GitHub (up to 10 pages, the raw page with fewer than 100). `check` = `getProject`. `knows` = an `https` address of the host of the binding with `/<path>/-/issues/<n>` or `/<path>/-/work_items/<n>`; `pick` = `issue(iid)`. `writeStatus`: `open` or `closed`, read first. `comment` = `commentOnIssue`, by the text of GitHub.
Config: `projectPath` (`group/sub/name`, 1 to 200 characters), sent as `projectId` percent-encoded once; `baseUrl` empty is `https://gitlab.com/api/v4`; a given address with no `/api/` at its end gains `/api/v4`; `state`. Key: header `PRIVATE-TOKEN`, by the service; name in the vault `GITLAB_BOARD_<8>`, prefixes `GITLAB_`, `HARNESS_GITLAB_`.

**`src/backend/core/board/sources.ts`** gains the one list of what the program knows, and `settings` answers it whole, then any other registered source:
```ts
export const BOARD_SOURCES = [
  { id: "jira", title: "Jira", group: "tickets", plugin: "@decaf-ts/harness-board-jira", secret: "JIRA_BOARD_" },
  { id: "github", title: "GitHub", group: "code", plugin: "@decaf-ts/harness-board-github", secret: "GITHUB_BOARD_" },
  { id: "gitlab", title: "GitLab", group: "code", plugin: "@decaf-ts/harness-board-gitlab", secret: "GITLAB_BOARD_" },
] as const;
```
`BoardSourceSettingsView` gains `group: "tickets" | "code" | "other"` and `plugin?: string`; the page takes the package from it. The fields of `BoardSourceConfig` that each source takes are a table beside it; one of another source is refused.

**Where a new plugin enters**: every file the search of step 1 names, with the line of GitLab after the one of GitHub: `package.json` (`build:plugins`, the workspace dependency), `package-lock.json` and `desktop/server/package-lock.json` (the two blocks of GitHub copied and renamed, by hand), the catalogue of `extensions-marketplace` (`category: "integrations"`), the tests that list the plugins, and `PLUGIN_ICONS` (`ti-brand-gitlab`). It is **not** in `DEFAULT_ENABLED_PLUGINS`: the switch of the page turns it on. No install: `ln -s ../../plugins/board-gitlab node_modules/@decaf-ts/harness-board-gitlab`, which git ignores; write in the report that each checkout needs `npm install` after the merge.

**Only some labels.** `BoardSourceConfig` gains `labels: string[]` (0 to 10 of 1 to 100 characters, with no comma; default `[]`), for `github` and `gitlab`: both take `labels` in the request, joined by commas, and answer the issues that have **all** of them. In `issuesPage` of both. An issue that lost the label is no more read: its card stays as it is. Jira and Zendesk have their own filter.

## Map of the page

| Part of the base | Region | Component and exact props | Style | Text (`harness.board.sources.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| list at the left | `left` of the layout, `{ layout: 1 }`, with the cards in `main`, `col: 3`; the tabs of slice 7 go away. Under `md` the list is over the cards | `ngx-decaf-harness-settings-card` for each group, with `ngx-decaf-harness-settings-item [label]` for each source; the chosen one marked as the providers mark theirs, `aria-current="true"` | `harnessSettingsRowTheme` | `group.tickets`, `group.code`, `group.other` | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` and its list |
| "Search integrations…" | over the list | `ngx-decaf-input type="search" [placeholder] (inputEvent)`; it filters the names on screen | of the kit | `search`, `searchNone` | the search of slice 5 |
| "orbit.atlassian.net", "not connected" | second line of each row | `[helperText]`: the host or the project, else `notConnectedShort` | of the kit | `notConnectedShort` | - |
| "on", "off" | right of each row | the badge of slice 7 | of the kit | `state.*` | slice 7 |
| GitLab: address, project, key | cards 1 to 5 | as GitHub; the model `BoardGitlabConnectionForm` with `projectPath`, `baseUrl`, `network`; states of card 3 as slice 10, with no "Not planned" | of the kit | `projectPath`, `gitlabBaseUrl` | slices 7 and 10 |
| label filters (product plan 5.7.2) | card 2 of GitHub and GitLab, first field | text, names separated by commas | of the kit | `onlyLabels`, `onlyLabelsHelp` | `projectKeys` of slice 7 |
| issue or pull request (product plan 5.7.2) | - | not drawn: only issues are cards; a pull request is the delivery of a card, and the spec `pull-request-follow` follows it | - | - | - |
| - (server inside the network) | card 1 of Jira, GitHub and GitLab, last field | switch | of the kit | `network`, `networkHelp` | `createTasks` of slice 7 |

The address keeps the source, `?source=<id>`; the first connected one, else the first, with none. Changing the source with something not saved asks with `presentModalConfirm`.
States: a search with no result: `searchNone`; the others are the ones of slice 7.

| Key (under `harness.board.sources`) | en | pt |
| --- | --- | --- |
| `group.tickets` / `group.code` / `group.other` | Tickets / Code / Others | Tickets / Código / Outras |
| `search` / `searchNone` | Find an integration / None with this name. | Procurar uma integração / Nenhuma com este nome. |
| `notConnectedShort` | not connected | não ligada |
| `projectPath` / `gitlabBaseUrl` | Project (group/name) / Address, only for a server of your own | Projeto (grupo/nome) / Endereço, só para um servidor próprio |
| `onlyLabels` / `onlyLabelsHelp` | Only with these labels / Separated by commas. An issue enters when it has all of them. | Só com estas etiquetas / Separadas por vírgulas. Uma issue entra quando tem todas. |
| `network` / `networkHelp` | This server is inside my network / Without this, only addresses of the internet are accepted. | Este servidor está na minha rede / Sem isto, só são aceites endereços da internet. |
| `unsavedQuestion` | Leave without saving the changes of {name}? | Sair sem salvar as alterações de {name}? |

## Tests first

`tests/unit/harness-plugin-sdk/source.test.ts` (new): "refuses the inside of the network without the word of the person, and metadata always" (the table of addresses, with and without `network`; a name of the internet that resolves inside; http).
`plugins/board-gitlab/tests/unit/provider.test.ts` (new; the client is given): items, pages and end, `since`, address with and without `/api/v4`, `knows`, `pick`, state and comment.
`tests/integration/core/board/board-sync.test.ts` (add): "GitLab is read and written as the others"; "only the issues with the labels of the person are read". `tests/integration/server/board-sources.test.ts` (add): "every known source is answered, also with its plugin off"; "a server inside the network needs the word of the person".
`sources.component.spec.ts` (add): "lists the sources by group, with the state of each, and finds one"; "asks before it leaves something not saved"; the test "draws the parts of the map for each source" gains GitLab.
`plugins/board/src/ui/components/columns/columns.component.spec.ts` (add): "a column can receive the cards of GitLab" (the answer of `boardSources` has it, and no code of the window changes).
`tests/unit/plugins/board-bundles.test.ts` (add): the bundle of GitLab.

## Checks

```bash
npm --prefix harness-plugin-sdk run build && npm --prefix plugins/board-jira run build && npm --prefix plugins/board-github run build && npm --prefix plugins/board-gitlab run build && npm --prefix plugins/extensions-marketplace run build && npm --prefix plugins/board run build
npx vitest run plugins/board-gitlab/tests plugins/board-jira/tests plugins/board-github/tests plugins/extensions-marketplace/tests tests/unit/harness-plugin-sdk tests/integration/core/board tests/integration/server/board-sources.test.ts tests/unit/plugins/board-bundles.test.ts tests/unit/structure   # all pass
npx vitest run tests/integration/server/live-route-coverage.test.ts tests/integration/server/p9v-plugin-contributions-live.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rn "function unsafeIpv4" plugins   # prints nothing
```

## Documentation in the same change

README of the new plugin, of the two others and of the component; the module map of the root `AGENTS.md` (`board-gitlab/`); `harness-plugin-sdk/README.md`; door 6 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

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

- A copy of the guard of addresses in another plugin.
- `npm install`. A plugin turned on by itself.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-11.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
