import type {
  CostLine,
  CostProjection,
  TaskActivity,
} from "@decaf-ts/harness/shared";
import { TASK_PRIORITIES, TASK_STATUSES } from "./constants";

export type { CostLine, CostProjection } from "@decaf-ts/harness/shared";

/**
 * @description Union of the task statuses in {@link TASK_STATUSES}.
 * @typedef {('backlog'|'todo'|'in_progress'|'in_review'|'done'|'blocked'|'cancelled')} TaskStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type TaskStatus = (typeof TASK_STATUSES)[number];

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
