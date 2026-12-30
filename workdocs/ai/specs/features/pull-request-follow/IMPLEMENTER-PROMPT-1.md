# Implementer, slice 1: the git plugin reads and updates a pull request

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 16B of the teams spec is approved and in your base (`close` takes its third argument), and no slice of teams 18, 18B or 20 touches this change: it may run while they run. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The delivery of tasks can say how a pull request stands, send commits to it, and bring a branch of the remote into a folder. Nobody calls it yet, and the creation of a pull request by the person goes on as it is.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md` and `references/persistence.md`. And `security-check`: the texts read here are written by strangers.
2. `workdocs/ai/specs/features/pull-request-follow/plan.md`: criteria 1 to 9, door 2.
3. `plugins/git/src/backend/services/GitPullRequestService.ts`: `readState` (293), the call of `gh api graphql` and the reading of its answer (442 to 520), `confirmCreate` (765), its push (816 to 898). `plugins/git/src/backend/gh-runner.ts`: it runs in the home of the person and takes `GH_REPO` and `GH_HOST` out, so every call names host and repository.
4. `plugins/git/src/backend/services/GitTaskDeliveryService.ts` and `src/backend/core/task/delivery.ts` (teams 8, 11, 13); `plugins/git/src/backend/git-parsers.ts` (the style of the `...Argv` functions, `pushArgv` 437, `isAncestorArgv` 383, `remotePushUrlsArgv` 366, `pushRemoteArgv` 356); `plugins/git/src/backend/pull-request.ts` (`parseRemoteAddress`).
5. `tests/unit/plugins/git/git-support.ts` (`installFakeGh`, `pullRequestService`, `seedRepo`) and `tests/unit/plugins/git/pull-request.test.ts`.

## The shapes, in `src/backend/core/task/delivery.ts`, declared again in `plugins/git/src/shared/contracts.ts` as the others are

```ts
/** The pull request that delivers a task. */
export interface TaskPullRequest { host: string; repository: string; number: number; url: string }

export interface PullRequestCheck {
  name: string; workflow?: string; result: "pass" | "fail" | "pending";
  /** Word of the site, lower case, such as `failure` or `timed_out`. */
  conclusion: string; url?: string;
  /** What the check itself says, at most 1,000 characters. */
  summary?: string;
  /** Number of the job, only for the actions of the site: its log can be read. */
  job?: string;
}
export interface PullRequestComment {
  id: string; kind: "line" | "general"; thread?: string; author: string;
  /** Owner, member or collaborator of the repository, or an application. */
  trusted: boolean; app: boolean; byAuthor: boolean;
  /** The first of its conversation. */
  opens: boolean; file?: string; line?: number; text: string; url: string;
}
export interface PullRequestReview { id: string; author: string; trusted: boolean; state: "changes" | "comment"; text: string; url: string }
export interface PullRequestState {
  number: number; url: string; state: "open" | "merged" | "closed";
  head: string; base: string; mergedCommit?: string;
  conflict: "yes" | "no" | "unknown"; decision?: "approved" | "changes";
  checks: PullRequestCheck[]; reviews: PullRequestReview[]; comments: PullRequestComment[];
}
export type PullRequestProblem = "no-program" | "signed-out" | "unreachable" | "not-found";
```
and on `TaskDelivery`:
```ts
pullRequestState?(ref: TaskPullRequest): Promise<{ ok: true; state: PullRequestState } | { ok: false; reason: PullRequestProblem }>;
/** The last 20 lines of the steps that failed; nothing when they cannot be read. */
pullRequestLog?(ref: TaskPullRequest, job: string): Promise<string | undefined>;
/** Sends the head of the folder to the branch of an open pull request. Never forces. */
updatePullRequest?(request: { workspaceId: string; path: string; base: string; ref: TaskPullRequest }): Promise<
  { ok: true; head: string; pushed: boolean } | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }>;
/** Fetches a branch of the remote and merges it into the folder. */
bring?(request: { path: string; branch: string; from: "branch" | "base"; base: string; ref: TaskPullRequest; leaveConflict?: true; onlyAhead?: true }): Promise<
  { ok: true; changed: boolean } | { ok: false; reason: "conflict"; files: string[]; from: string } | { ok: false; reason: "no-remote" | "failed"; detail: string }>;
```
`head` (the commit of the branch of a task) and `summary` are there since teams 8: use them, do not write them again. The third argument of `close` (teams 16B) becomes `options?: { keepBranch?: true; pushed?: string }`.

## What to build

**`plugins/git/src/backend/pull-request-state.ts`** (new), pure: the query below and `readPullRequestState(answer: unknown): { state?: PullRequestState; next?: string }`.
```graphql
query PullRequest($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number url state mergeable reviewDecision headRefOid baseRefName
      author { login } mergeCommit { oid }
      reviews(last: 100) { nodes { id state body url authorAssociation author { __typename login } } }
      comments(last: 100) { nodes { id body url isMinimized authorAssociation author { __typename login } } }
      reviewThreads(last: 100) { nodes { id isResolved path line originalLine
        comments(last: 50) { nodes { id body url isMinimized authorAssociation replyTo { id } author { __typename login } } } } }
      commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { __typename
          ... on CheckRun { databaseId name status conclusion startedAt detailsUrl title summary checkSuite { app { slug } workflowRun { workflow { name } } } }
          ... on StatusContext { context state targetUrl description createdAt } } } } } } }
    }
  }
}
```
- `state`: `OPEN`, `MERGED`, `CLOSED` in lower case. `conflict`: `CONFLICTING` is `yes`, `MERGEABLE` is `no`, else `unknown`. `decision`: `APPROVED`, `CHANGES_REQUESTED`; else absent. An author that is gone is `ghost`.
- A check run with a `status` other than `COMPLETED` is pending with that word; else by `conclusion`: `SUCCESS`, `NEUTRAL`, `SKIPPED` pass; `FAILURE`, `TIMED_OUT`, `CANCELLED`, `STARTUP_FAILURE` fail; any other pending. A status context: `SUCCESS` pass; `FAILURE`, `ERROR` fail; any other pending. `job` only when `app.slug` is `github-actions` and `databaseId` is a number.
- One for each pair of workflow and name: the one with the latest `startedAt` (`createdAt` of a context). No date loses to a date; with two equal the later in the list wins.
- `trusted`: `authorAssociation` is `OWNER`, `MEMBER` or `COLLABORATOR`, or the author is a `Bot`. `app`: the author is a `Bot`. `byAuthor`: same login as the author of the pull request, without case.
- Comments of a solved thread, and hidden ones, are left out. `opens` is `replyTo` absent, and `false` for a general one. `line` is `line`, else `originalLine`.
- Reviews: only `CHANGES_REQUESTED` (`changes`) and `COMMENTED` (`comment`) with a text that is not blank.
- An `url` that is not `https` on the host of the pull request is left out of a check, a comment or a review (`isPullRequestUrl(url, host)` of `pull-request.ts`), apart from the `url` of a check, which may be any `https` address.

**`GitPullRequestService`**
- Take the call and the reading of its problems (442 to 520) out into a private `graph(host, query, variables, signal)` that answers `{ data }` or `{ code }` with the codes of today; `readState` uses it. Its answers do not change: the tests that exist prove it.
- `state(ref, ...args)`: at most 5 pages of checks, joined before the rule of one for each name. The codes of today become the ones of the shape, since the core names no program: `gh-missing` is `no-program`, `gh-signed-out` is `signed-out`, `repository-not-found` or a `pullRequest` that is null is `not-found`, and all the rest is `unreachable`. A host that is not GitHub's asks `gh auth status --hostname` first, as `readState` does (422).
- `log(ref, job)`: refuse a `job` that is not digits only. `gh run view --job <job> --log-failed -R <host>/<repository>`; exit not 0, a failure or nothing printed → `undefined`. The last 20 lines, each cut at 500 characters. Keep the last 50 answers by job in memory: the log of a job that ended does not change.
- Take the push (816 to 898) out into a private `pushHead(...)`, used by `confirmCreate` and by `update`.
- `update(workspaceId, ref, { worktree, base }, ...args)`, in the same `serialize` queue: `readState` with `capture`; a `blocked` → `refused` with its code; no `existing`, another number, or another `host` or `baseRepository` than `ref` → `ended`; `remoteHead === head` → `pushed: false`; `remoteHead` not in the history of `head` (`isAncestorArgv`) → `behind`; else `pushHead`, whose code `behind` is `behind` and any other is `refused` with the code in `detail`.

**`git-parsers.ts`**: `fetchArgv(remote, branch)` = `["fetch", "--no-tags", "--recurse-submodules=no", remote, "+refs/heads/<branch>:refs/remotes/<remote>/<branch>"]`, and `fastForwardArgv(ref)` = `["merge", "--ff-only", "--", ref]`.

**`GitTaskDeliveryService`**, the four functions. In `bring`, in the queue of the repository that `merge` uses:
1. the branch checked out is `branch`, else `failed`; the remote: for `branch`, the one of `pushRemoteArgv(branch)`, else `origin`; for `base`, the first remote, the push remote before the others, whose only push address read by `parseRemoteAddress` is `ref.host` and `ref.repository`; none → `no-remote`, detail `No remote of the folder is <repository>`;
2. fetch, with `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C` and `GIT_PUSH_TIMEOUT_MS`; a failure → `failed`, detail `The branch could not be read from the remote`;
3. the fetched commit already in `HEAD` → `changed: false`; `HEAD` in the fetched one → `fastForwardArgv`; else its own `merge` with `into: branch`, `branch: "refs/remotes/<remote>/<name>"`, the message `Merge <remote>/<name> into <branch>` and `leaveConflict`. With `onlyAhead` only the fast-forward is tried: a copy with commits of its own, or with changes in the same files, is `failed` and nothing changes in it. `from` of a conflict is `refs/remotes/<remote>/<name>`. Any other refusal of `merge` → `failed` with its `detail`.
`close` with `pushed` equal to the head of the folder passes `acceptLosses: ["own-commits"]` to `removeWorktree`: these commits are on the site, also when the site made one of them all and deleted the branch. Files not committed still stop it.

## Decisions already taken

- No text of `gh` or git leaves the plugin: codes, and the sentences written here.
- Nothing here writes on the site besides the push.
- The log passes through `scrubSensitivePatterns` in the core (slice 3): a plugin does not import it.

## Tests first

`tests/unit/plugins/git/pull-request-state.test.ts` (new): "reads a merged, a closed and an open one"; "one result for each name of each workflow, the last that started"; "the table of the results", table-driven over every word above, and one unknown word; "who is trusted, by association and by application"; "solved and hidden comments are left out"; "the first comment of a conversation and the answers"; "an address of another host is left out".
`tests/unit/plugins/git/pull-request-follow.test.ts` (new; `installFakeGh`, real git with a bare repository as the remote, `pushWrappedRunner` of the support): "asks by number, with host and repository, and never by the folder"; "joins the pages of the checks"; "each problem has its code and no text of the program"; "the log is the last 20 lines, asked once for each job"; "a job that is not a number is never asked"; "sends the head and says that it pushed"; "the same head pushes nothing"; "commits of somebody else give behind, and the site keeps them"; "a merged one gives ended"; "brings a branch by a fast-forward"; "only ahead changes nothing in a copy with commits or changes of its own"; "brings the base with a merge commit"; "a conflict leaves the folder as it was, and with leaveConflict the marks stay"; "the base of a fork with no remote gives no-remote and fetches nothing"; "closes a folder whose commits were sent, after one squashed merge and the branch deleted"; "a file not committed still holds the folder".
`tests/unit/plugins/git/pull-request.test.ts` and `tests/integration/server/git-pull-request.test.ts` pass unchanged.

## Checks

```bash
npm --prefix plugins/git run build && npm run build
npx vitest run tests/unit/plugins/git tests/integration/plugins/git tests/integration/server/git-pull-request.test.ts   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/git-plugin-structure.test.ts tests/unit/structure/plugin-structure.test.ts   # all pass
grep -rnE -e '--force' -e '"rebase"' -e 'pr merge' plugins/git/src/backend/services/GitTaskDeliveryService.ts plugins/git/src/backend/services/GitPullRequestService.ts plugins/git/src/backend/pull-request-state.ts   # prints nothing
```

## Documentation in the same change

`plugins/git/README.md` and `AGENTS.md` (what the delivery reads and sends); `src/backend/core/AGENTS.md` (`task/`, `delivery.ts`); door 2 to `STATE.md`; `PARITY.md`.

## Refused

- A second runner of `gh` or of git, a library for the site, a token in the code.
- A route or a screen: slice 4.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A connection or an event stream of your own, or a page that asks the server on a timer.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Code that may be taken

The behaviour comes from a repository of the owner. When the message that sends you gives a code map, its section A1 names the files and lines that may be copied and adapted, and the ones that may not. Without it, this page is enough: write it from here.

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
3. Write `workdocs/ai/reports/REPORT-pull-request-follow-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

In the report write also: "the query was proven with a false `gh` only".
