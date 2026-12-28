# Implementer, slice 8: a folder for each code task, and the merge up the tree

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A code task works in its own copy of the repository. When it is approved the program merges it into the branch of the task above it; the main task goes to the base branch.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 51 to 58, door 4. `src/backend/core/task/TaskFlowService.ts`.
2. `plugins/git/src/backend/services/GitBranchService.ts`: `addWorktree` (408), `removeWorktree` (548), `requireTarget` (193). `git-runner.ts` (`run`, its `read` and `env`), `git-parsers.ts` (the style of the `...Argv` functions), `workspace-gate.ts` (`resolveTarget`), `bundle.ts`.
3. `src/backend/core/workspace/WorkspaceRegistry.ts`: `create` (310), `list` (381), `delete` (459), `requireRoot` (1396); `models.ts`, class `WorkspaceRecord`.
4. `tests/integration/server/git-server-support.ts`: how a test makes a repository.

## Part 1: the seam (door 4), in the core

**`src/backend/core/task/delivery.ts`** (new). The core never names git.

```ts
export interface TaskChange { patch: string; stat: string; files: string[]; empty: boolean; bytes: number }
export type TaskMergeResult =
  | { ok: true; commit: string }
  | { ok: false; reason: "conflict" | "dirty" | "wrong-branch" | "busy"; files: string[]; detail: string };

export interface TaskDelivery {
  /** Whether a folder of its own can be made for this workspace, and its present branch. */
  available(workspaceId: string): Promise<{ ok: boolean; branch?: string }>;
  /** Makes, or finds again, the folder of a task. `from` is a branch; absent is the one checked out. */
  open(request: { taskId: string; workspaceId: string; from?: string }): Promise<TaskWorktree>;
  /** Commits everything left in the folder. `false` when there was nothing. */
  commitAll(path: string, message: string): Promise<boolean>;
  /** What the content of a folder is now, as one id; changes nothing in it. */
  snapshot(path: string): Promise<string>;
  /** What changed in the folder since an id of `snapshot` or a commit. */
  changes(path: string, since: string): Promise<TaskChange>;
  /** Merges a branch into the branch checked out at `path`, which must be `into`. */
  merge(request: { path: string; into: string; branch: string; message: string }): Promise<TaskMergeResult>;
  /** Removes the folder and the branch when nothing would be lost. */
  close(worktree: TaskWorktree, workspaceId: string): Promise<{ removed: boolean; warning?: string }>;
}
```
`TaskFlowService.useDelivery(delivery: TaskDelivery): () => void`: one at a time, the last one wins, the disposer puts back `undefined`.

## Part 2: the git plugin gives it

**`plugins/git/src/backend/services/GitTaskDeliveryService.ts`** (new), `@service("harness-git-task-delivery")`, implements that shape (declare the interface again as a local type in `plugins/git/src/shared/contracts.ts`: a plugin does not import the core). It uses the runner the way `GitBranchService` does, and its own argv functions in `git-parsers.ts`.

- **`open`**: `GitBranchService.addWorktree(workspaceId, "task-" + taskId.slice(0, 8), from)`. When the answer is `worktree-already-exists`, look for the `WorkspaceRecord` whose `taskId` is the **whole** id of this task: found, and its path is in the list of worktrees → that is the folder of a task that is tried again, use it. Not found, or it is of another task → never open nor change that folder: call `addWorktree` again with `"task-" + taskId` (the whole id); when this one exists too and no record names this task, throw. For a new folder, `WorkspaceRegistry.create({ path, title: <title of the folder>, taskId })`. `base` = `from`, or the branch checked out. `baseCommit` = `git rev-parse HEAD` of the new folder.
- **`commitAll`**: `git add -A`, then `git commit -F -` with the message; "nothing to commit" is `false`. Hooks of the repository run as in the commit of the plugin (`commitArgv`).
- **`snapshot`**: with `GIT_INDEX_FILE` set, for these three commands only (`options.env` of the runner), to a new file in a folder made by `mkdtemp` in the temporary folder: `git read-tree HEAD`, `git add -A`, `git write-tree`. Answers the tree id. The index of the person is never touched. Remove the temporary folder.
- **`changes`**: `snapshot(path)`, then `git diff --no-color --no-ext-diff --find-renames <since> <tree>` and the same with `--stat` and `--name-only -z`. `bytes` is the length of the patch; when it passes 64 KiB, `patch` is empty.
- **`merge`**: one at a time for each repository (a `Map` of promises). In this order: the branch checked out is `into`, else `wrong-branch`; no operation in progress (`operationInProgress`, `plugins/git/src/backend/workspace-gate.ts`, line 564), else `busy`; changes of the person: `git status --porcelain -z --untracked-files=all`: a staged change, or a path that the merge would touch (`git diff --name-only -z HEAD...<branch>`; a folder and a file inside it also meet), → `dirty` with those paths. Then `git merge --no-ff --no-edit -m <message> -- <branch>`. Files in conflict (`git diff --name-only --diff-filter=U -z`) → `git merge --abort` and `conflict`. Any other failure → abort when `MERGE_HEAD` exists, and throw.
- **`close`**: `removeWorktree(workspaceId, path, { deleteBranch: true })` with no accepted losses; refused → `{ removed: false, warning: <its message> }`; removed → `WorkspaceRegistry.delete(<its workspace>)`.

Register it in `bundle.ts`: `ctx.effect(Service.get<any>("harness-task-flow").useDelivery(<the service>))`, guarded by `try`: without the flow the plugin works as today.

## Part 3: folders of tasks are not workspaces of the person

`WorkspaceRecord` gains `@prop() taskId?: string;`; `WorkspaceCreateRequest` and `WorkspaceView` gain `taskId?`. `create` stores it. `list()` leaves out the records with `taskId`, and `create` never makes one of them the active workspace. `get`, `requireRoot` and `resolveByPath` still find it. The simplest way holds for all readers: the id of such a record never enters `snapshot.workspaceIds` (`WorkspaceRegistry.ts`: `create`, line 366), so the list, the order, the default and the baseline do not see it. `delete` (459) removes the row also when the id is not in that list.
A conversation whose workspace was deleted: read `ToolRegistry.sessionWorkspaceRoot` and `CliConversations.workspace`: they throw. So the folder of a task closes only when the task ended, and a conversation of a finished task is only read.

## Part 4: the flow uses it

In `TaskFlowService`, `start`, for a task of kind `code`:
1. `delivery.available(workspaceId)`; not available, no delivery, or `worktrees` of the task is `false` → the folder of the workspace, **one code task at a time** for each workspace: when another code task of the same workspace runs there, `settle` to `waiting: { on: "folder", who: <that task>, why: "<title> is using the folder" }`, status `todo`, and `next()` tries again when that one ends. Before the agent starts keep `baseCommit: await delivery.snapshot(root)` when there is a delivery, in `worktree: { path: root, branch, base: branch, baseCommit, workspaceId }`.
2. Else the folder of its own: for a subtask, first make sure that the task above has its folder (the same function, going up), then `open({ taskId, workspaceId: <the workspace of the main task>, from: <branch of the task above> })`; for a main task, `from` absent. Store `worktree` and `branch`.
3. The run starts with `workspaceId: worktree.workspaceId`.
A task of kind `work` or `consult` skips all of it.

`promptOf` for a code task adds: `You work in the folder of this conversation. Do not commit: the program commits what you leave there.`

`ended` with `done`, for a code task with its own folder: `commitAll(path, title)`, then `changes(path, baseCommit)`; keep in the thread a row `merge` with `facts: { files, bytes }` and the list of files as the text.

`approve`, for a code task with its own folder: `merge({ path: <folder of the task above, or root of the workspace>, into: worktree.base, branch: worktree.branch, message: "Merge task: <title>" })`:
- `ok` → row `merge` with the commit, `close`, `transition` to `done`, `next()`, wake;
- `conflict` of a **subtask** → `tell` with: `The branch <into> was brought into your folder and has conflicts in: <files>. Solve the marks keeping both intentions, run what proves it, and report again. Do not commit.`. Before telling it, the program brings `into` there, since the isolation may keep the agent from committing: `merge({ path: worktree.path, into: worktree.branch, branch: into, leaveConflict: true })`. Add `leaveConflict?: true` to the request of `merge`: it leaves the files with their marks and does not abort; `commitAll` at the end of the run makes the merge commit;
- `conflict` of a **main task** → `tell` with `The merge into <into> has conflicts in: <files>. Bring <into> into the work and solve them keeping both intentions.`: the lead adds a subtask for it. The folder of the main task is never left with a merge open, or the merges of the subtasks would find it `busy`. The program keeps `facts: { bringIn: <into> }` in the `merge` row of the main task; the first code subtask created after it takes it: when its folder opens, `into` is merged there with `leaveConflict: true`;
- `dirty` or `wrong-branch` → the task stays `in_review`, `waiting: { on: "person", who: "person", why: <text below with the files> }`; the answer of the route is `409` with the same text.
A main task whose subtasks changed nothing has no folder: `approve` only finishes it.
`cancel`: `close` the folder; with something to lose it stays, and a `warning` row says where.

Texts of the program are in English, as the errors of the server: "Your copy of the project is on the branch <a>, and the task goes to <b>. Change to it and approve again."; "You have changes in files that this task also changed: <files>. Commit or put them away, and approve again."

## Decisions already taken

- The folder is where the setting of the git plugin says (`worktreesPath`); no new setting.
- The branch is `wt/task-<8 characters>`, by the rule the plugin already has.
- No push in any case.
- `writeScopes` are only told to the agent; nothing enforces them.

## Tests first

`tests/integration/plugins/git/task-delivery.test.ts` (new; real git in a temporary repository; copy `tests/unit/plugins/git/git-support.ts`, which prepares the repository and the runner): "opens a folder from a branch, and finds it again"; "a task whose id begins like another one gets a folder of its own, and the first folder is not touched"; "a snapshot has new files, leaves the index of the person as it was, and ignores what git ignores"; "the change of a folder with nothing new is empty"; "merges with a merge commit"; "a conflict leaves both sides as they were and names the files"; "with leaveConflict the marks stay and the next commit ends the merge"; "refuses over changes of the person in the same files, and passes over others"; "refuses when the checkout is on another branch"; "closes, and keeps a folder with something to lose".
`tests/integration/core/task/task-delivery-flow.test.ts` (fake delivery): "a subtask starts from the branch of the task above, whose folder is made first"; "merges into the task above, and only the main one into the base"; "a conflict goes back to the agent"; "a conflict of the main task becomes a subtask that receives the base branch, and the folder of the main task has no merge open"; "dirty keeps the task in review and says why"; "without folders, code tasks run one at a time"; "a task that is not code never asks for a folder"; "with no git it runs in the folder of the workspace".
`tests/unit/core/workspace` (add to the file of the registry): "the folder of a task is in no list and is found by its id".
`tests/integration/server/orchestration-worktrees.test.ts` (new; `bootGitServer`, mock model): "two subtasks that change two files reach the base branch after the person approves", with the real git plugin.

## Checks

```bash
npm --prefix plugins/git run build && npm run build
npx vitest run tests/integration/plugins/git tests/integration/core/task tests/unit/core/workspace tests/unit/plugins/git tests/integration/server/orchestration-worktrees.test.ts tests/integration/server/git-write.test.ts   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/git-plugin-structure.test.ts tests/unit/structure/plugin-structure.test.ts   # all pass
grep -rnE "harness-git|GitBranch|GitRunner" src/backend/core/task   # prints nothing: the core runs no git
grep -rnE "\"push\"|--force|reset" plugins/git/src/backend/services/GitTaskDeliveryService.ts   # prints nothing
```

## Documentation in the same change

`plugins/git/README.md` and `AGENTS.md` (the delivery of tasks); `src/backend/core/AGENTS.md` (`task/`, `workspace/`); root `AGENTS.md`, the entry of `git/`; door 4 to `STATE.md`; `PARITY.md`.

## Refused

- A second way to make a worktree: `GitBranchService.addWorktree` makes them.
- Merging in a folder of the person that is on another branch, or changing his branch for him.
- `git stash`, a rebase, a squash, a push.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. Behaviour worth knowing: a merge that another change of the person stops says the files; a conflict is aborted before anything else.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-8.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
