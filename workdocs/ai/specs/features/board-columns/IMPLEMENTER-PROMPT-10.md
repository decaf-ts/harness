# Implementer, board-columns slice 10: GitHub too follows the card, and the change goes in the comment when the person wants

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 9 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An issue of GitHub closes and opens again with its card, as a ticket of Jira moves; and the comment with the result may have the change and the last lines of the checks.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html` ("Write status back", "Diff + logs + cost summary", "Open log"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/board-github/src/provider.ts` as slices 6 and 8 left it; `src/backend/core/board/BoardSyncService.ts` (the writing), `sources.ts` (`readSourceConfig`).
2. `node_modules/@decaf-ts/integrations/lib/esm/devops/github/GithubService.js`: `repoPath`, `commentOnIssue`; `client` is the axios instance of `HttpApiService` and is `protected`.
3. `TaskFlowService.evidence(taskId)` (Teams 11): `change.stat`, `change.files`, `change.patch`, the checks with their last lines.
4. `plugins/board/src/ui/components/sources/` (slices 7 and 8).

## Server

**GitHub.** The class `BoardGithubService` of slice 6 (the one that reads the pages) gains `setState(number: number, state: "open" | "closed", reason?: "completed" | "not_planned" | "reopened"): Promise<void>` = `PATCH <repoPath>/issues/<number>` with `{ state, state_reason }`. `writeStatus(externalId, to)` of the provider: `to` is `open`, `closed` or `not planned` (compared trimmed, with no difference of case); another → `done: false`, `GitHub has only open, closed and not planned`. The state is read first (`GET <repoPath>/issues/<number>`): equal → `done`. `externalStatus` afterwards is `open` or `closed`. A `403` or `404` → `done: false`, `The key may not change issues of this repository`.
The number of the issue comes from the `externalId`, whose repository must be the one of the binding; another → `done: false`, `The issue is of another repository`.

**The comment.** `BoardSourceConfig` gains `writeChange: boolean` (default `false`), only read with `writeEvidence`. With it, after the text of slice 8:
````text
<details><summary>Change (<n> files)</summary>

```diff
<patch>
```
</details>
<details><summary>Checks</summary>

```text
<name>: <last 20 lines>
```
</details>
````
The patch is masked by `scrubSensitivePatterns` and cut at 20,000 characters at the end of a line, with `... cut: the whole change is in the branch <branch>`; a file whose name begins with `.env`, or ends in `.pem`, `.key` or `.p12`, is left out by its name with `(left out)`. Three backticks inside become a longer fence. Jira gets the same content with `{code:diff}` ... `{code}` in the place of the fences and with no `<details>`, cut at 30,000 characters in all, its limit being 32,767. Nothing of this is written when the switch is off: what goes there is seen by all who see the ticket, so the person says it.

## Map of the screen (page of slices 7 and 8)

| Part of the base | Region | Component and exact props | Style | Text (`harness.board.sources.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| "Write status back" for GitHub | card 2 | the switch `writeStatus` of slice 8, now drawn for GitHub too | of the kit | as it is | slice 8 |
| name of the status for each column, GitHub | card 3 | in the place of the text field, `ngx-decaf-select` with "Do nothing", "Open", "Closed", "Not planned" | `harnessSettingsRowTheme` | `state.none`, `state.open`, `state.closed`, `state.notPlanned` | slice 8, `statusBack` |
| "Diff + logs + cost summary" | card 2, after "Write the result as a comment"; disabled while that one is off | switch of `BoardSourceRulesForm` | of the kit | `writeChange`, `writeChangeHelp` | slice 8, `writeEvidence` |
| "Open log" | card 5, title line | not drawn: the whole log is that card, by page, with "Show more" | - | - | slice 7 |

States: the ones of slices 7 and 8.

| Key (under `harness.board.sources`) | en | pt |
| --- | --- | --- |
| `state.none` / `state.open` / `state.closed` / `state.notPlanned` | Do nothing / Open / Closed / Not planned | Não fazer nada / Aberta / Fechada / Não planejada |
| `writeChange` | With the change and the last lines of the checks | Com a alteração e as últimas linhas das verificações |
| `writeChangeHelp` | All who see the ticket see this code. Keys that are recognised are hidden. | Quem vê o ticket vê este código. As chaves reconhecidas são ocultadas. |

(`state.on`, `state.off` and `state.failed` of slice 7 stay beside them.)

## Tests first

`plugins/board-github/tests/unit/provider-write.test.ts` (add; the client is given): closes, opens again, not planned, already there, a name it does not know, another repository, a key that may not.
`tests/integration/core/board/board-write-back.test.ts` (add): "an issue of GitHub follows its card"; "the change goes in the comment only when it was asked, masked and cut" (a patch with a key, one of 50,000 characters, one with three backticks, a file `.env.local`).
`plugins/board-jira/tests/unit/provider-write.test.ts` (add): the form of the comment and its limit.
`sources.component.spec.ts` (add): "offers the states of GitHub for each column"; "the change needs the comment to be on".

## Checks

```bash
npm --prefix plugins/board-jira run build && npm --prefix plugins/board-github run build && npm --prefix plugins/board run build
npx vitest run tests/integration/core/board plugins/board-jira/tests plugins/board-github/tests tests/integration/server/board-sources.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

READMEs of the two plugins and of the component; door 6 in `workdocs/ai/specs/STATE.md` gains `writeChange`; `PARITY.md`.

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

- The change in a comment with the switch off. A state GitHub does not have.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-10.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
