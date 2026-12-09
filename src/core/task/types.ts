/**
 * @module harness/core/task
 * @description Board/task domain types for the M2 harness backend.
 * @summary Defines the canonical task status machine, priorities, task sources,
 * and the request/view shapes exchanged by the task, board, and graph HTTP
 * surfaces. The status vocabulary is the gate journey
 * `todo -> in_progress -> in_review -> done`.
 */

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
 * @summary `local` tasks are authored in the harness board; `jira` and
 * `github` rows are imported by their board-source plugins.
 * @typedef {('local'|'jira'|'github')} TaskSource
 */
export type TaskSource = "local" | "jira" | "github";

/**
 * @description Kind of an edge in the task graph.
 * @summary `decomposes` links a parent to a child created by `decompose`;
 * `depends` links a task to another task it must wait for.
 * @typedef {('decomposes'|'depends')} TaskEdgeKind
 */
export type TaskEdgeKind = "decomposes" | "depends";

/**
 * @description Request to create a task.
 * @interface CreateTaskRequest
 */
export interface CreateTaskRequest {
  title: string;
  description?: string;
  projectId?: string;
  parentId?: string;
  priority?: TaskPriority;
  assignee?: string;
  status?: TaskStatus;
  source?: TaskSource;
  externalId?: string;
  externalUrl?: string;
  branch?: string;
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
  priority?: TaskPriority;
  assignee?: string;
  status?: TaskStatus;
  branch?: string;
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
  parentId?: string;
  assignee?: string;
  source: TaskSource;
  externalId?: string;
  externalUrl?: string;
  branch?: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description A board column and the tasks it contains.
 * @interface BoardColumnView
 */
export interface BoardColumnView {
  id: string;
  title: string;
  statuses: TaskStatus[];
  tasks: TaskView[];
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
}

/**
 * @description Result of importing external board items.
 * @interface BoardIntakeResult
 */
export interface BoardIntakeResult {
  sourceId: string;
  imported: TaskView[];
  skipped: number;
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
}

/**
 * @description Result of a cycle check over a proposed edge set.
 * @interface CycleReport
 */
export interface CycleReport {
  hasCycle: boolean;
  cycle: string[];
}
