/**
 * @module harness-core/ui/api
 * @description Data contracts of the harness API and its board, task, project, workspace, workflow and agent views.
 * @summary Exposes the request/response shapes and view models consumed by the
 * harness-ui pages, the {@link HarnessUiApi} implementation and the test fake.
 * Task/board/project/workspace contracts come first; workflow and agent
 * profile contracts follow with their palette and validation metadata.
 */
import type {
  CostLine,
  CostProjection,
  ProjectApprovalMode,
  ProjectDefaults,
  ProjectDetail,
  ProjectHealth,
  ProjectHealthReason,
  ProjectLine,
  ProjectMoney,
  ProjectTaskNeed,
  ProjectTaskRow,
  ProjectsOverview,
  TaskActivity,
  TeamPhases,
} from "@decaf-ts/harness/shared";
import type { HarnessCostRow } from "./cost-types";

export type { CostLine, CostProjection, ProjectApprovalMode, ProjectDefaults };
export type {
  ProjectDetail,
  ProjectHealth,
  ProjectHealthReason,
  ProjectLine,
  ProjectMoney,
  ProjectTaskNeed,
  ProjectTaskRow,
  ProjectsOverview,
};

/**
 * @description Ordered list of every task status used by the harness board.
 * @summary The array order is also the board's default column order; the
 * derived {@link TaskStatus} union and the fake API share it.
 * @const TASK_STATUSES
 * @type {Array<string>}
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const TASK_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'done', 'blocked', 'cancelled'] as const;

/**
 * @description Union of the task statuses in {@link TASK_STATUSES}.
 * @typedef {('backlog'|'todo'|'in_progress'|'in_review'|'done'|'blocked'|'cancelled')} TaskStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskStatus = (typeof TASK_STATUSES)[number];

/**
 * @description Ordered list of every task priority, from lowest to highest.
 * @summary Drives the priority selector options and the derived {@link TaskPriority} union.
 * @const TASK_PRIORITIES
 * @type {Array<string>}
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

/**
 * @description Union of the task priorities in {@link TASK_PRIORITIES}.
 * @typedef {('low'|'medium'|'high'|'critical')} TaskPriority
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/**
 * @description Where a task was created or imported from.
 * @summary `local` tasks are authored in the harness; `jira`, `github`,
 * `gitlab`, `linear` and `zendesk` tasks arrive through a board source provider.
 * @typedef {('local'|'jira'|'github'|'gitlab'|'linear'|'zendesk')} TaskSource
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskSource = 'local' | 'jira' | 'github' | 'gitlab' | 'linear' | 'zendesk';

/**
 * @description Kind of a relationship between two tasks in the dependency graph.
 * @summary `decomposes` links a parent to the subtasks it produced;
 * `depends` is a blocking dependency.
 * @typedef {('decomposes'|'depends')} TaskEdgeKind
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskEdgeKind = 'decomposes' | 'depends';

/**
 * @description Who may see a project.
 * @summary `private` restricts the project to its owner, `team` to workspace
 * members, and `public` to every harness user.
 * @typedef {('private'|'team'|'public')} ProjectVisibility
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type ProjectVisibility = 'private' | 'team' | 'public';

/**
 * @description What a task asks for. Absent on an older row reads `work`; `consult` is the call of an agent in an ordinary conversation, `talk` a request of one conversation to an agent, `list` a private task list of a conversation.
 * @typedef {('work'|'code'|'consult'|'talk'|'list')} TaskKind
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskKind = 'work' | 'code' | 'consult' | 'talk' | 'list';

/**
 * @description For whom, or for what, a task waits.
 * @interface TaskWaiting
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskWaiting {
  on: 'person' | 'agent' | 'reviewer' | 'task' | 'checks' | 'folder' | 'budget' | 'external' | 'paused';
  /** Agent profile id, task id, or `person`. */
  who?: string;
  why: string;
  /** Row of the thread that asks. */
  messageId?: string;
}

/**
 * @description Folder and branch of a task.
 * @interface TaskWorktree
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskWorktree {
  path: string;
  branch: string;
  /** Branch it goes back to. */
  base: string;
  /** Commit or tree it started from. */
  baseCommit: string;
  /** Registered workspace of the folder. */
  workspaceId: string;
}

/**
 * @description Kinds of rows kept in the thread of a task.
 * @typedef {('report'|'question'|'answer'|'message'|'verdict'|'check'|'merge'|'status'|'warning'|'note')} TaskMessageKind
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskMessageKind =
  | 'report'
  | 'question'
  | 'answer'
  | 'message'
  | 'verdict'
  | 'check'
  | 'merge'
  | 'status'
  | 'warning'
  | 'note';

/**
 * @description Question asked in the thread of a task.
 * @interface TaskQuestion
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskQuestion {
  /** `person`, or the id of an agent profile. */
  to: string;
  options: { label: string; consequence?: string; estimate?: string }[];
  recommendation?: string;
  /** Epoch ms when the recommendation is taken; absent waits for ever. */
  followAt?: number;
  /** What was answered; absent while it waits. */
  answer?: string;
  answeredBy?: string;
}

/**
 * @description One row of the thread of a task.
 * @interface TaskMessageView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskMessageView {
  id: string;
  taskId: string;
  kind: TaskMessageKind;
  /** `person`, `program`, or the id of an agent profile. */
  author: string;
  text: string;
  question?: TaskQuestion;
  /** Facts of a check, a merge or a verdict. */
  facts?: Record<string, string | number | boolean | string[]>;
  createdAt: number;
}

/**
 * @description One page of the thread of a task
 * @summary The newest rows, oldest first, and whether older rows exist before them.
 * @interface TaskThreadPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskThreadPage {
  rows: TaskMessageView[];
  more: boolean;
}

/**
 * @description One check result in the evidence of a task
 * @interface TaskEvidenceCheck
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskEvidenceCheck {
  name: string;
  result: string;
  seconds: number;
  /** Last lines of a failed check. */
  tail?: string;
  /** Kept run the result belongs to, when the thread names one. */
  run?: string;
}

/**
 * @description One verdict of the reviewer in the evidence of a task
 * @interface TaskEvidenceVerdict
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskEvidenceVerdict {
  id: string;
  author: string;
  verdict: string;
  round: number;
  text: string;
  sessionId?: string;
  createdAt: number;
}

/**
 * @description What a finished task changed, stored before its merge or deliver
 * @interface TaskFinished
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskFinished {
  at: number;
  into: string;
  base: string;
  commit?: string;
  commits: number;
  files: { path: string; added?: number; removed?: number }[];
  filesTruncated?: true;
  checks: { name: string; result: string }[];
  rounds: number;
  verdict?: { by: string; text: string };
  report?: string;
}

/**
 * @description What a card shows as evidence: checks, verdicts, the change and the summary
 * @interface TaskEvidence
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskEvidence {
  checks: TaskEvidenceCheck[];
  verdicts: TaskEvidenceVerdict[];
  change?: { stat?: string; files: string[]; patch?: string };
  finished?: TaskFinished;
}

/**
 * @description Where the checks that run come from
 * @typedef {('file'|'stored'|'none')} ChecksSource
 * @category Harness UI
 */
export type ChecksSource = 'file' | 'stored' | 'none';

/**
 * @description One command that proves the work of a task.
 * @interface WorkspaceCheck
 * @category Harness UI
 */
export interface WorkspaceCheck {
  name: string;
  run: string;
  minutes: number;
}

/**
 * @description How one run of a check ended
 * @summary `running` from its start until the command ends; then `pass` for
 * exit code 0, `fail` for another code or a command that could not start,
 * `timeout` when it passed its minutes and `stopped` when the signal stopped it.
 * @typedef {('running'|'pass'|'fail'|'timeout'|'stopped')} CheckRunResult
 * @category Harness UI
 */
export type CheckRunResult = 'running' | 'pass' | 'fail' | 'timeout' | 'stopped';

/**
 * @description One kept run of a check, without its log
 * @interface CheckRunView
 * @category Harness UI
 */
export interface CheckRunView {
  id: string;
  workspaceId: string;
  place: 'workspace' | 'task';
  taskId?: string;
  name: string;
  command: string;
  result: CheckRunResult;
  startedAt: number;
  seconds?: number;
  cut?: boolean;
}

/**
 * @description What runs in the folder of a workspace, and the checks file state
 * @summary `checks` is the list of the approved file when `.harness/checks.json`
 * rules (empty while it waits for approval or is wrong), the stored row when
 * the file is absent, else none. `updatedAt` is the time of the stored row
 * that answers (`ownerWorkspaceId`, the workspace itself or the main copy of
 * the repository). `running` is present while a person runs the checks here.
 * @interface ChecksView
 * @category Harness UI
 */
export interface ChecksView {
  workspaceId: string;
  /** Workspace whose stored row answers: this one, or the main copy of the repository. */
  ownerWorkspaceId?: string;
  source: ChecksSource;
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
  /** Time of the stored row that answers, when there is one. */
  updatedAt?: number;
  /** The person's run that is active, when one is. */
  running?: { names: string[]; current: string };
  /** The file exists and was not approved, or changed since. */
  file?: {
    hash: string;
    approved: boolean;
    error?: string;
    setup?: string;
    checks: WorkspaceCheck[];
  };
}

/**
 * @description Body of the save of the stored checks of a workspace
 * @summary `updatedAt` is the stored row the list was read at: when it is not
 * the one stored, the server refuses with `409`.
 * @interface WorkspaceChecksSaveRequest
 * @category Harness UI
 */
export interface WorkspaceChecksSaveRequest {
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
  updatedAt?: number;
}

/**
 * @description The checks a folder suggests from its own files
 * @interface ChecksSuggestion
 * @category Harness UI
 */
export interface ChecksSuggestion {
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
}

/**
 * @description One page of the runs of a workspace, newest first, without the log
 * @interface CheckRunsPage
 * @category Harness UI
 */
export interface CheckRunsPage {
  rows: CheckRunView[];
  total: number;
}

/**
 * @description What one run printed, as it was kept
 * @interface CheckRunLog
 * @category Harness UI
 */
export interface CheckRunLog {
  log: string;
  cut: boolean;
}

/**
 * @description Names of the checks that will run after a run order
 * @interface ChecksRunAnswer
 * @category Harness UI
 */
export interface ChecksRunAnswer {
  names: string[];
}

/**
 * @description How many checks an order stopped
 * @interface ChecksStopAnswer
 * @category Harness UI
 */
export interface ChecksStopAnswer {
  stopped: number;
}

/**
 * @description The pull request that delivers a task
 * @summary Its host, `owner/name` repository, number and address.
 * @interface TaskPullRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskPullRequest {
  host: string;
  repository: string;
  number: number;
  url: string;
}

/**
 * @description What a card shows of the pull request of its task
 * @summary The state of the last reading, a summary of its checks, whether
 * it conflicts with its base and the decision of its review.
 * @interface TaskPullRequestBrief
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskPullRequestBrief {
  state?: 'open' | 'merged' | 'closed';
  checks: 'pass' | 'fail' | 'pending' | 'none';
  conflict: boolean;
  decision?: 'approved' | 'changes';
}

/**
 * @description Why the state of a pull request could not be read
 * @typedef {('no-program'|'signed-out'|'unreachable'|'not-found')} PullRequestProblem
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type PullRequestProblem = 'no-program' | 'signed-out' | 'unreachable' | 'not-found';

/**
 * @description The pull request of a task in the drawer: its last reading and what it keeps
 * @summary `failed` lists the failed checks with their address; `readAt` and
 * `problem` come from the last reading; `unsent` lists the 20 newest rows kept
 * for the person, oldest of them first, and `unsentTotal` how many there are.
 * @interface TaskPullRequestView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskPullRequestView extends TaskPullRequest, TaskPullRequestBrief {
  failed: { name: string; conclusion: string; url?: string }[];
  readAt?: number;
  problem?: PullRequestProblem | 'git-off';
  /** Kept for the person: the 20 newest, the oldest of them first, and how many there are. */
  unsentTotal: number;
  unsent: { id: string; from?: string; text: string; url?: string }[];
}

/**
 * @description A task as rendered by the board, backlog and detail views.
 * @summary Combines the editable fields with the sync metadata of its
 * {@link TaskSource} and the audit timestamps.
 * @interface TaskView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskView {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  /** Board column the task was placed in, when one was chosen; absent reads the column of its status. */
  columnId?: string;
  /** Labels of the card; `[]` when the card has none. */
  labels?: string[];
  /** When the card entered `in_progress`, while it is there. */
  startedAt?: number;
  /** Whole time the task worked, from its starts until it left `in_progress`. */
  workedMs?: number;
  /** Checks and reviews of the task, written when it settles. */
  standing?: {
    checks?: { passed: number; total: number };
    reviews?: { approved: number; changes: number };
  };
  /** Comments of the ticket of the task, when the server read a count. */
  comments?: number;
  /** What the graph of costs says is left to spend on the card; only a card that waits, with an agent and no cost of its own. */
  costEstimate?: { amount: number; currency: string };
  /** When the card was put away from the board; absent while on the board. */
  archivedAt?: number;
  /** Subtasks of the card counted by the server, done of total; absent when it has none. */
  subtasks?: { done: number; total: number };
  priority: TaskPriority;
  projectId?: string;
  /** Workspace the task belongs to, inside its project. */
  workspaceId?: string;
  parentId?: string;
  assignee?: string;
  /** Needs of the task that are not done. */
  openNeeds?: number;
  /** Agent profile the task is routed to, when assigned to an agent. */
  agentProfileId?: string;
  /** Workflow the task is routed to, when assigned to a workflow. */
  workflowId?: string;
  /** Workflow, run and block that made the card, when a workflow did. */
  madeBy?: { workflowId: string; runId: string; blockId: string };
  /** Conversation linked to the task, when routed to chat. */
  sessionId?: string;
  /** Run id started by the last agent/workflow route, when known. */
  runId?: string;
  source: TaskSource;
  externalId?: string;
  externalUrl?: string;
  branch?: string;
  order: number;
  createdAt: number;
  updatedAt: number;
  /** What the task asks for. */
  kind?: TaskKind;
  /** Increases by one on every change of the task. */
  revision?: number;
  /** Criteria the task is done by. */
  acceptance?: string[];
  writeScopes?: string[];
  waiting?: TaskWaiting;
  holder?: string;
  requesterSessionId?: string;
  teamId?: string;
  notice?: 'due' | 'sent';
  worktrees?: boolean;
  /** What happens to its folder and branch after the merge; absent reads the main task or the setting. */
  afterMerge?: 'remove' | 'keep-branch' | 'keep';
  /** What was kept of its folder and branch after the merge. */
  folderKept?: 'folder' | 'branch';
  worktree?: TaskWorktree;
  /** Pull request that delivers the task, kept after it opens. */
  pullRequest?: TaskPullRequest;
  /** What a card shows of that pull request now, from the last reading in memory (not stored). */
  pullRequestNow?: TaskPullRequestBrief;
  attempts?: number;
  rounds?: number;
  budgetUsd?: number;
  budgetTokens?: number;
  /** Estimate of the agent, in minutes, as it gave it. */
  estimateMinutes?: number;
  /** True while a tool approval of the conversation of the task waits for a person. */
  approvalWaiting?: boolean;
  /** Who stopped the agent last, while nothing started it again. */
  stoppedBy?: 'person' | 'agent';
  /** How many messages wait for the agent of a task with `stoppedBy: "person"`. */
  held?: number;
  /** When the run, review or lead turn of the task last moved, in memory (not stored). */
  lastActivityAt?: number;
  /** Reserve provider and model the turn of the task is on now, in memory (not stored). */
  reserve?: { provider: string; model: string };
  /** What the task shows now: it works, a tool of it runs, or it is silent (not stored). */
  activity?: TaskActivity;
  /** Last note of the agent of the task and its time (not stored). */
  note?: { text: string; at: number };
  /** Time of the last note, the same as `note.at` (not stored). */
  noteAt?: number;
  /** Provider and model that really ran the last request of the task (not stored). */
  model?: { provider: string; model: string };
  /** The model of the agent of the task, only when it differs from `model` (not stored). */
  agentModel?: { provider: string; model: string };
  /** What a finished task changed, stored before its merge or deliver (one task view only). */
  finished?: TaskFinished;
  /** Whether the task has a stored `finished` summary (board rows carry only this). */
  hasSummary?: boolean;
}

/**
 * @description Request body for creating a task.
 * @summary Only `title` is required; every other field falls back to the
 * server defaults (status `backlog`, priority `medium`, source `local`).
 * @interface CreateTaskRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateTaskRequest {
  title: string;
  description?: string;
  projectId?: string;
  /** Workspace the task belongs to, inside its project. */
  workspaceId?: string;
  parentId?: string;
  priority?: TaskPriority;
  assignee?: string;
  /** Agent profile the task is routed to, when chosen at creation. */
  agentProfileId?: string;
  status?: TaskStatus;
  source?: TaskSource;
  externalId?: string;
  externalUrl?: string;
  branch?: string;
  /** What the task asks for; absent reads `work`. */
  kind?: TaskKind;
  /** Criteria the task is done by. */
  acceptance?: string[];
  /** Paths the task may write, when narrowed. */
  writeScopes?: string[];
  /** Labels of the card, trimmed and each once. */
  labels?: string[];
  budgetUsd?: number;
  budgetTokens?: number;
}

/**
 * @description Request body for patching a task; every field is optional.
 * @summary Absent fields keep their current value; identity, ordering and
 * source fields are not patchable.
 * @interface UpdateTaskRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateTaskRequest {
  title?: string;
  description?: string;
  priority?: TaskPriority;
  assignee?: string;
  status?: TaskStatus;
  branch?: string;
  /** Criteria the task is done by. */
  acceptance?: string[];
  /** Limit in USD; `null` clears it. */
  budgetUsd?: number | null;
  /** Limit in input plus output tokens; `null` clears it. */
  budgetTokens?: number | null;
  /** What happens to the folder and the branch after the merge; `null` clears it. */
  afterMerge?: 'remove' | 'keep-branch' | 'keep' | null;
  /** Revision the caller changed from; a different present one is refused with 409. */
  expectedRevision?: number;
}

/**
 * @description One subtask proposed by a decompose request.
 * @summary Carries the suggested title plus optional priority and assignee;
 * the created tasks link back to the parent with a `decomposes` edge.
 * @interface DecomposeItem
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface DecomposeItem {
  title: string;
  description?: string;
  priority?: TaskPriority;
  assignee?: string;
}

/**
 * @description Request body for decomposing one task into subtasks.
 * @summary The `items` are created as children of the target task in order.
 * @interface DecomposeRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface DecomposeRequest {
  items: DecomposeItem[];
}

/**
 * @description One node of the task dependency graph.
 * @summary A slim {@link TaskView} projection with the fields the graph
 * renderer and cycle detector need.
 * @interface TaskGraphNode
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskGraphNode {
  id: string;
  title: string;
  status: TaskStatus;
  parentId?: string;
  priority?: TaskPriority;
  assignee?: string;
  /** Agent profile that runs the task, when it has one. */
  agentProfileId?: string;
  /** Conversation that runs the task, when it has one. */
  sessionId?: string;
  /** What the task waits for, when it waits. */
  waiting?: TaskWaiting;
  /** Cost of the calls of the task itself; absent when it made none. */
  cost?: CostLine;
  /** Cost of the calls of the task and of every task below it; absent when there are none. */
  treeCost?: CostLine;
  /** True when the task is `todo`, has an agent, no holder and no open need. */
  ready?: boolean;
  /** Titles of the needs that are not `done`, read over every task. */
  openNeeds?: string[];
  /** Estimate of the agent, in minutes, as it gave it. */
  estimate?: number;
  /** About what the branch of this node costs in the end. */
  projection?: CostProjection;
  /** True when the node may be moved under another task. */
  movable?: boolean;
  /** Revision of the task, for a move. */
  revision?: number;
}

/**
 * @description One directed edge of the task dependency graph.
 * @summary Connects two graph nodes with a {@link TaskEdgeKind} relation.
 * @interface TaskGraphEdge
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: TaskEdgeKind;
}

/**
 * @description The whole task dependency graph for one project.
 * @summary `order` lists the node ids in a stable topological order when the
 * graph is acyclic (see {@link CycleReport}). `critical` is the longest chain
 * of needs among the tasks that did not end, in work order.
 * @interface TaskGraphView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskGraphView {
  nodes: TaskGraphNode[];
  edges: TaskGraphEdge[];
  order: string[];
  /** The longest chain of needs among the tasks that did not end, in work order. */
  critical?: string[];
  /** The sum of the projections of the nodes with no parent. */
  projection?: CostProjection;
}

/**
 * @description One task of a plan proposed again by the lead or by the person
 * @interface PlanTask
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface PlanTask {
  /** Task it speaks of. Absent: the present one with the same title, else a new one. */
  id?: string;
  title: string;
  /** Id of an agent profile. */
  agentProfileId?: string;
  description?: string;
  acceptance?: string[];
  kind?: 'code' | 'work';
  writes?: string[];
  priority?: TaskPriority;
  estimateMinutes?: number;
  /** Titles of other tasks of the list, or of a task that is kept. */
  needs?: string[];
}

/**
 * @description What changing a plan of subtasks would do
 * @interface PlanDiff
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface PlanDiff {
  add: PlanTask[];
  /** Only the fields that differ. */
  change: {
    id: string;
    title: string;
    before: Partial<PlanTask>;
    after: Partial<PlanTask>;
  }[];
  cancel: { id: string; title: string }[];
  /** Ids that stay as they are. */
  keep: string[];
  token: string;
}

/**
 * @description Result of the dependency-graph cycle check.
 * @summary When `hasCycle` is true, `cycle` lists the node ids forming one
 * detected cycle, in walk order.
 * @interface CycleReport
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CycleReport {
  hasCycle: boolean;
  cycle: string[];
}

/** Where a board task is routed. */
export type TaskRouteTarget = 'agent' | 'workflow' | 'chat';

/**
 * @description Request to route a task to an agent, workflow, or chat.
 * @summary `target` selects the payload fields that apply. `force` starts a
 * fresh run when the task is already routed to the same target; the default is
 * idempotent and returns the existing link.
 * @interface RouteTaskRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface RouteTaskRequest {
  target: TaskRouteTarget;
  agentProfileId?: string;
  workflowId?: string;
  prompt?: string;
  input?: string;
  variables?: Record<string, unknown>;
  provider?: string;
  model?: string;
  title?: string;
  force?: boolean;
  wait?: boolean;
}

/**
 * @description Current route of a task as returned by `GET /tasks/:id/route`.
 * @interface TaskRouteCurrentView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskRouteCurrentView {
  task: TaskView;
  target: TaskRouteTarget | null;
  runStatus?: string;
}

/**
 * @description Result of routing a task.
 * @summary Carries the persisted link plus the started run or created session.
 * `status` is `linked` when an existing route was reused.
 * @interface TaskRouteView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface TaskRouteView {
  taskId: string;
  target: TaskRouteTarget;
  status: 'routed' | 'linked';
  agentProfileId?: string;
  workflowId?: string;
  runId?: string;
  sessionId?: string;
  runStatus?: string;
  route: TaskView;
}

/**
 * @description Plugin-contributed slash command descriptor.
 * @summary Returned by `GET /commands`. Metadata is joined from the live
 * contribution catalogue, so a disabled plugin's command is absent.
 * @interface CommandDescriptor
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CommandDescriptor {
  id: string;
  pluginId?: string;
  label: string;
  title: string;
  description?: string;
  category?: string;
  icon?: string;
  shortcut?: string;
  handler?: string;
  enabled: boolean;
  available: boolean;
}

/**
 * @description Request to dispatch a plugin slash command.
 * @interface CommandDispatchRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CommandDispatchRequest {
  sessionId?: string;
  taskId?: string;
  args?: string;
  timeoutMs?: number;
}

/**
 * @description Successful plugin command dispatch result.
 * @summary `result` is the handler's redacted return value.
 * @interface CommandDispatchResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CommandDispatchResult {
  commandId: string;
  pluginId?: string;
  result: unknown;
  durationMs: number;
  sessionId?: string;
}

/**
 * @description One column of the harness board.
 * @summary Groups the tasks currently in its {@link TaskStatus} band under a
 * display title. `status` is the one status the column holds, `origin` says
 * who owns it (a base column, a plugin column or one of a person) and `total`
 * counts every card of the column, which may exceed the cards drawn.
 * @interface BoardColumnView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumnView {
  id: string;
  title: string;
  /** The one status the column holds. */
  status: TaskStatus;
  /** Statuses grouped by the column; kept for the boards that read it. */
  statuses: TaskStatus[];
  /** Who owns the column: the base, a plugin, or a person. */
  origin: 'core' | 'plugin' | 'person';
  /** Number of cards of the column, including the ones not drawn. */
  total: number;
  tasks: TaskView[];
  /** Revision of the scope row the column was read with; `0` when the scope has no row. */
  revision?: number;
}

/**
 * @description One column of a board as the columns route answers it, hidden ones too.
 * @summary Holds one status, carries the id of its scope row and whether it is forced visible because no other column holds its status.
 * @interface BoardColumn
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumn {
  /** Base column: the status id; plugin column: `<pluginId>:<id>`; person column: `own:<uuid>`. */
  id: string;
  title: string;
  /** The one status the column holds. */
  status: TaskStatus;
  order: number;
  /** Who owns the column: the base, a plugin, or a person. */
  origin: 'core' | 'plugin' | 'person';
  /** Source whose cards enter the column by themselves. */
  sourceId?: string;
  /** Plugin that contributed the column. */
  pluginId?: string;
  /** Project the column belongs to; absent means all projects. */
  projectId?: string;
  hidden?: boolean;
  /** Revision of the scope row; `0` when the scope has no row. */
  revision?: number;
  /** True when no other column holds its status and this base one answers visible. */
  forced?: boolean;
}

/**
 * @description Answer of the columns route of a scope.
 * @interface BoardColumnList
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumnList {
  columns: BoardColumn[];
}

/**
 * @description Request that creates a column of a person.
 * @interface CreateBoardColumnRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateBoardColumnRequest {
  projectId?: string;
  title: string;
  status: TaskStatus;
  source?: string;
}

/**
 * @description Request that changes a column of a scope.
 * @summary The status is never changed here; `source: null` takes the source away and `expectedRevision` refuses a stale write with `409`.
 * @interface ChangeBoardColumnRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ChangeBoardColumnRequest {
  projectId?: string;
  title?: string;
  hidden?: boolean;
  source?: string | null;
  expectedRevision?: number;
}

/**
 * @description Request that stores the order of the visible columns of a scope.
 * @interface OrderBoardColumnsRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrderBoardColumnsRequest {
  projectId?: string;
  ids: string[];
}

/**
 * @description Outcome of removing or resetting a column in a scope.
 * @summary `reset` is true when a base or plugin column was given back as it was instead of a person column being deleted.
 * @interface BoardColumnRemoval
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumnRemoval {
  id: string;
  reset: boolean;
}

/**
 * @description An external source a board can pull tasks from.
 * @summary `provider` names the connector implementation and `pluginId` the
 * plugin that registered it.
 * @interface BoardSourceDescriptor
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardSourceDescriptor {
  id: string;
  title: string;
  provider: string;
  pluginId?: string;
}

/**
 * @description What a card does when the ticket of a source changes status.
 * @typedef {("none"|"run"|"stop"|"archive")} BoardSourceStatusAction
 * @category Harness UI
 */
export type BoardSourceStatusAction = "none" | "run" | "stop" | "archive";

/**
 * @description One mapped status of a source.
 * @interface BoardSourceStatusMapRow
 * @category Harness UI
 */
export interface BoardSourceStatusMapRow {
  /** Name of the status in the source. */
  from: string;
  /** Column of the board it maps to. */
  columnId: string;
  /** What the server does when the status changes to this one. */
  action: BoardSourceStatusAction;
}

/**
 * @description Paths of the ticket fields a source reads.
 * @interface BoardSourceFieldMap
 * @category Harness UI
 */
export interface BoardSourceFieldMap {
  title?: string;
  description?: string;
  priority?: string;
  labels?: string;
  sprint?: string;
}

/**
 * @description Mapping of a board column back to a status of the ticket.
 * @interface BoardSourceStatusBack
 * @category Harness UI
 */
export interface BoardSourceStatusBack {
  /** Column of the board. */
  columnId: string;
  /** Status written to the ticket. */
  to: string;
}

/**
 * @description Settings of one board source, held in its integration binding.
 * @interface BoardSourceConfig
 * @category Harness UI
 */
export interface BoardSourceConfig {
  /** Base address of the Jira site, of a GitHub or GitLab server of your own, or of the Zendesk site. */
  baseUrl?: string;
  /** Account of the Jira site or e-mail of the Zendesk account. */
  username?: string;
  /** Project keys read by the source. */
  projectKeys?: string[];
  /** Explicit JQL query. */
  jql?: string;
  /** Repository owner. */
  owner?: string;
  /** Repository name. */
  repo?: string;
  /** Project path of the GitLab source (`group/sub/name`). */
  projectPath?: string;
  /** Labels an issue must carry; at most 10. Default `[]`. */
  labels?: string[];
  /** The person said the server is inside their own network. Default false. */
  network: boolean;
  /** Team keys read by the Linear source (1 to 20 keys). */
  teamKeys?: string[];
  /** Words of the Zendesk search; empty is every ticket. */
  query?: string;
  /** Issue states read; defaults to `"all"`. */
  state?: "open" | "all";
  /** 0 reads only by hand; else 1 to 1440. */
  everyMinutes: number;
  /** Default "pull". "push" reads nothing. */
  direction: "pull" | "both" | "push";
  /** Default true. */
  createTasks: boolean;
  /** At most 40 rows, `from` once. */
  statusMap: BoardSourceStatusMapRow[];
  /** Names of the fields of the ticket. */
  fieldMap: BoardSourceFieldMap;
  writeStatus: boolean;
  statusBack: BoardSourceStatusBack[];
  writeEvidence: boolean;
  /** Whether the result comment carries the change and the last lines of the checks; only read with `writeEvidence`. */
  writeChange: boolean;
}

/**
 * @description One source with its binding, as the settings routes answer it.
 * @summary Never carries the key: `keySaved` says whether the vault holds one.
 * @interface BoardSourceSettingsView
 * @category Harness UI
 */
export interface BoardSourceSettingsView {
  sourceId: string;
  title: string;
  /** Group of the list of integrations the source is shown under. */
  group: "tickets" | "code" | "other";
  /** Package of the plugin of the source, so the page can turn it on. */
  plugin?: string;
  /** The plugin of the source is on. */
  on: boolean;
  binding?: {
    id: string;
    projectId?: string;
    enabled: boolean;
    config: BoardSourceConfig;
    keySaved: boolean;
  };
  last?: { at: number; ok: boolean; why?: string };
  /** Names of the statuses seen in the tickets of this source. */
  statuses: string[];
}

/**
 * @description Input of one source settings save.
 * @interface BoardSourceSaveRequest
 * @category Harness UI
 */
export interface BoardSourceSaveRequest {
  projectId?: string;
  enabled: boolean;
  config: BoardSourceConfig;
  key?: string;
}

/**
 * @description Answer of the connection test of one source.
 * @interface BoardSourceTestResult
 * @category Harness UI
 */
export interface BoardSourceTestResult {
  ok: boolean;
  why?: string;
}

/**
 * @description One row of the log of a source.
 * @interface BoardSourceLogRow
 * @category Harness UI
 */
export interface BoardSourceLogRow {
  id: string;
  sourceId: string;
  bindingId?: string;
  direction: "pull" | "push";
  outcome: "created" | "updated" | "skipped" | "failed" | "pending" | "written";
  externalId?: string;
  taskId?: string;
  text: string;
  createdAt: number;
}

/**
 * @description One page of the log of a source, newest first.
 * @interface BoardSourceLogPage
 * @category Harness UI
 */
export interface BoardSourceLogPage {
  rows: BoardSourceLogRow[];
  total: number;
}

/**
 * @description Addresses to bring as cards, and the scope they enter.
 * @interface BoardLinksRequest
 * @category Harness UI
 */
export interface BoardLinksRequest {
  links: string[];
  workspaceId?: string;
  projectId?: string;
}

/**
 * @description Cards brought by address and each address refused with its reason.
 * @interface BoardLinksResult
 * @category Harness UI
 */
export interface BoardLinksResult {
  imported: TaskView[];
  refused: { link: string; why: string }[];
}

/**
 * @description The full board state: columns plus their configured sources.
 * @summary Rendered as the kanban shell of the harness board page.
 * @interface BoardView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardView {
  columns: BoardColumnView[];
  sources: BoardSourceDescriptor[];
  /** Labels of the cards of the scope, before the filters, in alphabetical order, at most 100. */
  labels?: string[];
  /** Spend of today of the cards of the scope, one amount for each currency. */
  costToday?: BoardCostToday;
  /** Model that really runs in the lead conversation, only when the board reads one. */
  lead?: {
    model?: { provider: string; model: string };
    agentModel?: { provider: string; model: string };
  };
}

/**
 * @description Spend of today on the cards of one board scope, one amount for each currency.
 * @interface BoardCostToday
 * @category Harness UI
 */
export interface BoardCostToday {
  amounts: { amount: number; currency: string }[];
  priceKnown: boolean;
}

/**
 * @description Scope and filters of a board read.
 * @interface BoardQuery
 * @category Harness UI
 */
export interface BoardQuery {
  projectId?: string | null;
  workspaceId?: string | null;
  sessionId?: string | null;
  /** Agent profile id; `none` is the cards with no agent. */
  agentId?: string | null;
  source?: string | null;
  label?: string | null;
  /** Text in the title, the description or the external id. */
  text?: string | null;
  /** Ask the cards put away instead of the ones on the board. */
  archived?: boolean | null;
  /** Cards of each column drawn, 1 to 200, 50 when absent. */
  limit?: number | null;
}

/**
 * @description Scope, filters and page of the cards of one column.
 * @interface BoardColumnTasksQuery
 * @category Harness UI
 */
export interface BoardColumnTasksQuery extends BoardQuery {
  /** Page from 1; 1 when absent. */
  page?: number | null;
}

/**
 * @description One page of the cards of a column and the total before the cut.
 * @interface BoardColumnTasks
 * @category Harness UI
 */
export interface BoardColumnTasks {
  tasks: TaskView[];
  total: number;
}

/**
 * @description Request that puts finished cards away, or brings them back.
 * @interface BoardArchiveRequest
 * @category Harness UI
 */
export interface BoardArchiveRequest {
  archived: boolean;
  taskIds?: string[];
  columnId?: string;
  projectId?: string | null;
  workspaceId?: string | null;
  sessionId?: string | null;
}

/**
 * @description How many cards were put away or brought back.
 * @interface BoardArchiveResult
 * @category Harness UI
 */
export interface BoardArchiveResult {
  count: number;
}

/**
 * @description Outcome of pulling tasks from one board source.
 * @summary `imported` lists the accepted {@link TaskView} records and
 * `skipped` counts the ones the source returned but the board rejected
 * (duplicates, closed items).
 * @interface BoardIntakeResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardIntakeResult {
  sourceId: string;
  imported: TaskView[];
  skipped: number;
  /** Reason of each ticket left out, by its external id when it had one. */
  refused?: { externalId?: string; why: string }[];
}

/**
 * @description A project as rendered by the project pages.
 * @summary Combines the editable fields with visibility, the owning
 * workspace and the audit timestamps.
 * @interface ProjectView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ProjectView {
  id: string;
  name: string;
  key: string;
  description?: string;
  billingCode?: string;
  workspaceId?: string;
  /** Every folder of the project: the main one first, then the others, none twice. */
  workspaceIds: string[];
  defaultBranch?: string;
  /** Defaults of its new conversations: default model and approval mode. */
  defaults?: ProjectDefaults;
  visibility: ProjectVisibility;
  pinned?: boolean;
  pausedAt?: number;
  archivedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description The project the server suggests for a folder
 * @summary `reason` is `folder` when the folder is inside a folder of the project, or is that folder; `repository` when exactly one project has a folder whose `origin` remote shares host and owner with the folder's own;
 * `default` when no other project matches (the Default project, `id: "default"`); the route answers `null` only when Default is archived or its row is missing.
 * @interface ProjectSuggestion
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ProjectSuggestion {
  /** Id of the suggested project. */
  projectId: string;
  /** Why the project is suggested. */
  reason: 'folder' | 'repository' | 'default';
}

/**
 * @description Request body for creating a project.
 * @summary `name` and `key` are required; visibility defaults to the server
 * default when omitted.
 * @interface CreateProjectRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateProjectRequest {
  name: string;
  key: string;
  description?: string;
  billingCode?: string;
  workspaceId?: string;
  workspaceIds?: string[];
  defaultBranch?: string;
  visibility?: ProjectVisibility;
}

/**
 * @description Request body for patching a project; every field is optional.
 * @summary Absent fields keep their current value.
 * @interface UpdateProjectRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateProjectRequest {
  name?: string;
  key?: string;
  description?: string;
  billingCode?: string;
  workspaceId?: string;
  defaultBranch?: string;
  /** Whole object or `null` to take the defaults out; never merged. */
  defaults?: ProjectDefaults | null;
  visibility?: ProjectVisibility;
  pinned?: boolean;
}

/**
 * @description One recorded change of a project or a budget
 * @summary `by` is `person` or `device:<label>`, `subject` is `project` or
 * `budget`, and `before`/`after` hold only the fields that changed.
 * @interface ChangeRecordView
 * @category Harness UI
 */
export interface ChangeRecordView {
  id: string;
  at: number;
  by: string;
  subject: string;
  subjectId: string;
  action: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

/**
 * @description Coarse display state of one workspace session.
 * @summary `running` and `waiting` are reported by the workspace activity
 * descriptors; `idle` is the fallback for a durable-but-not-running session.
 * @typedef {("running"|"waiting"|"idle")} WorkspaceSessionActivityState
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkspaceSessionActivityState = 'running' | 'waiting' | 'idle';

/**
 * @description One reason a session counts as active for archive admission.
 * @summary Mirrors the workspace controller `workspace/session-activity`
 * vocabulary: `kind` is a provider family (`turn`, `job`, `subagent`,
 * `schedule`, …) and `items` lists per-item identities when the family has
 * them.
 * @interface WorkspaceSessionActivity
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceSessionActivity {
  kind: string;
  items?: { id: string; label?: string }[];
}

/**
 * @description One active session of a workspace, as reported by the B9
 * workspace descriptor.
 * @summary Every field beyond `sessionId` is optional so the page can fall
 * back to the durable `SessionSummary` projection when the descriptor is not
 * available (no ghost content).
 * @interface WorkspaceActiveSessionView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceActiveSessionView {
  sessionId: string;
  title?: string;
  state?: WorkspaceSessionActivityState | string;
  /** Whether a turn or provider activity currently runs. */
  running?: boolean;
  /** Whether the session waits for the person (pending question or approval). */
  waiting?: boolean;
  /** Number of pending human-input requests behind `waiting`. */
  waitingCount?: number;
  agent?: string;
  model?: string;
  updatedAt?: string | number;
  activity?: WorkspaceSessionActivity[];
}

/**
 * @description Bounded workspace header-indexing progress and limits.
 * @summary `indexConcurrency` is the maximum number of session cwd resolutions
 * in flight and `indexLimit` is the maximum number of indexed sessions; the
 * counts let the page render `indexed / indexLimit` plus in-flight work.
 * @interface WorkspaceIndexStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceIndexStatus {
  indexConcurrency: number;
  indexLimit: number;
  indexed: number;
  pending: number;
  inFlight?: number;
  complete?: boolean;
}

/**
 * @description Optional workspace activity descriptor.
 * @summary Additive descriptors the workspace controller may return for a
 * workspace page. When `activeSessions` is present it is authoritative; when
 * it is absent the page derives active rows from the durable session list.
 * `archivedSessionIds` seeds the archive follow-up state and `index` drives the
 * bounded-index tag. The whole object is optional, so a controller that does
 * not expose it renders no activity surface at all.
 * @interface WorkspaceActivityView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceActivityView {
  /** Order of the reading of `activeSessions`; a `session-live` notice with a higher one is newer. */
  rev?: number;
  activeSessions?: WorkspaceActiveSessionView[];
  archivedSessionIds?: string[];
  index?: WorkspaceIndexStatus;
}

/**
 * @description A workspace session the harness UI can browse files in.
 * @summary `path` is the workspace root on disk and `sessionIds` the live
 * agent sessions attached to it.
 * @interface WorkspaceView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceView {
  workspaceId: string;
  path: string;
  title: string;
  sessionIds: string[];
  createdAt: string;
  updatedAt: string;
  /** Additive B9 activity descriptor; absent when the controller omits it. */
  activity?: WorkspaceActivityView;
}

/**
 * @description Result of archiving or unarchiving a workspace session.
 * @interface WorkspaceArchiveValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceArchiveValue {
  archivedSessionIds: string[];
}

/**
 * @description Snapshot the workspace follow stream seeds and the list loads (`GET /workspaces/baseline`)
 * @summary The registered workspaces with their activity, the workspace order, and the registry
 * marks of sessions: archived, pinned and unread.
 * @interface WorkspaceBaselineView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceBaselineView {
  items: WorkspaceView[];
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  unreadSessionIds: string[];
  activeWorkspaceId?: string;
}

/**
 * @description Result of pinning or unpinning a session in the workspace registry
 * @interface WorkspacePinValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspacePinValue {
  pinnedSessionIds: string[];
}

/**
 * @description Result of marking a session as unread or as read
 * @interface WorkspaceUnreadValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceUnreadValue {
  unreadSessionIds: string[];
}

/**
 * @description Result of renaming a session (`PATCH /sessions/:id`)
 * @interface SessionRenameValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionRenameValue {
  sessionId: string;
  /** The title as the server kept it, cleaned and cut at 120 bytes. */
  title: string;
}

/**
 * @description Result of forking a session (`POST /sessions/:id/fork`)
 * @interface SessionForkValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionForkValue {
  sessionId: string;
  sourceSessionId: string;
  boundarySeq: number;
}

/**
 * @description Result of deleting a conversation for good (`DELETE /sessions/:id`)
 * @interface SessionDeleteValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionDeleteValue {
  sessionId: string;
  /** The requested conversation and every delegated conversation removed with it. */
  removed: string[];
}

/**
 * @description Kind of one entry in a workspace directory listing.
 * @summary `other` covers sockets, devices and anything the workspace
 * service cannot classify.
 * @typedef {('file'|'directory'|'symlink'|'other')} WorkspaceFileEntryType
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkspaceFileEntryType = 'file' | 'directory' | 'symlink' | 'other';

/**
 * @description One entry of a workspace directory listing.
 * @summary `path` is workspace-relative so clients can request it directly.
 * @interface WorkspaceDirectoryEntry
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceDirectoryEntry {
  name: string;
  path: string;
  type: WorkspaceFileEntryType;
}

/**
 * @description Result of listing one workspace directory.
 * @summary Entries are one level deep; `truncated` reports that the listing
 * was cut before covering the whole directory.
 * @interface WorkspaceDirectoryResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceDirectoryResult {
  path: string;
  depth: number;
  entries: WorkspaceDirectoryEntry[];
  truncated: boolean;
}

/**
 * @description A window of text read from one workspace file.
 * @summary Reads are bounded by `offset`/`limit`; `eof`, `totalLines` and
 * `totalBytes` let clients render scrollbars without reading the whole file.
 * @interface WorkspaceFileText
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceFileText {
  path: string;
  offset: number;
  limit: number;
  lines: number;
  text: string;
  eof: boolean;
  truncated: boolean;
  totalLines: number;
  totalBytes: number;
}

/**
 * @description Request body for registering a workspace on a real folder
 * (`POST /workspaces`).
 * @summary `path` is the folder on disk; an optional `title` overrides the
 * display name derived from the folder basename. An optional `projectId` adds
 * the folder to that project, and `null` says no project was chosen; omitted,
 * the server applies its suggestion rule to a newly created workspace.
 * @interface CreateWorkspaceRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateWorkspaceRequest {
  /** Folder path on disk that the workspace will point at. */
  path: string;
  /** Optional display title; omitted to derive one from the folder name. */
  title?: string;
  /** Project to add the folder to; `null` for no project; omitted lets the server suggest one. */
  projectId?: string | null;
}

/**
 * @description Result of registering a workspace (`POST /workspaces`).
 * @summary `created` distinguishes a newly registered workspace from an
 * existing workspace returned for the same path; `workspace` is the persisted
 * workspace view.
 * @interface WorkspaceCreateValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceCreateValue {
  /** Persisted workspace descriptor. */
  workspace: WorkspaceView;
  /** `true` when this request created the workspace row. */
  created: boolean;
}

/**
 * @description One entry listed by the server-side folder picker.
 * @summary `type` distinguishes navigable directories, files, and other
 * entries so the client can filter to directories.
 * @interface WorkspacePickerEntry
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspacePickerEntry {
  /** Entry basename within the listed directory. */
  name: string;
  /** Filesystem entry kind. */
  type: 'file' | 'directory' | 'other';
  /** Present and `true` when the directory holds a `.git` entry. */
  git?: boolean;
}

/**
 * @description Page of directory entries returned by the workspace folder
 * picker (`GET /workspaces/picker/list`).
 * @summary `path` is the absolute directory listed, `entries` its immediate
 * children, and `truncated` reports that the listing hit the server cap.
 * @interface WorkspacePickerListing
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspacePickerListing {
  /** Absolute path of the listed directory. */
  path: string;
  /** Immediate child entries of `path`. */
  entries: WorkspacePickerEntry[];
  /** `true` when the listing was capped and more entries exist. */
  truncated: boolean;
  /** Canonical home directory of the server, when it reports one. */
  home?: string;
}

/**
 * @description Metadata for one workspace path (`GET /workspaces/:id/files/meta`).
 * @summary `size` is bytes and `mtimeMs` is epoch milliseconds; `type` uses
 * the same classification as workspace directory entries.
 * @interface WorkspaceFileMeta
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceFileMeta {
  /** Workspace-relative path that was inspected. */
  path: string;
  /** Filesystem entry kind of the path. */
  type: WorkspaceFileEntryType;
  /** Size in bytes. */
  size: number;
  /** Last modification time in epoch milliseconds. */
  mtimeMs: number;
}

/**
 * @description Scope level a credential or integration binding lives at.
 * @summary Resolution walks from the most specific level to the least
 * specific: a project binding beats the assigned workspace, which beats the
 * organization binding.
 * @typedef {("organization"|"project"|"workspace")} BindingScopeType
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BindingScopeType = 'organization' | 'project' | 'workspace';

/**
 * @description Selector that scopes a binding query.
 * @summary A missing field is not an error: the backend walks whatever levels
 * it can derive from the supplied ids.
 * @interface BindingScopeSelector
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BindingScopeSelector {
  organizationId?: string;
  projectId?: string;
  workspaceId?: string;
}

/**
 * @description Plain projection of a credential binding.
 * @summary `secretRef` is a reference token, never the resolved secret value.
 * @interface CredentialBindingView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CredentialBindingView {
  id: string;
  scopeType: BindingScopeType;
  scopeId: string;
  organizationId: string;
  key: string;
  secretRef: string;
  provider?: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Request to create a credential binding at a scope.
 * @interface CreateCredentialBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateCredentialBindingRequest {
  key: string;
  secretRef: string;
  provider?: string;
  description?: string;
  organizationId?: string;
}

/**
 * @description Mutable credential binding fields.
 * @interface UpdateCredentialBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateCredentialBindingRequest {
  key?: string;
  secretRef?: string;
  provider?: string;
  description?: string;
}

/**
 * @description Plain projection of an integration binding.
 * @summary Provider metadata and non-secret configuration only; the referenced
 * credential is exposed separately.
 * @interface IntegrationBindingView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface IntegrationBindingView {
  id: string;
  scopeType: BindingScopeType;
  scopeId: string;
  organizationId: string;
  provider: string;
  config: Record<string, unknown>;
  credentialBindingId?: string;
  description?: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Request to create an integration binding at a scope.
 * @interface CreateIntegrationBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateIntegrationBindingRequest {
  provider: string;
  config?: Record<string, unknown>;
  credentialBindingId?: string;
  description?: string;
  enabled?: boolean;
  organizationId?: string;
}

/**
 * @description Mutable integration binding fields.
 * @interface UpdateIntegrationBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateIntegrationBindingRequest {
  provider?: string;
  config?: Record<string, unknown>;
  credentialBindingId?: string;
  description?: string;
  enabled?: boolean;
}

/**
 * @description Result of resolving a credential through the scope hierarchy.
 * @interface EffectiveCredentialBinding
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface EffectiveCredentialBinding {
  binding: CredentialBindingView;
  effectiveScope: BindingScopeType;
  sourceId: string;
}

/**
 * @description Result of resolving an integration through the scope hierarchy.
 * @summary `credential` is binding metadata only; no secret value is included.
 * @interface EffectiveIntegrationBinding
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface EffectiveIntegrationBinding {
  binding: IntegrationBindingView;
  effectiveScope: BindingScopeType;
  sourceId: string;
  credential?: CredentialBindingView;
}

/**
 * @description Ordered list of every workflow block kind.
 * @summary Shared by the palette, validation, and the editor; the value is the `kind` discriminator on a workflow block.
 * @const BLOCK_KINDS
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const BLOCK_KINDS = [
  'trigger',
  'llm',
  'agent',
  'human',
  'command',
  'branch',
  'parallel',
  'merge',
  'notify',
] as const;

/**
 * @description Union of the block kinds in {@link BLOCK_KINDS}.
 * @typedef {('trigger'|'llm'|'agent'|'human'|'command'|'branch'|'parallel'|'merge'|'notify')} BlockKind
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BlockKind = (typeof BLOCK_KINDS)[number];

/**
 * @description How a block executes and is counted in the block mix.
 * @typedef {('deterministic'|'llm'|'control')} BlockClass
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BlockClass = 'deterministic' | 'llm' | 'control';

/**
 * @description Summary badge describing a document's dominant block mix.
 * @typedef {('deterministic'|'llm'|'mixed')} BlockMixBadge
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BlockMixBadge = 'deterministic' | 'llm' | 'mixed';

/**
 * @description How a workflow starts by itself
 * @summary The first block says it in `trigger`; absent reads as `manual`.
 * @typedef {object} WorkflowTrigger
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowTrigger =
  | { kind: 'manual' }
  | { kind: 'schedule'; timing: WorkflowScheduleTiming }
  | { kind: 'task'; event: 'created' | 'moved' | 'approved'; columnId?: string; source?: string; label?: string }
  | { kind: 'ticket'; source: string; event: 'new' | 'moved'; status?: string }
  | { kind: 'github'; event: string; action?: string; repository?: string; branch?: string };

/**
 * @description When a schedule trigger is due
 * @typedef {object} WorkflowScheduleTiming
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowScheduleTiming =
  | { kind: 'at'; at: number }
  | { kind: 'every'; everySeconds: number; startAt: number }
  | { kind: 'daily'; time: string; timeZone: string }
  | { kind: 'weekly'; time: string; timeZone: string; weekdays: number[] }
  | { kind: 'cron'; expression: string; timeZone: string };

/**
 * @description A single node in a workflow document.
 * @summary Fields are shared across kinds; only the subset relevant to `kind` is read.
 * @interface WorkflowBlock
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowBlock {
  id: string;
  kind: BlockKind;
  label?: string;
  prompt?: string;
  agentId?: string;
  provider?: string;
  model?: string;
  cheapModel?: string;
  fallbackModel?: string;
  response?: string;
  command?: string;
  condition?: string;
  message?: string;
  options?: string[];
  config?: Record<string, unknown>;
  position?: { x: number; y: number };
  /** How the workflow starts by itself; only on the trigger block; absent is `manual`. */
  trigger?: WorkflowTrigger;
}

/**
 * @description A directed connection between two blocks.
 * @summary `branch` labels the `true`/`false` output of a branch block, or `failed` the route of a failed `llm`, `agent` or `command` block.
 * @interface WorkflowEdge
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowEdge {
  id?: string;
  from: string;
  to: string;
  branch?: 'true' | 'false' | 'failed';
  label?: string;
}

/**
 * @description The persisted, versioned workflow definition.
 * @summary Holds the node/edge graph plus the optional entry block and default variables.
 * @interface WorkflowDocument
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowDocument {
  nodes: WorkflowBlock[];
  edges: WorkflowEdge[];
  entry?: string;
  variables?: Record<string, unknown>;
  capUsd?: number;
}

/**
 * @description Aggregate block composition of a workflow document.
 * @summary `deterministic`/`llm`/`control` are rolled-up totals; `counts` is the per-kind breakdown.
 * @interface BlockMix
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BlockMix {
  badge: BlockMixBadge;
  deterministic: number;
  llm: number;
  control: number;
  total: number;
  counts: Record<BlockKind, number>;
}

/**
 * @description A single structural problem found by validation.
 * @summary `code` is a stable machine key and `message` is human readable.
 * @interface WorkflowValidationIssue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowValidationIssue {
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

/**
 * @description Serialised workflow returned by the API.
 * @summary Includes the derived block mix/badge and validation result; `warnings`
 * are things worth a look that do not make the document invalid.
 * @interface WorkflowView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowView {
  id: string;
  name: string;
  description?: string;
  projectId?: string;
  revision: number;
  publishedRevision?: number;
  document: WorkflowDocument;
  mix: BlockMix;
  badge: BlockMixBadge;
  valid: boolean;
  issues: WorkflowValidationIssue[];
  warnings: WorkflowValidationIssue[];
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

/**
 * @description Serialised published workflow version.
 * @summary Immutable snapshot identified by `revision` and `contentHash`.
 * @interface WorkflowVersionView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowVersionView {
  id: string;
  workflowId: string;
  revision: number;
  contentHash: string;
  document: WorkflowDocument;
  mix: BlockMix;
  badge: BlockMixBadge;
  createdAt: number;
}

/**
 * @description Request body for creating a workflow.
 * @interface CreateWorkflowRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateWorkflowRequest {
  name: string;
  description?: string;
  /** Project the workflow belongs to; `null` stores none. */
  projectId?: string | null;
  document: WorkflowDocument;
}

/**
 * @description Request body for patching a workflow; every field is optional.
 * @interface UpdateWorkflowRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateWorkflowRequest {
  name?: string;
  description?: string;
  /** Project the workflow belongs to; `null` clears it. */
  projectId?: string | null;
  document?: WorkflowDocument;
}

/**
 * @description Lifecycle status of a workflow run.
 * @typedef {('pending'|'running'|'awaiting_human'|'paused'|'succeeded'|'failed'|'blocked'|'cancelled')} WorkflowRunStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowRunStatus =
  | 'pending'
  | 'running'
  | 'awaiting_human'
  | 'paused'
  | 'succeeded'
  | 'failed'
  | 'blocked'
  | 'cancelled';

/**
 * @description Cost and token totals accumulated by one block.
 * @summary `priceKnown` is `false` when the cost is an incomplete estimate.
 * @interface WorkflowBlockCost
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowBlockCost {
  totalCost: number;
  inputCost: number;
  outputCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
  priceKnown: boolean;
}

/**
 * @description Outcome recorded for a block after it executes.
 * @summary Captures the produced output, branch taken, cost, and any error.
 * @interface WorkflowBlockResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowBlockResult {
  nodeId: string;
  kind: BlockKind;
  status: string;
  output?: string;
  /** The value of an answer that has a form, or the data a branch or gate passed on. */
  data?: unknown;
  /** The model that answered the block; absent for blocks that call none. */
  model?: string;
  branch?: 'true' | 'false' | 'failed';
  error?: string;
  /** Tries the block ran; absent for blocks that do not loop in tries. */
  attempts?: number;
  /** A failed block that took the route `failed` and let the run go on. */
  routed?: boolean;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  cost?: WorkflowBlockCost;
  /** Cards the block made on the board, when it makes cards. */
  cards?: { id: string; title: string }[];
  startedAt?: number;
  endedAt?: number;
}

/**
 * @description What started a run.
 * @summary `eventId` names the trigger event when a trigger started the run,
 * and `text` says what happened, up to 300 characters.
 * @interface WorkflowRunCause
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunCause {
  kind: 'person' | 'task' | 'schedule' | 'ticket' | 'github';
  eventId?: string;
  text?: string;
}

/**
 * @description Serialised workflow run returned by the API.
 * @summary Includes the resolved block results, aggregated cost, what started
 * the run and whether it ran the draft.
 * @interface WorkflowRunView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunView {
  id: string;
  workflowId: string;
  workflowRevision: number;
  status: WorkflowRunStatus;
  /** A pause was asked and the block at work has not ended yet. */
  pausing?: boolean;
  input: string;
  output?: string;
  pendingNodeId?: string;
  pendingOptions?: string[];
  /** Every gate that still waits, in the order of the document. */
  pendingNodeIds?: string[];
  /** Waiting gates with their time and approvals. */
  gates?: WorkflowGateView[];
  error?: string;
  results: WorkflowBlockResult[];
  costByBlock: Record<string, WorkflowBlockCost>;
  totalCost: number;
  totalTokens: number;
  currency: string;
  cause: WorkflowRunCause;
  draft?: boolean;
  capUnknown?: boolean;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
}

/**
 * @description A waiting human gate as the API shows it
 * @summary `since` is when the gate began waiting, `due` when it is late
 * (`deadlineHours` set), `late` once its time passed, `approvals` who already
 * approved, `needed` how many are asked and `mine` whether the caller approved.
 * @interface WorkflowGateView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowGateView {
  nodeId: string;
  since: number;
  due?: number;
  late?: boolean;
  approvals: Array<{ name: string; at: number }>;
  needed: number;
  mine: boolean;
}

/**
 * @description One page of a workflow's runs, newest first.
 * @summary `runs` are the rows of the asked page and `total` is the number of
 * runs of the workflow.
 * @interface WorkflowRunPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunPage {
  runs: WorkflowRunView[];
  total: number;
}

/**
 * @description Usual cost, tokens and price of one workflow block
 * @summary `cost` is absent when a price was unknown or the runs used two
 * currencies; `price` is the input rate of the newest cost row of the block.
 * @interface WorkflowBlockAverage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowBlockAverage {
  runs: number;
  cost?: { amount: number; currency: string };
  tokens: number;
  price?: { inputPerMillion: number; currency: string };
}

/**
 * @description Usual cost and tokens of every workflow block, by block id
 * @typedef {Record<string, WorkflowBlockAverage>} WorkflowAverages
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowAverages = Record<string, WorkflowBlockAverage>;

/**
 * @description The trigger of a workflow as the API shows it
 * @summary `trigger` is the one of the published version, or of the draft
 * when there is none; `note` is what keeps it from hearing while it is on.
 * @interface WorkflowTriggerView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerView {
  workflowId: string;
  name: string;
  trigger: WorkflowTrigger;
  on: boolean;
  paused?: string;
  note?: string;
  nextAt?: number;
  atOnce: number;
  perHour: number;
  revision?: number;
  waiting: number;
  last?: { at: number; outcome: string; why?: string; runId?: string };
}

/**
 * @description One event a trigger received
 * @interface WorkflowTriggerEventRow
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerEventRow {
  id: string;
  workflowId: string;
  kind: string;
  eventId: string;
  text: string;
  data: Record<string, unknown>;
  outcome: 'waiting' | 'started' | 'skipped' | 'failed';
  why?: string;
  runId?: string;
  createdAt: number;
}

/**
 * @description One page of the events a trigger received, newest first
 * @interface WorkflowTriggerEventsPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerEventsPage {
  rows: WorkflowTriggerEventRow[];
  total: number;
}

/**
 * @description The triggers of the workflows, and the runs that wait
 * @interface WorkflowTriggerOverview
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerOverview {
  triggers: WorkflowTriggerView[];
  waitingRuns: Array<{ runId: string; workflowId: string; name: string; since: number }>;
}

/**
 * @description Request body for turning the trigger of a workflow on or off
 * @interface SetWorkflowTriggerRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SetWorkflowTriggerRequest {
  on: boolean;
  atOnce?: number;
  perHour?: number;
}

/**
 * @description Request body for starting a workflow run.
 * @summary `provider`/`model` override defaults and `agentProfileId` selects a stored profile. `revision` names the published version to run, or `'published'` for the latest one; absent runs the draft. Set `wait` to `false` to start a live run and follow it over the SSE stream instead of blocking for the terminal result.
 * @interface RunWorkflowRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface RunWorkflowRequest {
  input?: string;
  variables?: Record<string, unknown>;
  provider?: string;
  model?: string;
  agentProfileId?: string;
  revision?: number | 'published';
  wait?: boolean;
}

/**
 * @description One lifecycle frame emitted by a workflow run.
 * @summary The `type` is the event name; `blockId`/`status` are lifted from the
 * payload when block-scoped, and `seq` is the monotonically increasing replay
 * cursor used by the stream `after` / `Last-Event-ID` resume.
 * @typedef {('workflow/run-start'|'workflow/block-start'|'workflow/block-end'|'workflow/block-retry'|'workflow/chunk'|'workflow/log'|'workflow/gate'|'workflow/gate-late'|'workflow/notify'|'workflow/cancel'|'workflow/run-end')} WorkflowRunEventType
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowRunEventType =
  | 'workflow/run-start'
  | 'workflow/block-start'
  | 'workflow/block-end'
  | 'workflow/block-retry'
  | 'workflow/chunk'
  | 'workflow/log'
  | 'workflow/gate'
  | 'workflow/gate-late'
  | 'workflow/notify'
  | 'workflow/cancel'
  | 'workflow/run-end';

/**
 * @description One durable workflow run lifecycle event.
 * @summary Replayed from `GET /workflows/runs/:runId/events` and streamed live
 * from `GET /workflows/runs/:runId/stream`. The `payload` carries the
 * event-specific detail (`nodeId`, `text`, `message`, `options`, `error`, ...).
 * @interface WorkflowRunEvent
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunEvent {
  runId: string;
  workflowId: string;
  seq: number;
  type: WorkflowRunEventType;
  blockId?: string;
  status?: string;
  payload: Record<string, unknown>;
  ts: number;
}

/**
 * @description Result of a workflow run cancel request.
 * @summary `cancelled` is `true` when the call drove the run to `cancelled`;
 * `false` for an idempotent cancel of an already-terminal run.
 * @interface WorkflowRunCancelResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunCancelResult {
  runId: string;
  cancelled: boolean;
  status: WorkflowRunStatus;
}

/**
 * @description Palette metadata describing one selectable block kind.
 * @summary `labelKey`/`descriptionKey` are i18n keys resolved by the UI.
 * @interface BlockPaletteEntry
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BlockPaletteEntry {
  kind: BlockKind;
  class: BlockClass;
  labelKey: string;
  descriptionKey: string;
}

/**
 * @description Ordered palette of every available block kind.
 * @const BLOCK_PALETTE
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const BLOCK_PALETTE: readonly BlockPaletteEntry[] = [
  {
    kind: 'trigger',
    class: 'control',
    labelKey: 'harness.workflow.palette.trigger.label',
    descriptionKey: 'harness.workflow.palette.trigger.description',
  },
  {
    kind: 'llm',
    class: 'llm',
    labelKey: 'harness.workflow.palette.llm.label',
    descriptionKey: 'harness.workflow.palette.llm.description',
  },
  {
    kind: 'agent',
    class: 'llm',
    labelKey: 'harness.workflow.palette.agent.label',
    descriptionKey: 'harness.workflow.palette.agent.description',
  },
  {
    kind: 'human',
    class: 'control',
    labelKey: 'harness.workflow.palette.human.label',
    descriptionKey: 'harness.workflow.palette.human.description',
  },
  {
    kind: 'command',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.command.label',
    descriptionKey: 'harness.workflow.palette.command.description',
  },
  {
    kind: 'branch',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.branch.label',
    descriptionKey: 'harness.workflow.palette.branch.description',
  },
  {
    kind: 'parallel',
    class: 'control',
    labelKey: 'harness.workflow.palette.parallel.label',
    descriptionKey: 'harness.workflow.palette.parallel.description',
  },
  {
    kind: 'merge',
    class: 'control',
    labelKey: 'harness.workflow.palette.merge.label',
    descriptionKey: 'harness.workflow.palette.merge.description',
  },
  {
    kind: 'notify',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.notify.label',
    descriptionKey: 'harness.workflow.palette.notify.description',
  },
];

/**
 * @description Lifecycle status of a Studio agentic (team) run.
 * @summary Mirrors the P9-B backend `AgenticRunStatus`; `interrupted` marks a
 * run recovered after a restart without a terminal event.
 * @typedef {('running'|'done'|'error'|'cancelled'|'interrupted')} AgenticRunStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type AgenticRunStatus = 'running' | 'done' | 'error' | 'cancelled' | 'interrupted';

/**
 * @description Optional per-run caps accepted by the agentic run endpoint.
 * @interface AgenticRunBudgetInput
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticRunBudgetInput {
  maxDepth?: number;
  maxChildren?: number;
  maxSteps?: number;
  maxTokens?: number;
  maxOutputTokensPerCall?: number;
}

/**
 * @description Effective caps the backend applied to an agentic run.
 * @interface AgenticRunBudget
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticRunBudget {
  maxDepth: number;
  maxChildren: number;
  maxSteps: number;
  maxTokens: number;
  maxOutputTokensPerCall: number;
}

/**
 * @description Aggregate token usage accumulated by an agentic run.
 * @interface AgenticRunUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticRunUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * @description One persisted parent/child session in an agentic run.
 * @summary `parentSessionId` is `null` for the orchestrator (root) session and
 * set for every delegated child; `depth` is the delegation depth.
 * @interface AgenticSessionMeta
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticSessionMeta {
  sessionId: string;
  parentSessionId: string | null;
  agentId: string;
  label: string;
  depth: number;
}

/**
 * @description Serialised agentic run returned by the API.
 * @interface AgenticRunView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticRunView {
  runId: string;
  rootSessionId: string;
  rootAgentId: string;
  status: AgenticRunStatus;
  hierarchyId?: string;
  /** Name of the persisted hierarchy (team) the run resolved, when one was used. */
  hierarchyName?: string;
  usage: AgenticRunUsage;
  budget: AgenticRunBudget;
  sessions: AgenticSessionMeta[];
  budgetExceeded: boolean;
  createdAt: number;
  updatedAt: number;
  error?: string;
}

/**
 * @description Request body to start an agentic run.
 * @summary `rootAgentId` is the orchestrator profile; `prompt` is the user
 * request. `budget` optionally tightens the backend caps and `childAgentIds`
 * overrides the hierarchy/`settings.delegates` children at the root.
 * @interface AgenticRunRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticRunRequest {
  rootAgentId: string;
  prompt: string;
  budget?: AgenticRunBudgetInput;
  childAgentIds?: string[];
  hierarchyId?: string;
  /** Workspace the conversation of the run works in; resolved by the server before the run starts. */
  workspaceId?: string;
  projectId?: string;
  label?: string;
  wait?: boolean;
}

/**
 * @description One frame streamed over the agentic run SSE channel.
 * @summary Carries the owning session and delegation metadata so the UI can
 * route a frame to the right conversation and render the delegation tree.
 * @interface AgenticRunEventFrame
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticRunEventFrame {
  runId: string;
  sessionId: string;
  parentSessionId: string | null;
  agentId: string;
  label: string;
  depth: number;
  type: string;
  payload: Record<string, unknown>;
  seq?: number;
  ts: number;
}

/**
 * @description One durable session event returned by `GET /sessions/:id/events`.
 * @summary Used to open a finished child conversation independently of the live
 * run stream; `id` is `${sessionId}:${seq}`.
 * @interface AgenticSessionEvent
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload?: Record<string, unknown>;
  ts: number;
}

/**
 * @description One persisted harness session as listed by `GET /sessions`.
 * @summary Lightweight projection used to populate the workspace session
 * surface; the log itself is read separately through
 * `GET /sessions/:id/events`. A child session names its source in
 * `parentSessionId` and how it was created in `origin` (`"fork"`, `"rewind"`).
 * @interface SessionSummary
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionSummary {
  sessionId: string;
  title: string;
  model?: string;
  status?: string;
  /** Workspace the session is bound to, when any. */
  workspaceId?: string;
  createdAt: number | string;
  updatedAt: number | string;
  parentSessionId?: string;
  origin?: string;
  /** Team whose lead this conversation is, when it is an orchestration. */
  orchestration?: { teamId: string; worktrees: boolean };
  /** Task the conversation belongs to, when it is a task conversation. */
  taskId?: string;
  /** Whether this is the one main conversation of an agent in its workspace. */
  agentMain?: boolean;
  /** Agent profile whose main conversation this is, when one owns it. */
  agentProfileId?: string;
  /** Agents of a room and the one that answers when nobody is named; absent outside a room. */
  room?: { members: string[]; lead?: string };
  /** Whether a turn of the conversation is running now. */
  running?: boolean;
}

/**
 * @description Result of a cancel request against a running agentic run.
 * @interface AgenticCancelResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgenticCancelResult {
  runId: string;
  cancelled: boolean;
}

/**
 * @description One node in a persisted agent hierarchy, as returned by the API.
 * @summary Nodes reference an agent profile by `agentProfileId`, point at their
 * parent node (`parentNodeId` is absent for the single root), and carry the
 * persisted `depth`, contiguous sibling `order`, and an optional per-node
 * `instructions` override plus display `label`.
 * @interface AgentHierarchyNodeView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyNodeView {
  id: string;
  hierarchyId: string;
  agentProfileId: string;
  parentNodeId?: string;
  parentAgentProfileId?: string;
  depth: number;
  order: number;
  instructions?: string;
  label?: string;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Serialised agent hierarchy returned by the API.
 * @summary `nodes` is the stable pre-order list the studio tree editor renders;
 * `nodeCount` is the persisted node count. `reviewCriteria`, `unlimitedReview`,
 * `phases` and `leadCheckMinutes` are answered only when stored.
 * @interface AgentHierarchyView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyView {
  id: string;
  name: string;
  description?: string;
  rootAgentId: string;
  maxDepth: number;
  maxNodes: number;
  namespace?: string;
  ownerId?: string;
  reviewerAgentId?: string;
  approveSubtasks?: "reviewer" | "person";
  approveMain?: "person" | "reviewer";
  reviewRounds?: number;
  tasksAtOnce?: number;
  delivery?: "merge" | "pull-request";
  rules?: string;
  reviewCriteria?: string;
  unlimitedReview?: boolean;
  phases?: TeamPhases;
  leadCheckMinutes?: number;
  revision: number;
  nodeCount: number;
  createdAt: number;
  updatedAt: number;
  nodes: AgentHierarchyNodeView[];
}

/**
 * @description One agent reference supplied while creating a hierarchy.
 * @summary `parentAgentProfileId` is omitted for the root; every other value
 * must name a profile already present earlier in the same `nodes` list.
 * @interface AgentHierarchyNodeInput
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyNodeInput {
  agentProfileId: string;
  parentAgentProfileId?: string;
  instructions?: string;
  label?: string;
  order?: number;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
}

/**
 * @description Request body to create an agent hierarchy.
 * @interface CreateAgentHierarchyRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateAgentHierarchyRequest {
  name: string;
  description?: string;
  rootAgentId: string;
  maxDepth?: number;
  maxNodes?: number;
  namespace?: string;
  ownerId?: string;
  reviewerAgentId?: string;
  approveSubtasks?: "reviewer" | "person";
  approveMain?: "person" | "reviewer";
  reviewRounds?: number;
  tasksAtOnce?: number;
  delivery?: "merge" | "pull-request";
  rules?: string;
  reviewCriteria?: string;
  unlimitedReview?: boolean;
  phases?: TeamPhases;
  leadCheckMinutes?: number;
  nodes?: AgentHierarchyNodeInput[];
}

/**
 * @description Request body to patch an agent hierarchy; every field optional.
 * @interface UpdateAgentHierarchyRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateAgentHierarchyRequest {
  name?: string;
  description?: string;
  rootAgentId?: string;
  maxDepth?: number;
  maxNodes?: number;
  namespace?: string;
  ownerId?: string;
  reviewerAgentId?: string | null;
  approveSubtasks?: "reviewer" | "person" | null;
  approveMain?: "person" | "reviewer" | null;
  reviewRounds?: number | null;
  tasksAtOnce?: number | null;
  delivery?: "merge" | "pull-request" | null;
  rules?: string | null;
  reviewCriteria?: string | null;
  unlimitedReview?: boolean | null;
  phases?: TeamPhases | null;
  leadCheckMinutes?: number | null;
}

/**
 * @description Request body to append a child node to a hierarchy.
 * @summary Omit `parentAgentProfileId` to attach to the root orchestrator.
 * @interface AddAgentHierarchyNodeRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AddAgentHierarchyNodeRequest {
  agentProfileId: string;
  parentAgentProfileId?: string;
  instructions?: string;
  label?: string;
  order?: number;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
}

/**
 * @description Request body to patch one hierarchy node.
 * @interface UpdateAgentHierarchyNodeRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateAgentHierarchyNodeRequest {
  parentAgentProfileId?: string | null;
  instructions?: string | null;
  label?: string | null;
  order?: number;
  reviewerAgentId?: string | null;
  onFailure?: "requester" | "person" | null;
}

/**
 * @description Request body to apply a new sibling order under one parent.
 * @interface ReorderAgentHierarchyRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ReorderAgentHierarchyRequest {
  parentNodeId?: string;
  nodeIds: string[];
}

/**
 * @description One structurally invalid item returned by the hierarchy API.
 * @interface AgentHierarchyValidationIssue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyValidationIssue {
  code: string;
  message: string;
}

/**
 * @description One fully resolved agent node, ready to run.
 * @interface ResolvedAgentHierarchyNode
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ResolvedAgentHierarchyNode {
  nodeId: string;
  agentProfileId: string;
  name: string;
  description?: string;
  persona: string;
  provider?: string;
  model: string;
  cheapModel?: string;
  fallbackModel?: string;
  tools: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, unknown>;
  instructions?: string;
  label?: string;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
  depth: number;
  order: number;
  children: ResolvedAgentHierarchyNode[];
}

/**
 * @description A hierarchy resolved for one agentic run.
 * @interface ResolvedAgentHierarchy
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ResolvedAgentHierarchy {
  hierarchyId: string;
  name: string;
  rootAgentId: string;
  maxDepth: number;
  maxNodes: number;
  namespace?: string;
  ownerId?: string;
  reviewerAgentId?: string;
  approveSubtasks?: "reviewer" | "person";
  approveMain?: "person" | "reviewer";
  reviewRounds?: number;
  tasksAtOnce?: number;
  delivery?: "merge" | "pull-request";
  rules?: string;
  reviewCriteria?: string;
  unlimitedReview?: boolean;
  phases?: TeamPhases;
  leadCheckMinutes?: number;
  root: ResolvedAgentHierarchyNode;
}

/**
 * @description One task of an orchestration in its usage
 * @summary Every task of the orchestration, also one with no call; `reports`
 * is how many reports its agent ended (rows `report` of its thread) and
 * `rounds` its review rounds.
 * @interface OrchestrationUsageTask
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationUsageTask {
  taskId: string;
  title: string;
  status: TaskStatus;
  reports: number;
  rounds: number;
}

/**
 * @description What an orchestration spent, by task, by agent and by model
 * @summary `rows` are the stored calls of the lead and of the tasks, once
 * each, with the `taskId` of each call resolved to its task and added up; a
 * row with no `taskId` is of a lead whose conversation has no main task yet.
 * `finished` counts the tasks `done` that have no subtask; `costPerFinished` is
 * the total by that number, only when it is above 0 and every price is known.
 * @interface OrchestrationUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationUsage {
  rows: HarnessCostRow[];
  tasks: OrchestrationUsageTask[];
  finished: number;
  costPerFinished?: { amount: number; currency: string };
}

/**
 * @description One past orchestration of a workspace, as the page History lists it
 * @summary `state` comes from its last main task: `done` when it ended, `waits`
 * when it is `in_review` or `blocked` waiting for the person, any other or none
 * `open`. `total` counts the tasks that are not divided and not cancelled; `done`
 * of them are `done`. `teamName` is absent when the team was deleted; `cost` is
 * absent when the orchestration made no call.
 * @interface OrchestrationRow
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationRow {
  sessionId: string;
  title: string;
  teamName?: string;
  createdAt: number;
  archived: boolean;
  state: "open" | "waits" | "done";
  done: number;
  total: number;
  cost?: CostLine;
}

/**
 * @description One page of the past orchestrations of a workspace
 * @interface OrchestrationPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrchestrationPage {
  rows: OrchestrationRow[];
  total: number;
}

/**
 * @description State of a budget limit
 * @typedef {('unset'|'ok'|'warning'|'hard-stop')} BudgetState
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BudgetState = 'unset' | 'ok' | 'warning' | 'hard-stop';

/**
 * @description Spend and state of one provider cap of a budget layer
 * @interface BudgetProviderUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetProviderUsage {
  provider: string;
  cap: number | null;
  spent: number;
  currency: string;
  usageRatio: number | null;
  state: BudgetState;
}

/**
 * @description Spend and state of one agent cap of a budget layer
 * @interface BudgetAgentUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetAgentUsage {
  agentId: string;
  cap: number | null;
  spent: number;
  state: BudgetState;
}

/**
 * @description Effective budget layer returned by `GET /ai/budget` and inside `GET /ai/budgets`
 * @interface BudgetView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetView {
  scope: 'company' | 'project';
  projectId: string | null;
  limit: number;
  daily: number | null;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  agentCaps: Record<string, number>;
  perRun: number | null;
  perTask: number | null;
  onCap: 'stop' | 'ask';
  askAbove: number | null;
  cheaperAtAlert: boolean;
  spent: number;
  spentToday: number;
  spentCurrency: string;
  warningAt: number;
  hardStopAt: number;
  usageRatio: number;
  state: BudgetState;
  dailyState: BudgetState;
  month: string;
  callsWithoutPrice: number;
  uncounted: { currency: string; amount: number }[];
  providerUsage: BudgetProviderUsage[];
  agentUsage: BudgetAgentUsage[];
  updatedAt: string | null;
}

/**
 * @description One project layer with a limit of any kind
 * @interface BudgetProjectView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetProjectView {
  projectId: string;
  name: string;
  archived: boolean;
  view: BudgetView;
}

/**
 * @description One limit at its alert or at its end
 * @summary `limit` is the key (`limit`, `daily`, `provider:<id>`, `agent:<id>`)
 * and `label` the name of the agent or provider, else empty.
 * @interface BudgetAlertView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetAlertView {
  scope: 'company' | 'project';
  projectId?: string;
  name: string;
  limit: string;
  label: string;
  spent: number;
  cap: number;
  currency: string;
  state: 'warning' | 'hard-stop';
}

/**
 * @description Answer of `GET /ai/budgets`
 * @interface BudgetsView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetsView {
  company: BudgetView;
  projects: BudgetProjectView[];
  alerts: BudgetAlertView[];
}

/**
 * @description Body of `PUT /ai/budget`
 * @summary Every field is optional: `limit`, `daily`, `perRun`, `perTask` and
 * `askAbove` take `null` to be taken out, and `null` limit stores none.
 * @interface BudgetUpdateRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetUpdateRequest {
  scope?: 'company' | 'project';
  projectId?: string;
  scopeId?: string;
  limit?: number | null;
  daily?: number | null;
  currency?: string;
  warningThreshold?: number;
  hardStopThreshold?: number;
  providerCaps?: Record<string, number>;
  agentCaps?: Record<string, number>;
  perRun?: number | null;
  perTask?: number | null;
  onCap?: 'stop' | 'ask';
  askAbove?: number | null;
  cheaperAtAlert?: boolean;
}
