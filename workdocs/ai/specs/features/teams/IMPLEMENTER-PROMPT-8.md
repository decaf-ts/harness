# Implementer, slice 8: a folder for each code task, and the merge up the tree

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5B is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A code task works in its own copy of the repository. When it is approved the program merges it into the branch of the task above it; the main task goes to the base branch.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

0. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S8: read its "Rules for who copies" too.
1. `workdocs/ai/specs/features/teams/plan.md`: criteria 51 to 58, 131 to 134 and 190, doors 1 and 4. `src/backend/core/task/TaskFlowService.ts`.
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

/** What a branch changed, in numbers. `added` and `removed` are absent for a file that is not text. */
export interface TaskSummary { commits: number; files: { path: string; added?: number; removed?: number }[]; filesTruncated?: true }

export interface TaskDelivery {
  /** Whether the folder of a task is still there and is a worktree of the repository. */
  present(worktree: TaskWorktree): Promise<boolean>;
  /** Commit the branch of the task is at. */
  head(worktree: TaskWorktree): Promise<string>;
  /** Commits and files between `since` and the branch of the task, at most 100 files. */
  summary(worktree: TaskWorktree, since: string): Promise<TaskSummary>;
  /** Whether a folder of its own can be made for this workspace, and its present branch. */
  available(workspaceId: string): Promise<{ ok: boolean; branch?: string }>;
  /** Makes, or finds again, the folder of a task. `from` is a branch; absent is the one checked out. */
  open(request: { taskId: string; workspaceId: string; from?: string }): Promise<TaskWorktree>;
  /** The commit the branch of a task shares with its base now: what the task changed is what came after it. */
  start(worktree: TaskWorktree): Promise<string>;
  /** Commits everything left in the folder of a task. `movedFrom`: the work was on this branch and was brought to the one of the task. `problem`: nothing was committed, for the reason given. */
  commitAll(worktree: TaskWorktree, message: string): Promise<{ committed: boolean; movedFrom?: string; problem?: string }>;
  /** What the content of a folder is now, as one id; changes nothing in it. */
  snapshot(path: string): Promise<string>;
  /** What changed in the folder since an id of `snapshot` or a commit. */
  changes(path: string, since: string): Promise<TaskChange>;
  /** Merges a branch into the branch checked out at `path`, which must be `into`. */
  merge(request: { path: string; into: string; branch: string; message: string; leaveConflict?: true }): Promise<TaskMergeResult>;
  /** Removes the folder and the branch when nothing would be lost. */
  close(worktree: TaskWorktree, workspaceId: string): Promise<{ removed: boolean; warning?: string }>;
}
```
`TaskFlowService.useDelivery(delivery: TaskDelivery): () => void`: one at a time, the last one wins, the disposer puts back `undefined`.

## Part 2: the git plugin gives it

**`plugins/git/src/backend/services/GitTaskDeliveryService.ts`** (new), `@service("harness-git-task-delivery")`, implements that shape (declare the interface again as a local type in `plugins/git/src/shared/contracts.ts`: a plugin does not import the core). It uses the runner the way `GitBranchService` does, and its own argv functions in `git-parsers.ts`. `open`, `commitAll`, `merge` and `close` run one at a time for each repository (a `Map` of promises by its common git folder): two subtasks that start together both ask for the folder of the main task, and the second must find the first one.

The tools of a conversation write in `.harness/sessions/<id>` of its folder. Those files are never the work: before `open` and `snapshot`, add the line `/.harness/sessions/` to the file `git rev-parse --git-path info/exclude` of the repository when it is not there. Without it they would be committed, and `close` would always find something to lose.

- **`open`**: `GitBranchService.addWorktree(workspaceId, "task-" + taskId.slice(0, 8), from)`. When the answer is `worktree-already-exists`, look for the `WorkspaceRecord` whose `taskId` is the **whole** id of this task: found, and its path is in the list of worktrees → that is the folder of a task that is tried again, use it. Not found, or it is of another task → never open nor change that folder: call `addWorktree` again with `"task-" + taskId` (the whole id); when this one exists too and no record names this task, the same with `-2`, `-3`, up to `-9` at its end, and then throw. For a new folder, `WorkspaceRegistry.create({ path, title: <title of the folder>, taskId })`. `base` = `from`, or the branch checked out. `baseCommit` = `git rev-parse HEAD` of the new folder. A task that has its `worktree` stored, with the folder in the list of worktrees, does not call `open` again.
- **`start`**: `git merge-base <base> HEAD` in the folder.
- **`present`**: the folder exists and its path is in `git worktree list --porcelain -z`. **`head`**: `git rev-parse <branch>`. **`summary`**: from the map (`branchChanges`), with `--numstat -z --no-renames <since>..<branch>` and `git rev-list --count <since>..<branch>`; the first 100 files by path, `filesTruncated: true` with more.
- **Files that git ignores and the work needs**: after a new folder is made, `open` reads `.worktreeinclude` at the root of the repository, when it is a real file of up to 64 KiB. The files are the ones that both commands answer, run at the root: `git ls-files --others --ignored --exclude-from=.worktreeinclude -z` and `git ls-files --others --ignored --exclude-standard -z`. Each one is copied to the same relative path, making its folders, when: it is a regular file and no part of its path is a link, in the origin and in the destination; its path does not leave the folder; it is not there yet; it has up to 10 MiB; it is among the first 500. What is passed over is one `log.warn` with the count, and never a name or a content. A failure of this step does not stop `open`.
- **`commitAll`**, in this order:
  1. **The folder is on another branch or on a commit with no branch** (`git symbolic-ref --quiet --short HEAD`): when `git merge-base --is-ancestor <worktree.branch> HEAD` says yes, commit there what is left (steps 2 and 3), note the commit, `git switch <worktree.branch>`, `git merge --ff-only <that commit>`; answer `movedFrom` with the name of that branch, or its commit. The other branch stays. When it says no → `problem: "The work is on the branch <x>, which does not come after <y>, the branch of this task. Go to <y>, bring your commits to it, and report again."`.
  2. With a merge open (`MERGE_HEAD`), a file of `git diff --name-only --diff-filter=U -z` that still has a line that begins with `<<<<<<< ` or `>>>>>>> ` → `problem: "Conflict marks are left in: <files>."`: `git add` would take them as solved.
  3. Else `git add -A`, then `git commit -F -` with the message; nothing to commit is `committed: false` with no problem. Hooks of the repository run as in the commit of the plugin (`commitArgv`).
  4. **Work left behind**: nothing was committed, and `worktree.branch` is at `worktree.baseCommit` or at a commit that `worktree.base` has. Read the reflog of the folder (`git reflog show --format=%H HEAD`, at most 200): for the newest commit there that neither `worktree.branch` nor `worktree.base` has, `git for-each-ref --contains <commit> --format=%(refname:short) refs/heads`. A branch that has it and comes after `worktree.branch` → `git merge --ff-only <branch>` and `movedFrom`. A branch that does not come after it → the `problem` of step 1. No branch has it → `problem: "Your commit <8 characters> is in no branch. Bring it to <y>, the branch of this task, and report again."`.
- **`snapshot`**: with `GIT_INDEX_FILE` set, for these three commands only (`options.env` of the runner), to a new file in a folder made by `mkdtemp` in the temporary folder: `git read-tree HEAD`, `git add -A`, `git write-tree`. Answers the tree id. The index of the person is never touched. Remove the temporary folder.
- **`changes`**: `snapshot(path)`, then, with `maxOutputBytes` of the runner at 64 KiB and 1 byte for the patch, `git diff --no-color --no-ext-diff --find-renames <since> <tree>` and the same with `--stat` and `--name-only -z`. `bytes` is the length of the patch; when it passes 64 KiB the runner cuts it: `patch` is empty and `bytes` is 65,537. Nothing larger is ever held in memory.
- **`merge`**: in this order: the branch checked out is `into`, else `wrong-branch`; no operation in progress (`operationInProgress`, `plugins/git/src/backend/workspace-gate.ts`, line 564), else `busy`; changes of the person: `git status --porcelain -z --untracked-files=all`: a staged change, or a path that the merge would touch (`git diff --name-only -z HEAD...<branch>`; a folder and a file inside it also meet), → `dirty` with those paths. Then `git merge --no-ff --no-edit -m <message> -- <branch>`. Files in conflict (`git diff --name-only --diff-filter=U -z`) → `git merge --abort` and `conflict`. Any other failure → abort when `MERGE_HEAD` exists, and throw. With `leaveConflict` a conflict is answered in the same way, but the files stay with their marks and nothing is aborted.
- **`close`**: `removeWorktree(workspaceId, path, { deleteBranch: true })` with no accepted losses; refused → `{ removed: false, warning: <its message> }`; removed → `WorkspaceRegistry.delete(<its workspace>)`.

Register it in `bundle.ts`: `ctx.effect(Service.get<any>("harness-task-flow").useDelivery(<the service>))`, guarded by `try`: without the flow the plugin works as today.

## Part 3: folders of tasks are not workspaces of the person

`WorkspaceRecord` gains `@prop() taskId?: string;`; `WorkspaceCreateRequest` and `WorkspaceView` gain `taskId?`. `create` stores it. `list()` leaves out the records with `taskId`, and `create` never makes one of them the active workspace. `get`, `requireRoot` and `resolveByPath` still find it. The simplest way holds for all readers: the id of such a record never enters `snapshot.workspaceIds` (`WorkspaceRegistry.ts`: `create`, line 366), so the list, the order, the default and the baseline do not see it. `create` and `delete` publish nothing for such a record (`publish`), or an open page would show it. `updateRecord` (line 1640) makes a new record field by field: carry `taskId` there, or the first conversation of the task takes it away. `delete` (459) removes the row also when the id is not in that list.
A conversation whose workspace was deleted: read `ToolRegistry.sessionWorkspaceRoot` and `CliConversations.workspace`: they throw. So the folder of a task closes only when the task ended, and a conversation of a finished task is only read.

## Part 4: the flow uses it

In `TaskFlowService`, `start`, for a task of kind `code`. A task **has a folder of its own** when `worktree.workspaceId` is not its own `workspaceId`; a `worktree` with the folder of the workspace is not one.
0. The task has a folder of its own stored and there is no delivery now (the git plugin was turned off) → it never runs in the folder of the person: `blocked`, `waiting: { on: "folder", who: "person", why: "Git is off, and this task has a folder of its own" }`.
1. `delivery.available(workspaceId)` (`ok` is false also with no commit yet, or with no branch checked out); not available, no delivery, or `task.worktrees ?? settings().worktrees` is `false` → the folder of the workspace, **one code task at a time** for each workspace: when another code task of the same workspace has a holder and works there, `settle` to `waiting: { on: "folder", who: <that task>, why: "<title> is using the folder" }`, with no holder and the status it had, and `next()` tries again when that one ends. The test and the `claim` are one step in a queue by workspace, or two tasks that start together both find it free. **The folder of the workspace is taken by whoever is about to run in it**, by `start`, by `tell` or by a wake: the same test, in the same queue by workspace. A `tell` or a wake that finds it taken delivers nothing: the row or the notice stays, `waiting: { on: "folder", who: <that task>, why }`, and the end of that task delivers it. `next()` also starts a task whose `waiting.on` is `folder` and whose `waiting.who` is a task, of any requester or of none, when that task ends; it can still move by itself (slice 5W, the wake). Before the agent starts keep `baseCommit: await delivery.snapshot(root)` when there is a delivery, in `worktree: { path: root, branch, base: branch, baseCommit, workspaceId }`.
2. Else the folder of its own: for a subtask, first make sure that the task above has its folder (the same function, going up). `TaskService.plan` turns a task above of kind `work` that receives a `code` subtask into `code`, up to the main one, so there is always one. When the agent of the task above worked before it divided, `commitAll` in its folder comes first, or the subtask would not have that work; then `open({ taskId, workspaceId: <the workspace of the main task>, from: <branch of the task above> })`; for a main task, `from` absent. Store `worktree` and `branch`.
3. The run starts with `workspaceId: worktree.workspaceId`. The keys of the providers may belong to the workspace of the person, and `AgenticRunService.start` (line 606) takes the scope from the same field: `AgenticRunRequest` gains `scopeWorkspaceId?: string`, the workspace of the task, used for `credentialScope` in its place. The event `agentic/run-start` keeps the scope, and `continueRun` reads it from there.
A task of kind `work` or `consult` skips all of it.

`promptOf` for a code task adds, literal: `You work in the folder of this conversation, which is already on the branch <branch> of this task. Stay on it: do not create, change or name a branch. Do not commit: the program commits what you leave there.`. For a task that runs in the folder of the workspace, the first sentence ends at "conversation" and the rest stays. `{baseBranch}` of the instructions (slice 5) is `worktree.base`.
**Before each start and each `continueRun`** of a task that has a folder of its own, `delivery.present(worktree)`: `false` → `settle` to `blocked`, `holder: null`, `waiting: { on: "folder", who: "person", why: "The folder of this task is gone: <path>" }`, and nothing runs. `retry` of a task in this state clears `worktree`, `branch`, `runId` and `sessionId`, removes the record of the old folder (`WorkspaceRegistry.delete`), and starts it as new: another folder, from the branch of the task above, in another conversation. The thread stays, and `promptOf` adds the last `report` with `What was done before, in a folder that is gone:` and its last 20,000 characters. `retry` also writes a `warning` row, "The work done before is on the branch <old branch>.": its commits are there.

`finished` (slice 5W), first step, for a code task with its own folder: `commitAll(worktree, title)`; a `problem` → `failed(task, problem)`; a `movedFrom` → a `warning` row, `The work was on the branch <x> and was brought to <y>.`. Then `baseCommit = await delivery.start(worktree)`, stored in `worktree`, since a base brought into the folder is not the work of this task; then `changes(path, baseCommit)`; keep in the thread a row `merge` with `facts: { files, bytes }` and the list of files as the text. A code task in the folder of the workspace, with a delivery, commits nothing and only does `changes(path, baseCommit)` and the row. Then the rest of `finished`, as slice 5W left it.

`approve` (`approveNow`), for a code task with its own folder. When the agent of the task above is at work in the folder that receives the merge, the merge waits: `waiting: { on: "folder", who: <the task above>, why: "<title> is using the folder" }`, still `in_review`, and the end of that run does the approval again. Else `commitAll` of the folder of the task above, when it is one of a task, and `merge({ path: <folder of the task above, or root of the workspace>, into: worktree.base, branch: worktree.branch, message: "Merge task: <title>" })`:
- **before** `merge` is called, the summary of the task is stored (below); it is made and stored again when the merge is tried again;
- `ok` → `finished.commit`, row `merge` with the commit, `close` (refused → a `warning` row; the task ends all the same), `transition` to `done`, `next()`, wake;
- `conflict` of a **subtask** → `tell` with: `The branch <into> was brought into your folder and has conflicts in: <files>. Solve the marks keeping both intentions, run what proves it, and report again. Do not commit.`. Before telling it, the program brings `into` there, since the isolation may keep the agent from committing: `merge({ path: worktree.path, into: worktree.branch, branch: into, leaveConflict: true })`. When this one brings `into` with no conflict, the merge up is tried again, once. `commitAll` at the end of the run makes the merge commit;
- `conflict` of a **main task** → `tell` with `The merge into <into> has conflicts in: <files>. Bring <into> into the work and solve them keeping both intentions.`: the lead adds a subtask for it. The folder of the main task is never left with a merge open, or the merges of the subtasks would find it `busy`. The program keeps `facts: { bringIn: <into> }` in the `merge` row of the main task; the first code subtask created after it takes it: when its folder opens, `into` is merged there with `leaveConflict: true`;
- `dirty`, `wrong-branch` or `busy` → the task stays `in_review`, `waiting: { on: "person", who: "person", why: <text below with the files> }`; the answer of the route is `409` with the same text.
A main task whose subtasks changed nothing has no folder: `approve` only finishes it.

**The summary of a finished task** (door 1). `Task` gains `@prop() finished?: TaskFinished;`, in `TaskSettlePatch` (`null` clears) and in the view of one task (`GET /tasks/:id`), not in the ones of the board, which has only `hasSummary: true`:
```ts
export interface TaskFinished {
  at: number;
  /** Branch that received it, and the commit the count starts from. */
  into: string; base: string;
  commit?: string; commits: number;
  files: { path: string; added?: number; removed?: number }[]; filesTruncated?: true;
  checks: { name: string; result: string }[];
  rounds: number;
  verdict?: { by: string; text: string };
  report?: string;
}
```
The private `summarize(task)` makes it: `delivery.summary(worktree, baseCommit)`; `checks` and `verdict` from the last rows `check` of each name and the last row `verdict` with `approve` (slices 9 and 10 write those rows; until then the first is empty and the second absent); `report`, the text of the last row `report`, its last 20,000 characters; `verdict.text`, its last 4,000. It is stored by a `settle` before the merge, because after it the branch has nothing apart from its base, and `close` may take it away. A failure to make it is a `warning` row, "The summary of what changed was not made: <reason>", and the merge goes on. A `conflict`, `dirty`, `wrong-branch` or `busy` clears it. A task with no folder of its own has it from the `changes` of its row `merge`, with `commits: 0`. A task of kind `work` has none.
`cancel`: `close` the folder; with something to lose it stays, and a `warning` row says where.

Texts of the program are in English, as the errors of the server: "Your copy of the project is on the branch <a>, and the task goes to <b>. Change to it and approve again."; "You have changes in files that this task also changed: <files>. Commit or put them away, and approve again."; "A git operation is open in <folder>. Finish it and approve again.". For a subtask, "Your copy of the project" is "The folder of the task above", with its path.

## Decisions already taken

- The folder is where the setting of the git plugin says (`worktreesPath`); no new setting.
- The branch is `wt/task-<8 characters>`, by the rule the plugin already has.
- No push in any case.
- `writeScopes` are only told to the agent; nothing enforces them.
- The work an agent did on a branch of its own is brought to the one of the task, and is no failure.
- The files copied by `.worktreeinclude` are ignored by git: no commit has them, and they hold no folder back (`close` counts them as nothing to lose).

## Tests first

`tests/integration/plugins/git/task-delivery.test.ts` (new; real git in a temporary repository; copy `tests/unit/plugins/git/git-support.ts`, which prepares the repository and the runner): "opens a folder from a branch, and finds it again"; "a task whose id begins like another one gets a folder of its own, and the first folder is not touched"; "a snapshot has new files, leaves the index of the person as it was, and ignores what git ignores"; "the change of a folder with nothing new is empty"; "merges with a merge commit"; "a conflict leaves both sides as they were and names the files"; "with leaveConflict the marks stay and the next commit ends the merge"; "refuses over changes of the person in the same files, and passes over others"; "refuses when the checkout is on another branch"; "closes, and keeps a folder with something to lose"; "conflict marks left in a file are not committed"; "the files of the conversation are in no commit and do not hold the folder"; "two opens of one task at once give one folder"; "the change of a task leaves out the base brought into it"; "work committed on another branch reaches the branch of the task" (four cases: made and left checked out; made and left behind; a commit with no branch, checked out; a branch that does not come after it, refused with both names); "copies the ignored files the repository names, and no other" (an ignored one named; a tracked one, a link, a folder that is a link, `../x`, one of 11 MiB); "the summary counts commits and lines, and cuts at 100 files"; "a patch of 2 MiB is never held whole" (the runner receives the limit).
`tests/integration/core/task/task-delivery-flow.test.ts` (fake delivery): "a subtask starts from the branch of the task above, whose folder is made first"; "merges into the task above, and only the main one into the base"; "a conflict goes back to the agent"; "a conflict of the main task becomes a subtask that receives the base branch, and the folder of the main task has no merge open"; "dirty keeps the task in review and says why"; "without folders, code tasks run one at a time"; "a wake and a finding wait for the folder that another task uses"; "a task that is not code never asks for a folder"; "with no git it runs in the folder of the workspace"; "with git turned off, a task with its own folder waits for the person"; "a card of a person that waited for the folder starts when it is free"; "a merge waits for the agent of the task above"; "a run in the folder of a task keeps the scope of the workspace of the person, also when it goes on"; "what changed is stored before the merge" (the fake `merge` reads the stored row; then with a `summary` that throws, and with a conflict); "a folder that is gone is said, and tried again in another"; "work brought from another branch leaves a line in the thread".
`tests/unit/core/workspace` (add to the file of the registry): "the folder of a task is in no list and is found by its id", also after a conversation was attached to it and the registry was read again, with nothing published.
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

`plugins/git/README.md` and `AGENTS.md` (the delivery of tasks); `src/backend/core/AGENTS.md` (`task/`, `workspace/`); root `AGENTS.md`, the entry of `git/`; door 4, and the new field of door 1, to `STATE.md`; `workdocs/5-HowToUse.md`, two lines about `.worktreeinclude`; `PARITY.md`.

## Refused

- A second way to make a worktree: `GitBranchService.addWorktree` makes them.
- Merging in a folder of the person that is on another branch, or changing his branch for him.
- `git stash`, a rebase, a squash, a push. Removing a branch that an agent made.
- Making the summary after the merge, or from the branch when the card is opened.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S8), or a block it marks as of a third party. Behaviour worth knowing: a merge that another change of the person stops says the files; a conflict is aborted before anything else.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-8.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
