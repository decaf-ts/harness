# Implementer, slice 10: documentation and the whole suite

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 1 to 9 of this spec, 5B and 7B included, are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The documentation says what exists, no test and no text of before is wrong, and everything passes together.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/agents-talk/plan.md` and `checks.md`; the reports `workdocs/ai/reports/REPORT-agents-talk-1.md` to `-9.md`.
2. `AGENTS.md` of the root: "Binding decisions", the module map; `README.md`; `workdocs/5-HowToUse.md`; `workdocs/ai/skills/harness-plugin/SKILL.md`; `PARITY.md`; `workdocs/ai/specs/STATE.md`.

## Part 1: what is written

- `AGENTS.md` of the root: in the binding decision that Teams wrote for the teams, at most 8 lines more: the two ways to ask, one conversation for each pair, whom an agent may ask, where a chain ends, what a pause stops, and that a room runs no model of its own. In the module map, one line each for `src/backend/core/task` (`talk.ts` (whom, and who may ask for code), `chain.ts`, `room.ts`, `agentActivity.ts`) and for the section "Agents" of the side menu. No history.
- `README.md` of the root and `workdocs/5-HowToUse.md`: one section, "Agents that talk", with the main conversation, the pause, the limits and the rooms: at most 40 lines in all; join what slices 5 and 9 wrote.
- `workdocs/ai/skills/harness-plugin/SKILL.md`: the update item `AgentConversations`.
- `STATE.md`: the ten doors of the plan, each once and with its number. `PARITY.md`: one line for each slice, when it is not there.
- `workdocs/ai/specs/features/teams/COVERAGE.md` is not yours: do not touch it.

## Part 2: nothing of before is wrong

Run each and correct what is false now, in the file that says it; an empty answer is fine:
```bash
grep -rnE 'answerOnly|consult' src plugins --include=*.ts --include=*.md   # a talk that only answers; the kind consult is the call of an agent in an ordinary conversation
grep -rn "wakes the lead\|only the lead" src plugins --include=*.ts --include=*.md                        # also who asked in a main conversation
grep -rn "frozen for this conversation" src plugins --include=*.ts                                         # not for a main conversation
grep -rnE "agents\.pause|agents\.field\.askCode|options\.any|agents\.resume|agents\.limits\.chain|sessionsList\.(agents|room)" src plugins --include=*.json   # each key is in en and in pt
```
Each key, field, route, event and setting of the table "Who makes it, who uses it" in `workdocs/ai/specs/features/agents-talk/COVERAGE.md` exists and is used: check each row and say the result in the report.

## Part 3: everything together

Run the block below once. A failure that is of this spec is corrected in the place that owns it. One that the base of slice 1 also has is written in the report, with the command that shows it, and is not corrected.
Write `workdocs/ai/specs/features/agents-talk/VISUAL-ROUND.md`: what the owner has to look at in his browser, one line each, at most 30 lines: address, what to do, what must happen. It is no proof of anything: no screen was seen.

## Checks

```bash
npm run build && npm run build:plugins
npx tsc -p tsconfig.json --noEmit && (cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)   # print nothing
npm run lint   # no error
npm run test:unit && npm run test:integration   # all pass, or the same failures as the base of slice 1
npm run test:frontend   # all pass, or the same failures as the base of slice 1
```

## Refused

- New behaviour. A fault you find is corrected; a wish is written in the report.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. In this slice the whole suite runs, once. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-10.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
