# Implementer, slice 8: documentation and the whole suite

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 7 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-7.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** What exists is described, and everything passes.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## What to do

1. Read the reports of slices 1 to 7. Each `DECISION FLAGGED FOR REVIEW` stays in them; do not change what was decided.
2. Documentation: root `AGENTS.md`, the lines of `usage/` and `cost/`; `plugins/usage/README.md` and `AGENTS.md`; `src/backend/core/AGENTS.md`; `workdocs/5-HowToUse.md`, a section "Usage and budgets" with the six limits, what happens at each, the order in which they are asked, and what is not counted; `workdocs/ai/project/instructions.md`, Decisions: "A limit is of the local month, in its currency"; `workdocs/ai/skills/harness-ui/api.json`; `PARITY.md`, with what is not there: alerts by e-mail, requests per minute of a provider, a limit for one folder.
3. Look for what nothing uses: every key of `plugins/usage/src/ui/i18n/en.json` and every slot of the `theme.ts` of `screens`, `attribution` and `summary` is named in a template or a class; what is not leaves, in both languages.

## Checks

```bash
npm run build && npm run build:plugins
npm run lint
npm run test:unit
npm run test:integration
npm run test:frontend
```

All pass. A test that fails also at the commit before slice 1 of this spec is named in the report with that proof (`git worktree add` in your scratch folder, never in the repository), and is not touched.

## Refused

- A change of behaviour.
- A second model, service, route or setting for something that exists. The owner of each decision is in `plan.md`.
- A connection, an event stream or a timer that asks the server for a state.
- A looser rule or a longer list in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>`, then `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product. The texts in Portuguese are only in the `pt` catalogues.
- One test run at a time. The whole suite runs once, at the end.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes; `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` print nothing; `npx eslint <the files you changed>` prints no error.
2. Write `workdocs/ai/reports/REPORT-usage-budgets-8.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
