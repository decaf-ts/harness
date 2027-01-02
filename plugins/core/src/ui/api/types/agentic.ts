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
