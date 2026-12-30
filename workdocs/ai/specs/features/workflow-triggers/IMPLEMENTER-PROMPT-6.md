# Implementer, workflow-triggers slice 6: by GitHub

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 of this spec is approved and merged in your base (`harness-workflow-triggers`, `fire` and `useNote` exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A signed delivery of GitHub starts the workflows that wait for that event, once.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `plugins/webhook/AGENTS.md`; `plugins/webhook/src/backend/bundle.ts` (`resolveService`, `activation`), `services/WebhookRuntimeService.ts` (`register`, `dispatch`: a rule may answer `null`), `services/WebhookSettingsService.ts` (`snapshot`), `shared/contracts.ts` (`VerifiedWebhookDelivery`).
2. `WorkflowTriggerService.ts`, `fire` and `useNote`.

## Build

**`plugins/webhook/src/backend/workflowRule.ts`** (new): `workflowTriggerRule(triggers: { fire(event): Promise<void> }): WebhookRule<"github">`, id `workflow-triggers`, kind `github`. `run` makes the event, awaits `fire`, and answers `null`. The types it uses of the core are written there as small interfaces, as the ones of the runtime: the plugin imports nothing of the host.
- Id: `github:<source>:<deliveryId>`.
- `data`: `event` = `delivery.event.name`; `action` = `payload.action` when it is a text; `repository` = `payload.repository.full_name`; `branch`: of `push`, `payload.ref` with no `refs/heads/`; of an event with `pull_request`, `payload.pull_request.base.ref`; of `workflow_run`, `payload.workflow_run.head_branch`; else absent. And `github: { event, action, repository, branch, sender, title, body, url, number }`, from `sender.login` and the `pull_request`, `issue` or `release` that comes; `body` cut at 4,000 characters, each other text at 300. A field that is not a text or a number is left out.
- `text`: `GitHub: <event><" " + action> in <repository>`.
- `ping` gives no event.

**The bundle**: inside `activation.register`, after the runtime is initialized: `const triggers = resolveService(ctx, "harness-workflow-triggers")`; `ctx.effect(runtime.register(workflowTriggerRule(triggers)))`; and `ctx.effect(triggers.useNote("github", async () => settings.snapshot().enabled ? undefined : "The GitHub entry is turned off"))`. With no such service (an older host) the rule is not registered, with one warning.
**In the core**: with no reader of the note for `github`, the note is `The webhook plugin is turned off`.

The rule ends when the events are stored and their runs asked for: no run is waited for, so turning the plugin off does not wait for one.

## Tests first

`tests/integration/plugins/webhook/workflow-github.test.ts` (new; a signed delivery by the route, as the tests that exist beside it): "a delivery starts it once when it fits"; "a delivery with a wrong signature starts nothing"; "says when the entry is off", with the plugin off too.
`tests/unit/plugins/webhook/workflow-rule.test.ts` (new): a table with `push`, `pull_request`, `issues`, `release`, `workflow_run`, `ping`, and a payload with fields of other types.

## Checks

```bash
npm --prefix plugins/webhook run build
npx vitest run tests/unit/plugins/webhook tests/integration/plugins/webhook tests/integration/core/workflow   # all pass
npx vitest run tests/unit/structure   # all pass
```

## Documentation in the same change

`plugins/webhook/README.md` and `AGENTS.md`: the rule that comes with the plugin; `PARITY.md`.

## Refused

- A new entry from outside, or a change of the signature.
- The payload whole in an event, a log or a run.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-6.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
