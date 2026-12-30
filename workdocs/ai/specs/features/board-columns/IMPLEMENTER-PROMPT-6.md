# Implementer, board-columns slice 6: the sources: settings, key and reading, in the server

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 of this spec is approved and merged in your base (`BoardService.intake`, `BoardSourceRegistry` and the board routes exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The server connects Jira and GitHub, for a project or for all, with the key in the vault, says whether the connection answers, and the two providers read every page and know the form of a ticket.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/board-columns/plan.md`: doors 4 to 6, criteria 27 to 36.
2. `src/backend/core/board/BoardService.ts` (`intake`, `intakeScope`, `intakeProjectId`), `BoardSourceRegistry.ts`, `types.ts`.
3. `plugins/board-jira/src/provider.ts` and `contracts.ts`; `plugins/board-github/src/provider.ts` and `contracts.ts`; their tests.
4. `src/backend/core/scoping/`: `IntegrationBindingService` (`create`, `update`, `delete`, `findRow`), `CredentialBindingService`, `EffectiveBindingResolver.findIntegration`, `scope.ts` (`validateConfig` refuses a config key that ends in `key`, `token` or `secret` with a name of a secret).
5. `src/backend/core/credentials/secretStore.ts`: `HarnessSecretStore` (`store`, `retrieve`, `exists`, `delete`); an example of a caller: `plugins/workspaces/src/backend/services/WorkspaceSettingsService.ts`.
6. `src/backend/core/schedule/schedulerLease.ts`; `src/backend/core/llm/redaction.ts`, `scrubSensitivePatterns`.

## Literal shapes

`src/backend/core/board/sources.ts` (new): the types and a pure `readSourceConfig(value: unknown): BoardSourceConfig` that refuses with `BoardSourceError` (`400`) naming the field:

```ts
export interface BoardSourceConfig {
  // Jira
  baseUrl?: string; username?: string; projectKeys?: string[]; jql?: string;
  // GitHub
  owner?: string; repo?: string; state?: "open" | "all";
  /** 0 reads only by hand; else 1 to 1440. Default 0. */
  everyMinutes: number;
  /** Default "pull". "push" reads nothing. */
  direction: "pull" | "both" | "push";
  /** Default true. */
  createTasks: boolean;
  /** Empty: the guess of the provider is used, as today. At most 40 rows, `from` once. */
  statusMap: { from: string; columnId: string; action: "none" | "run" | "stop" | "archive" }[];
  /** Names of the fields of the ticket. */
  fieldMap: { title?: string; description?: string; priority?: string; labels?: string; sprint?: string };
  writeStatus: boolean;
  statusBack: { columnId: string; to: string }[];
  writeEvidence: boolean;
}
```
Defaults: `writeStatus: false`, `writeEvidence: false`, `statusBack: []`, `fieldMap: {}`, `state: "all"`. An unknown key is refused.

`ExternalTaskInput` (core and the two `contracts.ts`) gains `externalStatus?: string`, `labels?: string[]`, `updatedAt?: number`. `BoardSourceProvider` gains, all optional: `check?(scope): Promise<void>`; `pick?(links: readonly string[], scope): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]>`; `knows?(link: string): boolean`; and `intake(scope, options?: { since?: number })`. `BoardIntakeScope` gains `config?: BoardSourceConfig`.

## Build

**`BoardSyncService`** (`src/backend/core/board/BoardSyncService.ts`, `@service("harness-board-sync")`). In this slice:

```ts
settings(scope: { projectId?: string }, ...args): Promise<BoardSourceSettingsView[]>
save(sourceId: string, input: { projectId?: string; enabled: boolean; config: unknown; key?: string }, ...args): Promise<BoardSourceSettingsView>
forget(sourceId: string, scope: { projectId?: string }, ...args): Promise<{ removed: boolean }>
test(sourceId: string, scope: { projectId?: string }, ...args): Promise<{ ok: boolean; why?: string }>
```
```ts
export interface BoardSourceSettingsView {
  sourceId: string; title: string;
  /** The plugin of the source is on. */
  on: boolean;
  binding?: { id: string; projectId?: string; enabled: boolean; config: BoardSourceConfig; keySaved: boolean };
  last?: { at: number; ok: boolean; why?: string };
  /** Names of status seen in the tickets of this source. */
  statuses: string[];
}
```
- `settings` always answers `jira` and `github`, then any other registered source; `binding` is the one of the project itself, or of all projects when no `projectId` is asked; one that comes from "all" while a project is asked has no `projectId`. In this slice `last` is absent and `statuses` is `[]`: slice 6B makes the log they come from.
- `save`: the source must be `jira`, `github` or registered, else `404`. The scope is the project, or the organization. Order: check the whole input; the integration binding (created disabled when new, for its id gives the name); the key in the vault under that name; the credential binding with its `secretRef`; the link, `credentialBindingId`; the config; at last `enabled`. The name in the vault is `JIRA_BOARD_<8>` or `GITHUB_BOARD_<8>`, the first 8 hex of the sha256 of the integration binding id, in capitals; `secretRef: "secretRef:<name>"`. `key` 1 to 4,000 characters. A failure in the middle leaves `enabled` as it was and is answered. `enabled: true` with no key saved → `400` "Give the key first".
- `forget`: the integration binding, the credential binding, the key. The cards stay.
- `test` calls `check` of the provider with the binding of that scope; no binding, or no key saved → `ok: false`, "Give the address and the key first". It creates nothing.
- Every `text` and every error that leaves goes through `scrubSensitivePatterns` and is cut at 300 characters. The key is never put in an error: compare the message with the key and replace it by `***`.

**`BoardService.intake`** changes in one thing here: For GitHub also a card with only the number and the same `externalUrl`: its `externalId` becomes the full one. Without it, the new id would make a second card of each one that exists. The rest is of slice 6B.

**The two providers**
- The key: `environmentSecretResolver` asks the vault first: `Service.get("harness-secret-store")`, `exists(name)` then `retrieve(name)`; with no vault or no such name, the environment as today. The test of the prefix comes before both.
- Jira: with project keys and no `jql`, `... order by updated DESC`. It reads pages of 100 by `nextPageToken`, up to 10, and stops when a page has no `nextPageToken`, or when its last ticket has `updated` before `since` less 5 minutes. `fields` = the ones of today, `updated`, `labels`, and the ones named by `fieldMap`. `externalStatus` = `fields.status.name`. `labels` = the field of `fieldMap.labels`, `labels` when absent; `sprint` is read only when `fieldMap.sprint` is named (`/^[A-Za-z][A-Za-z0-9_]*$/`): of a list of objects, the `name` of the one with `state` `active`, else of the last one; it enters as `sprint: <name>`. `title`, `description`, `priority` read a path as `fields.summary` or `summary`: letters, digits, `_` and `.`, up to 100 characters; `priority` takes the `name` of an object. `externalUrl` = `<baseUrl>/browse/<key>`. `check` = one search with `maxResults: 1`. `knows` = an `https` address with the host of the binding and `/browse/<KEY-1>`; `pick` = one search `key in (...)`.
- GitHub: a class `BoardGithubService extends GithubService`, in the plugin, with `issuesPage({ page, state, since })` = `this.client.get(<repoPath>/issues)` with `sort=updated`, `direction=desc`, `per_page=100` and `since` in ISO; it answers the issues, by `mapIssue`, with no pull request, and `last: true` when the answer had fewer than 100 rows before the pull requests were taken out: `listIssues` takes them out first, so its number does not say whether there is more. Up to 10 pages. `externalId` = `<owner>/<repo>#<number>`. `externalStatus` = `open` or `closed`; `labels` as they come. `check` = `getRepository`. `knows` = `https://github.com/<owner>/<repo>/issues/<n>` of the repository of the binding, or the host of its `baseUrl`; `pick` goes through the pages with `state: "all"` until it finds each one, else "Not among the last 1,000 issues".
- `serviceConfig` takes `username`, `baseUrl` and the rest from the config as today.

**Routes**: `GET /board/sources/settings`, `PUT /board/sources/:sourceId/settings`, `DELETE /board/sources/:sourceId/settings` and `POST /board/sources/:sourceId/test`, with what goes in, out and the statuses of the table "Surface" of the plan, in a new `src/backend/server/controllers/board-sources.controller.ts` registered before `BoardController`: the writings and the test refuse a limited device with `403` (`assertComputerOnly` of slice 3). `GET /board/sources/settings` goes in `device-routes.ts`.

## Tests first

The client is given to the provider (`createClient`), never a network.
`tests/integration/core/board/board-sync.test.ts` (new): "the test of a source creates nothing"; "forgetting a source keeps the cards"; "a failure in the middle of a save leaves it as it was"; "an old card of GitHub gets its full id and stays one".
`plugins/board-jira/tests/unit/provider-intake.test.ts` and `plugins/board-github/tests/unit/provider-intake.test.ts` (add): pages and where they stop, `since`, the field map, `knows` with an address of another host, `pick`, the key from the vault before the environment.
`tests/integration/server/board-sources.test.ts` (new): "the key is saved in the vault and answered nowhere" (search the key in every file of the data folder, every answer and every log line of the test); "the routes of the sources answer each status" (a table, with the routes of this slice); "the environment of today goes on working".

## Checks

```bash
npm --prefix plugins/board run build && npm --prefix plugins/board-jira run build && npm --prefix plugins/board-github run build
npx vitest run tests/integration/core/board tests/integration/core/scoping plugins/board-jira/tests plugins/board-github/tests   # all pass
npx vitest run tests/integration/server/board-sources.test.ts tests/unit/plugins/board-bundles.test.ts tests/unit/structure   # all pass
```

## Documentation in the same change

READMEs of the two plugins (the key in the vault, the fields, the pages); `src/backend/core/AGENTS.md`; doors 5 and 6 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

## Refused

- A key in a config, a log, an answer or an error.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-6.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
