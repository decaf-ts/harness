# Implementer, workflow-triggers slice 5: by a ticket

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 of this spec is approved and merged in your base, and `BoardSyncService` has `onTicket` and `settings` (`board-columns` 6 and 6B). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** "Jira ticket moved to In progress" starts a workflow, and the trigger says when nobody can tell it.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `src/backend/core/board/BoardSyncService.ts`: `onTicket`, `settings`, `sync`; `BoardService.intake`.
2. `src/backend/core/workflow/cardEvents.ts` (slice 4) and `WorkflowTriggerService.useNote`.

## Build

**`src/backend/core/board/BoardSyncService.ts`**: the event of `onTicket` gains `first: boolean`: true for every ticket of the first reading of a binding (no row of its log is older than this reading). The bringing by address is never `first`.

**`src/backend/core/workflow/ticketEvents.ts`** (new): `registerTicketEvents(deps: { sync: BoardSyncService; triggers: WorkflowTriggerService }, ...args): () => void`.

| Ticket | Event | Id |
| --- | --- | --- |
| `new`, not `first` | `data.event: "new"` | `ticket:<source>:<external id>:new` |
| `moved` | `data.event: "moved"` | `ticket:<source>:<external id>:<revision of the card>` |
| any, `first` | none | - |

`data`: `event`, `source`, `status` (`to`, or the present one), `from`, `labels`, and `ticket: { id, title, description, status, from, url, labels }`, the description cut at 4,000 characters. `projectId`, `cardWorkflowId` from the card. `text`: `<Source title> ticket <id> is new`, `<Source title> ticket <id> moved from "<from>" to "<to>"`.

A new ticket also makes a card, so a workflow by `created` cards starts too: they are two triggers of two workflows, and each starts once.

**The note**, `useNote("ticket", ...)`, by `settings({ projectId })`, the first that is true: the source is not on → `The source is turned off`; no binding, or not enabled → `The source is not connected`; `direction` `push` → `The source is only written`; `everyMinutes` 0 → `The source is read only when you ask`. The trigger stays on: when it is solved, it hears again. `view` asks the note each time.

## Tests first

`tests/integration/core/workflow/workflow-ticket.test.ts` (new, with a source of the test): "a new ticket and a moved one start it, the first reading does not"; "says when the source cannot tell" (the four); "a status written by the system itself starts nothing"; "the status is compared with no difference of case"; "the same change read twice starts it once"; "a ticket brought by address is new".
`tests/integration/core/board/board-sync.test.ts` (add): "only the first reading is said to be the first".

## Checks

```bash
npx vitest run tests/integration/core/workflow tests/integration/core/board tests/unit/core/workflow   # all pass
npx vitest run tests/integration/server/board-sources.test.ts tests/integration/server/workflow-triggers.test.ts   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md`; READMEs of `plugins/board-jira` and `plugins/board-github`: a ticket can start a workflow; `PARITY.md`.

## Refused

- A second reading of a source, or one with a time of the trigger: how often is a setting of the source.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-5.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
