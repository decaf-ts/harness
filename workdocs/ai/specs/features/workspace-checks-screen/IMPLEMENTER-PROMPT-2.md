# Implementer, slice 2: the suggestion and the file

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 of this spec is approved and in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The program proposes the checks of a project from its own files, and writes `.harness/checks.json` from what is stored, by routes.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md` and `references/persistence.md`. And `security-check`: the files read here are of a repository that may be of anybody.
2. `workdocs/ai/specs/features/workspace-checks-screen/plan.md`: criteria 11 and 12.
3. `src/backend/core/task/checks/TaskChecksService.ts`: how it reads `.harness/checks.json` (real folder, real file, 64 KiB), the limits of a check, and the setup by lock file (teams 9). `workspace-checks.controller.ts`.

## What to build

**`src/backend/core/task/checks/suggest.ts`** (new): `suggestChecks(folder: string): Promise<{ setup?: string; setupMinutes: number; checks: WorkspaceCheck[] }>`. It only reads. Each file is read when it is a regular file, no link, up to 1 MiB; any other, or one that cannot be read or understood, counts as absent. In this order:
1. the setup by lock file: the function of teams 9, moved here or exported from where it is, never written again. `setupMinutes` is 30;
2. `package.json`, an object with an object `scripts`: for `typecheck`, `lint`, `test`, `build`, in this order, each one that is a text not blank → a check with that name. The program is the one of the lock file, `npm` with none: `<program> run <name>`, and `<program> test` for `test`. A `test` equal to the one that `npm init` writes (it contains `Error: no test specified`) is left out;
3. `Makefile`: for `test` and `lint`, a line that begins with the name, spaces or none, and `:`, not `:=` → `make <name>`, named `<name>`, or `make-<name>` when it is taken;
4. `pyproject.toml` that contains `pytest`, without case → `pytest`, named `test`, or `pytest` when it is taken.
`minutes` is 10 for each. The list passes the same limits of `save`: at most 10.

**`TaskChecksService`**
- `suggest(workspaceId, ...args)`: `suggestChecks` of the folder of the workspace. Stores nothing, runs nothing.
- `writeFile(workspaceId, ...args): Promise<ChecksView>`: what is stored in the row of `ownerOf` (slice 1), into the folder of the workspace. Nothing stored → `TaskTransitionError` "There are no checks to write". `.harness` is made when absent; when it is there and is a link or no folder → `TaskTransitionError` "The folder .harness is not a real folder". The file: `{ "version": 1, "setup"?, "setupMinutes"?, "checks" }`, two spaces, a line break at the end, created with the flag `wx` in one write; it exists, a link too → `TaskTransitionError` "The file .harness/checks.json already exists". Then `approvedFileHash` is the SHA-256 of what was written, in the row that slice 1 says for a copy (`approveFile` and `writeFile` of a copy): the person just wrote it. `onChange`.

**Routes**: `GET :id/checks/suggest`: `200`, `403` to a limited device, `404`. `POST :id/checks/file`: `201` with the view, `403`, `personCheck(headers)`, `404`, `409`. None enters `device-routes.ts`.

## Decisions already taken

- The stored checks stay after the file is written; the file rules while it is there (teams 9), and when it is deleted the stored ones hold again.
- The file is written in the folder that the person chose, and no git command runs: it is a change of his, to commit when he wants.

## Tests first

`tests/unit/core/task/suggest-checks.test.ts` (new; temporary folders): one row for each example of criterion 11; "the script that npm writes by itself is no check"; "a taken name gets the name of its program"; "a link, a file above 1 MiB and an invalid package.json give nothing"; "nothing known gives an empty list"; "it changes no file".
`tests/integration/core/task/task-checks-file.test.ts` (new): "writes what is stored, and it may run at once"; "an existing file is not touched, a link neither"; "a folder .harness that is a link is refused"; "nothing stored writes nothing"; "the file written in a copy leaves the one of the main copy approved"; "the file changed after it waits for an approval"; "the file deleted, the stored ones hold again".
`tests/integration/server/workspace-checks.test.ts` (add): the statuses of the two routes, with `401` and `403`.

## Checks

```bash
npm run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/workspace-checks.test.ts   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/checks`); `workdocs/5-HowToUse.md`, "Checks of a repository"; `PARITY.md`.

## Refused

- Storing a suggestion, or running it.
- Writing over a file, or following a link.
- A new package to read YAML or TOML: the words above are enough.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A connection or an event stream of your own, or a page that asks the server on a timer.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Code that may be taken

The behaviour comes from a repository of the owner. When the message that sends you gives a code map, its section B2 names the files and lines that may be copied and adapted, and the ones that may not. Without it, this page is enough: write it from here.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call the real `gh`.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workspace-checks-screen-2.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
