/**
 * @description Board/task domain types for the M2 harness backend.
 * @summary Defines the canonical task status machine, priorities, task sources,
 * and the request/view shapes exchanged by the task, board, and graph HTTP
 * surfaces. The status vocabulary is the gate journey
 * `todo -> in_progress -> in_review -> done`.
 */
import type { TaskActivity } from "../../../shared/tasks/activity";
import type { CostLine, CostProjection } from "../../../shared/tasks/cost";
import type { PullRequestProblem, TaskPullRequest } from "./delivery";

export type { CostLine, CostProjection };

/**
 * @description What a card shows of the pull request of its task
 * @summary The state of the last reading, a summary of its checks, whether
 * it conflicts with its base and the decision of its review.
 * @interface TaskPullRequestBrief
 * @category Tasks
 */
export interface TaskPullRequestBrief {
  state?: "open" | "merged" | "closed";
  checks: "pass" | "fail" | "pending" | "none";
  conflict: boolean;
  decision?: "approved" | "changes";
}

/**
 * @description The pull request of a task in the drawer: its last reading and what it keeps
 * @summary `failed` lists the failed checks with their address; `readAt` and
 * `problem` come from the last reading; `unsent` lists the 20 newest rows kept
 * for the person, oldest of them first, and `unsentTotal` how many there are.
 * @interface TaskPullRequestView
 * @category Tasks
 */
export interface TaskPullRequestView
  extends TaskPullRequest, TaskPullRequestBrief {
  failed: { name: string; conclusion: string; url?: string }[];
  readAt?: number;
  problem?: PullRequestProblem | "git-off";
  /** Kept for the person: the 20 newest, the oldest of them first, and how many there are. */
  unsentTotal: number;
  unsent: { id: string; from?: string; text: string; url?: string }[];
}

/**
 * @description Every task status the board/task engine understands.
 * @summary `todo` is the created/ready state, `in_progress` is "run",
 * `in_review` is "review", and `done` closes the gate journey. `blocked` and
 * `cancelled` are terminal-adjacent states; `backlog` is parked work.
 * @const TASK_STATUSES
 */
export const TASK_STATUSES = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "blocked",
  "cancelled",
] as const;

/**
 * @description Union of valid task statuses.
 * @typedef {('backlog'|'todo'|'in_progress'|'in_review'|'done'|'blocked'|'cancelled')} TaskStatus
 */
export type TaskStatus = (typeof TASK_STATUSES)[number];

/**
 * @description Pending work statuses that still appear on the board.
 * @const ACTIVE_TASK_STATUSES
 */
export const ACTIVE_TASK_STATUSES: readonly TaskStatus[] = [
  "todo",
  "in_progress",
  "in_review",
  "blocked",
];

/**
 * @description Task priorities, lowest to highest.
 * @const TASK_PRIORITIES
 */
export const TASK_PRIORITIES = ["low", "medium", "high", "critical"] as const;

/**
 * @description Union of valid task priorities.
 * @typedef {('low'|'medium'|'high'|'critical')} TaskPriority
 */
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/**
 * @description Origin of a task row.
 * @summary `local` tasks are authored in the harness board; `jira`, `github`,
 * `gitlab`, `linear` and `zendesk` rows are imported by their board-source plugins.
 * @typedef {('local'|'jira'|'github'|'gitlab'|'linear'|'zendesk')} TaskSource
 */
export type TaskSource =
  | "local"
  | "jira"
  | "github"
  | "gitlab"
  | "linear"
  | "zendesk";

/**
 * @description Kind of an edge in the task graph.
 * @summary `decomposes` links a parent to a child created by `decompose`;
 * `depends` links a task to another task it must wait for.
 * @typedef {('decomposes'|'depends')} TaskEdgeKind
 */
export type TaskEdgeKind = "decomposes" | "depends";

/**
 * @description What a task asks for. Absent on an older row reads `work`.
 * @const TASK_KINDS
 */
export const TASK_KINDS = ["work", "code", "consult", "talk", "list"] as const;

/**
 * @description Union of valid task kinds.
 * @typedef {('work'|'code'|'consult'|'talk'|'list')} TaskKind
 */
export type TaskKind = (typeof TASK_KINDS)[number];

/**
 * @description Kinds that are no card: on no board, in no graph nor count, with no folder, check, review nor approval.
 * @const OFF_BOARD_KINDS
 */
export const OFF_BOARD_KINDS: readonly TaskKind[] = ["consult", "talk", "list"];

/**
 * @description For whom, or for what, a task waits.
 * @interface TaskWaiting
 */
export interface TaskWaiting {
  on: "person" | "agent" | "reviewer" | "task" | "checks" | "folder" | "budget" | "external" | "paused";
  /** Agent profile id, task id, or `person`. */
  who?: string;
  why: string;
  /** Row of the thread that asks. */
  messageId?: string;
}

/**
 * @description Folder and branch of a task.
 * @interface TaskWorktree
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
 */
export type TaskMessageKind =
  | "report" | "question" | "answer" | "message" | "verdict" | "check" | "merge" | "status" | "warning" | "note";

/**
 * @description Every kind of row the thread of a task accepts.
 * @const TASK_MESSAGE_KINDS
 */
export const TASK_MESSAGE_KINDS: readonly TaskMessageKind[] = [
  "report",
  "question",
  "answer",
  "message",
  "verdict",
  "check",
  "merge",
  "status",
  "warning",
  "note",
];

/**
 * @description Question asked in the thread of a task.
 * @interface TaskQuestion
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
 * @description Facts carried by a row of a thread
 * @summary Scalars, or a list of names (the files of a merge row, for example).
 * @typedef {object} TaskMessageFacts
 */
export type TaskMessageFacts = Record<string, string | number | boolean | string[]>;

/**
 * @description What a finished task changed, stored before its merge or deliver
 * @interface TaskFinished
 * @category Tasks
 */
export interface TaskFinished {
  at: number;
  /** Branch that received it, and the commit the count starts from. */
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
 * @description One check result in the evidence of a task
 * @interface TaskEvidenceCheck
 * @category Tasks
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
 * @category Tasks
 */
export interface TaskEvidenceVerdict {
  /** Row of the thread. */
  id: string;
  author: string;
  verdict: string;
  round: number;
  text: string;
  /** Review conversation, when the verdict came from one. */
  sessionId?: string;
  createdAt: number;
}

/**
 * @description What a card shows as evidence: checks, verdicts, the change and the summary stored at the end
 * @interface TaskEvidence
 * @category Tasks
 */
export interface TaskEvidence {
  checks: TaskEvidenceCheck[];
  verdicts: TaskEvidenceVerdict[];
  change?: { stat?: string; files: string[]; patch?: string };
  finished?: TaskFinished;
}

/**
 * @description One row of the thread of a task.
 * @interface TaskMessageView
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
  facts?: TaskMessageFacts;
  createdAt: number;
}

/**
 * @description Request to create a task.
 * @interface CreateTaskRequest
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
  /** Labels of the card: 0 to 20 texts of 1 to 60 characters, trimmed, each once. */
  labels?: string[];
  /** Id of the card, only from a caller of the server; otherwise a new uuid. */
  id?: string;
  /** Column of the board the card starts in, only from a caller of the server. */
  columnId?: string;
  /** Name of the status of the ticket in its source, as last read. */
  externalStatus?: string;
  /** Number of comments the ticket has. */
  comments?: number;
  budgetUsd?: number;
  budgetTokens?: number;
}

/**
 * @description One child specification passed to `decompose`.
 * @interface DecomposeItem
 */
export interface DecomposeItem {
  title: string;
  description?: string;
  priority?: TaskPriority;
  assignee?: string;
}

/**
 * @description Request to decompose a task into children.
 * @summary Children are linked to the parent with a `decomposes` edge, and the
 * parent gains a `depends` edge on each child so the parent cannot reach `done`
 * before its decomposition is complete.
 * @interface DecomposeRequest
 */
export interface DecomposeRequest {
  items: DecomposeItem[];
}

/**
 * @description Mutable fields accepted by a task patch.
 * @interface UpdateTaskRequest
 */
export interface UpdateTaskRequest {
  title?: string;
  description?: string;
  /** Target project for the patch; omitted leaves the current assignment unchanged. */
  projectId?: string;
  /** Target workspace for the patch; omitted leaves the current assignment unchanged. */
  workspaceId?: string;
  priority?: TaskPriority;
  assignee?: string;
  status?: TaskStatus;
  branch?: string;
  /** External id of the imported ticket, reconciled by board intake. */
  externalId?: string;
  /** Name of the status of the ticket in its source, as last read. */
  externalStatus?: string;
  /** Criteria the task is done by. */
  acceptance?: string[];
  /** Labels of the card: 0 to 20 texts of 1 to 60 characters, trimmed, each once. */
  labels?: string[];
  /** Number of comments its ticket has; `null` clears it. */
  comments?: number | null;
  /** Limit in USD; `null` clears it. */
  budgetUsd?: number | null;
  /** Limit in input plus output tokens; `null` clears it. */
  budgetTokens?: number | null;
  /** What happens to the folder and the branch after the merge; `null` clears it. */
  afterMerge?: "remove" | "keep-branch" | "keep" | null;
  /** Revision the caller changed from; a different present one is refused with 409. */
  expectedRevision?: number;
}

/**
 * @description Where a task is routed to run.
 * @summary `agent` starts an agentic run for an agent profile, `workflow`
 * starts a workflow run, and `chat` creates or links a conversation seeded
 * with the task context. `null` means the task is unassigned.
 * @typedef {('agent'|'workflow'|'chat')} TaskRouteTarget
 */
export type TaskRouteTarget = "agent" | "workflow" | "chat";

/**
 * @description How the checks and reviews of a card stand
 * @summary `checks` counts the last row of each name since the work began:
 * how many passed of how many names. `reviews` counts the verdicts of the last
 * round: how many approved and how many asked for changes.
 * @interface TaskStanding
 * @category Tasks
 */
export interface TaskStanding {
  /** Last check row of each name since the work began. */
  checks?: { passed: number; total: number };
  /** Verdicts of the last review round. */
  reviews?: { approved: number; changes: number };
}

/**
 * @description Plain task projection returned by the API.
 * @interface TaskView
 */
export interface TaskView {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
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
  /** Column of the board the card is drawn in, when one was chosen. */
  columnId?: string;
  /** Labels of the card; `[]` when the card has none. */
  labels: string[];
  /** Name of the status of the ticket in its source, as last read. */
  externalStatus?: string;
  /** When the card entered `in_progress`, while it is there. */
  startedAt?: number;
  /** Time the work of the card took while it ran, in milliseconds. */
  workedMs?: number;
  /** When the card was put away from the board; absent while on the board. */
  archivedAt?: number;
  /** How its checks and reviews stand; absent when none was written. */
  standing?: TaskStanding;
  /** Number of comments its ticket has; absent when unknown. */
  comments?: number;
  /** About what the card is left to spend, from the projection of the graph; absent when not known. */
  costEstimate?: { amount: number; currency: string };
  /** Subtasks of the card counted over every task, done of total; absent when it has none. */
  subtasks?: { done: number; total: number };
  /** What the task asks for. */
  kind: TaskKind;
  /** Increases by one on every change of the task. */
  revision: number;
  /** Criteria the task is done by. */
  acceptance: string[];
  writeScopes?: string[];
  waiting?: TaskWaiting;
  holder?: string;
  requesterSessionId?: string;
  teamId?: string;
  notice?: "due" | "sent";
  worktrees?: boolean;
  /** What happens to its folder and branch after the merge; absent reads the main task or the setting. */
  afterMerge?: "remove" | "keep-branch" | "keep";
  /** What was kept of its folder and branch after the merge. */
  folderKept?: "folder" | "branch";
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
  stoppedBy?: "person" | "agent";
  /** The asked agent only answers: it changes nothing and asks nobody. */
  answerOnly?: boolean;
  /** How a talk ended without an answer. */
  endedBy?: "failed" | "stopped";
  /** The person stopped who asked: the end of the card wakes nobody. */
  quiet?: boolean;
  /** Request of the person this row comes from. */
  chain?: string;
  /** How many agents were asked, one by the other, up to this one. */
  chainDepth?: number;
  /** When it became done. */
  doneAt?: number;
  /** Whether the talk comes from a message of a limited device. */
  fromDevice?: boolean;
  /** How many messages wait for the agent of a task with `stoppedBy: "person"` (not stored). */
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
  /** Time of the newest note already told to the lead (door 1, on the main task). */
  notesToldAt?: number;
  /** What a finished task changed, stored before its merge or deliver (one task view only). */
  finished?: TaskFinished;
  /** Whether the task has a stored `finished` summary (board rows carry only this). */
  hasSummary?: boolean;
}

/**
 * @description Mutable routing fields persisted on a task.
 * @summary `null` clears the field; `undefined` leaves it unchanged. Route
 * assignments are written through the routing service so cross-service refs
 * are validated before they are stored.
 * @interface SetTaskRouteRequest
 */
export interface SetTaskRouteRequest {
  agentProfileId?: string | null;
  workflowId?: string | null;
  sessionId?: string | null;
  runId?: string | null;
}

/**
 * @description Request to route a task to an agent, workflow, or chat.
 * @summary The discriminant `target` selects the payload fields that apply.
 * `force` starts a fresh run even when the task is already routed to the same
 * target (the default is idempotent and returns the existing link).
 * @interface RouteTaskRequest
 */
export interface RouteTaskRequest {
  target: TaskRouteTarget;
  /** Agent profile id, required when `target` is `agent`. */
  agentProfileId?: string;
  /** Workflow id, required when `target` is `workflow`. */
  workflowId?: string;
  /** Prompt override for an agent route; defaults to the task context. */
  prompt?: string;
  /** Input override for a workflow route; defaults to the task context. */
  input?: string;
  /** Workflow variables passed to the run. */
  variables?: Record<string, unknown>;
  /** Provider override for a workflow route. */
  provider?: string;
  /** Model override for a workflow or chat route. */
  model?: string;
  /** Session title override for a chat route. */
  title?: string;
  /** Start a fresh run when the task is already routed to the same target. */
  force?: boolean;
  /** Await an agent/workflow run to completion before returning. */
  wait?: boolean;
  /**
   * Human check of the person who routes the task, set by the server and never
   * read from a request body; absent when no person does.
   */
  approve?: () => Promise<unknown>;
}

/**
 * @description Result of routing a task.
 * @summary Reports the persisted link plus the started run or created session
 * projections. `status` is `linked` when an existing route was reused.
 * @interface TaskRouteView
 */
export interface TaskRouteView {
  taskId: string;
  target: TaskRouteTarget;
  status: "routed" | "linked";
  agentProfileId?: string;
  workflowId?: string;
  runId?: string;
  sessionId?: string;
  runStatus?: string;
  route: TaskView;
}


/**
 * @description A board column and the tasks it contains.
 * @summary A column holds exactly one status; `statuses` keeps the one-element
 * list for the callers that still read it.
 * @interface BoardColumnView
 */
export interface BoardColumnView {
  id: string;
  title: string;
  status: TaskStatus;
  statuses: TaskStatus[];
  origin: "core" | "plugin" | "person";
  total: number;
  tasks: TaskView[];
  /** Revision of the scope row the column was read with; `0` when the scope has no row. */
  revision: number;
}

/**
 * @description Public descriptor of a registered board source.
 * @interface BoardSourceDescriptor
 */
export interface BoardSourceDescriptor {
  id: string;
  title: string;
  provider: string;
  pluginId?: string;
}

/**
 * @description Aggregate board view.
 * @interface BoardView
 */
export interface BoardView {
  columns: BoardColumnView[];
  sources: BoardSourceDescriptor[];
  /** Labels of the cards of the scope, before the filters, in alphabetical order, at most 100. */
  labels: string[];
  /** Spend of today of the cards of the scope, one amount for each currency. */
  costToday: BoardCostToday;
  /** Model that really runs in the lead conversation, only when the board reads one. */
  lead?: {
    model?: { provider: string; model: string };
    agentModel?: { provider: string; model: string };
  };
}

/**
 * @description Spend of today on the cards of one board scope.
 * @summary One amount for each currency, by its name; `priceKnown` is false when a call of that spend had no known price.
 * @interface BoardCostToday
 * @category Board
 */
export interface BoardCostToday {
  amounts: { amount: number; currency: string }[];
  priceKnown: boolean;
}

/**
 * @description Filters and scope of a board read.
 * @summary `archived` selects the cards put away from the board instead of the ones on it; `limit` is 1 to 200, 50 when absent.
 * @interface BoardFilter
 * @category Board
 */
export interface BoardFilter {
  projectId?: string;
  workspaceId?: string;
  sessionId?: string;
  /** Agent profile id; `none` is the cards with no agent. */
  agentId?: string;
  source?: string;
  /** Label of the card. */
  label?: string;
  /** Text in the title, the description or the external id, with no difference of case. */
  text?: string;
  /** Ask the cards put away instead of the ones on the board. */
  archived?: boolean;
}

/**
 * @description One page of the cards of a column.
 * @interface BoardColumnTasks
 * @category Board
 */
export interface BoardColumnTasks {
  tasks: TaskView[];
  /** Cards of the column after the filters, before the cut. */
  total: number;
}

/**
 * @description Result of importing external board items.
 * @interface BoardIntakeResult
 */
export interface BoardIntakeResult {
  sourceId: string;
  imported: TaskView[];
  skipped: number;
  /** Reason of each ticket left out, by its external id when it had one. */
  refused: { externalId?: string; why: string }[];
}

/**
 * @description External task row produced by a board-source provider.
 * @interface ExternalTaskInput
 */
export interface ExternalTaskInput {
  externalId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignee?: string;
  externalUrl?: string;
  branch?: string;
  /** Name of the status in the source, as it comes. */
  externalStatus?: string;
  /** Labels of the ticket. */
  labels?: string[];
  /** Number of comments the ticket has. */
  comments?: number;
  /** When the ticket was last updated, in epoch milliseconds. */
  updatedAt?: number;
}

/**
 * @description Node in the task graph projection.
 * @interface TaskGraphNode
 */
export interface TaskGraphNode {
  id: string;
  title: string;
  status: TaskStatus;
  parentId?: string;
  /** Priority of the task, when the projection includes it. */
  priority?: TaskPriority;
  /** Assigned agent or person for the task, when known. */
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
  ready: boolean;
  /** Titles of the needs that are not `done`, read over every task. */
  openNeeds: string[];
  /** Estimate of the agent, in minutes, as it gave it. */
  estimate?: number;
  /** About what the branch of this node costs in the end; absent outside the graph route. */
  projection?: CostProjection;
  /** True when the node may be moved under another task; absent outside the graph route. */
  movable?: boolean;
  /** Revision of the task, for a move; absent outside the graph route. */
  revision?: number;
}

/**
 * @description Edge in the task graph projection.
 * @interface TaskGraphEdge
 */
export interface TaskGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: TaskEdgeKind;
}

/**
 * @description Task graph projection with a topological order.
 * @interface TaskGraphView
 */
export interface TaskGraphView {
  nodes: TaskGraphNode[];
  edges: TaskGraphEdge[];
  order: string[];
  /** The longest chain of needs among the tasks that did not end, in work order; empty when there is none of two or more. */
  critical: string[];
  /** The sum of the projections of the nodes with no parent; absent outside the graph route. */
  projection?: CostProjection;
}

/**
 * @description Result of a cycle check over a proposed edge set.
 * @interface CycleReport
 */
export interface CycleReport {
  hasCycle: boolean;
  cycle: string[];
}
