import type { EventBus } from "../events/EventBus";
import type { SessionLogService } from "../session/SessionLogService";
import type { AgentLoopService, AgentTurnResult, LlmServiceLike } from "../agent/AgentLoopService";
import type { ToolRegistry } from "../tools/ToolRegistry";
import type { AgentProfileService } from "../studio/AgentProfileService";
import type { AgentHierarchyService } from "../hierarchy/AgentHierarchyService";
import type {
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
} from "../hierarchy/types";
import type { LlmSelector } from "../llm/LlmSelector";
import type { LlmChunkHandler } from "../llm/LlmService";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import type { AgentRuntime } from "../../../shared/agents";

/**
 * @description Lifecycle status of an agentic run.
 * @summary `running` is active, `done`/`error`/`cancelled` are terminal states
 * set by the runtime, and `interrupted` marks a run whose process stopped before
 * it reached a terminal event.
 * @typedef {('running'|'done'|'error'|'cancelled'|'interrupted')} AgenticRunStatus
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export type AgenticRunStatus =
  | "running"
  | "done"
  | "error"
  | "cancelled"
  | "interrupted";

/**
 * @description Optional per-run caps supplied when starting an agentic run.
 * @summary Every field is optional; omitted caps fall back to the service
 * defaults and are clamped to the hard limits by {@link AgenticRunService}.
 * @interface AgenticRunBudgetInput
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunBudgetInput {
  maxDepth?: number;
  maxChildren?: number;
  maxSteps?: number;
  maxTokens?: number;
  maxOutputTokensPerCall?: number;
}

/**
 * @description Effective, fully-resolved caps applied to an agentic run.
 * @summary Echoed in the run view so callers can see the limits the backend
 * actually enforced after clamping.
 * @interface AgenticRunBudget
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunBudget {
  maxDepth: number;
  maxChildren: number;
  maxSteps: number;
  maxTokens: number;
  maxOutputTokensPerCall: number;
}

/**
 * @description Request body accepted by `POST /agents/runs`.
 * @summary Names the orchestrator agent and prompt, with optional budget caps,
 * explicit child agents, credential scope, and a persisted hierarchy to resolve
 * the delegation tree from.
 * @interface AgenticRunRequest
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunRequest {
  rootAgentId: string;
  prompt: string;
  budget?: AgenticRunBudgetInput;
  childAgentIds?: string[];
  /**
   * Project whose scope selects the LLM credential for every turn in the run.
   * When omitted the process-wide default-org credential is used.
   */
  projectId?: string;
  /**
   * Workspace id the conversation of the run works in. Resolved through
   * `WorkspaceRegistry.requireRoot` before anything is created; an unknown
   * workspace fails the start with `404`. Also scopes LLM credentials when
   * given. When omitted but `projectId` names a project with a workspace, that
   * workspace applies.
   */
  workspaceId?: string;
  /**
   * Workspace that selects the LLM credential, when it differs from the
   * workspace the conversation works in (a task run in the folder of its task
   * keeps the scope of the workspace of the task). Used for the credential
   * scope in place of `workspaceId`.
   */
  scopeWorkspaceId?: string;
  /** Tenant id for LLM credential resolution; defaults to the single org. */
  organizationId?: string;
  /**
   * Persisted hierarchy to resolve children, per-node instructions and depth
   * from. When omitted the runtime falls back to the newest hierarchy whose
   * root is `rootAgentId`, and finally to `childAgentIds`/`settings.delegates`.
   */
  hierarchyId?: string;
  label?: string;
  wait?: boolean;
  /**
   * Human check of the person who starts the run, set by the server and never
   * read from a request body; absent when no person starts it.
   */
  approve?: () => Promise<unknown>;
  /** Task the run works on. Such a run takes no limit of steps, tokens or children of the team run, and offers no child agent. */
  taskId?: string;
  /** The run is one block of a workflow: no team, no child, no limit of the team run, and its conversation is never listed. */
  block?: {
    runId: string;
    blockId: string;
    /** The block may make cards on the board; the block's workflow, name, project and folder. */
    makesCards?: {
      workflowId: string;
      name: string;
      projectId?: string;
      workspaceId?: string;
    };
  };
  /** Version of the agent the caller kept; absent is the present one. */
  agentRevision?: number;
  /** Provider and model the caller kept; absent are those of the agent. */
  route?: { provider: string; model: string };
  /** Stops the run. */
  signal?: AbortSignal;
  /** Every piece of the model, as `AgentTurnOptions.onChunk`. */
  onChunk?: LlmChunkHandler;
  /** Id of the durable user message of the first turn, when the flow assigns one (a task that starts with messages waiting). */
  messageId?: string;
  /** Conversation that asked: the new one is its child, never wider than it, and never listed. */
  parentSessionId?: string;
  /** Text of the place of the agent in its team. */
  placeInstructions?: string;
  /** What the run does for its task: work (`work`, the default), review it (`review`, reads only) or answer a question (`answer`, reads only). */
  role?: "work" | "review" | "answer";
  /** Number of the try of the task; absent is the first (`1`). Every call of the run is stored with it. */
  attempt?: number;
}

/**
 * @description What a workflow block that may make cards tells the card tool
 * @interface AgenticCardMaker
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticCardMaker {
  runId: string;
  blockId: string;
  workflowId: string;
  name: string;
  projectId?: string;
  workspaceId?: string;
}

/**
 * @description Input of another turn of a task run.
 * @interface AgenticRunContinueInput
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunContinueInput {
  prompt: string;
  messageId: string;
  source: { kind: "task"; taskId: string };
  /** Number of the try of the task; absent is the first (`1`). Every call of the turn is stored with it. */
  attempt?: number;
}

/**
 * @description Metadata describing one session in an agentic run.
 * @summary `depth` is 0 for the root and increases per delegation hop;
 * `parentSessionId` is `null` on the root session.
 * @interface AgenticSessionMeta
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticSessionMeta {
  sessionId: string;
  parentSessionId: string | null;
  agentId: string;
  label: string;
  depth: number;
}

/**
 * @description Aggregate token usage accumulated across an agentic run.
 * @interface AgenticRunUsage
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * @description A run-view field naming the persisted hierarchy the run resolved
 * its delegation tree from.
 * @summary Absent for runs that used `childAgentIds`/`settings.delegates`
 * instead of a persisted hierarchy.
 * @interface AgenticRunView
 * @category Agentic
 * @memberOf module:harness/core/agentic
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
  /** Last text of the root agent. */
  content?: string;
  /** Task the run works on, when it belongs to one. */
  taskId?: string;
  /** 1 for the start, plus 1 for each `agentic/run-continue`. */
  turn: number;
  /** What the run does for its task: work (`work`, absent reads as it), review it (`review`) or answer a question (`answer`). */
  role?: "work" | "review" | "answer";
}

/**
 * @description One frame delivered on the agentic-run SSE channel.
 * @summary Carries the run and session identity plus the underlying session
 * event type and payload, so the UI can rebuild the transcript and the
 * parent→child delegation tree. `seq` is the per-session event sequence.
 * @interface AgenticRunEventFrame
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunEventFrame {
  runId: string;
  sessionId: string;
  parentSessionId: string | null;
  agentId: string;
  label: string;
  depth: number;
  type: string;
  payload: Record<string, any>;
  seq?: number;
  ts: number;
}

/**
 * @description Optional collaborators and budget defaults for
 * {@link AgenticRunService}.
 * @summary Every collaborator falls back to the registered service of the same
 * name; `hierarchies` is the {@link AgentHierarchyService} used to resolve the
 * persisted delegation tree for a run. Omitted budget values use the service
 * defaults.
 * @interface AgenticRunDependencies
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticRunDependencies {
  llm?: LlmServiceLike;
  bus?: EventBus;
  sessions?: SessionLogService;
  agents?: AgentLoopService;
  tools?: ToolRegistry;
  profiles?: AgentProfileService;
  /** Agent-hierarchy service used to resolve the run's delegation tree. */
  hierarchies?: AgentHierarchyService;
  /** Workspace registry used to validate the workspace a run works in. */
  workspaces?: WorkspaceRegistry;
  selector?: LlmSelector;
  maxDepth?: number;
  maxChildren?: number;
  maxSteps?: number;
  maxTokens?: number;
  /** Output-token limit of one call; the settings value until slice 2 reads the row. */
  maxOutputTokens?: number;
}

/**
 * @description One child agent resolved for delegation during an agentic run.
 * @summary Carries the profile fields the runtime needs to spawn a child turn.
 * When the run uses a persisted hierarchy, `instructions` is the per-node
 * override appended to the persona and `nodeId` names the source hierarchy node;
 * both are absent for children resolved from `childAgentIds` or
 * `settings.delegates`.
 * @interface AgenticChildResolution
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticChildResolution {
  agentId: string;
  name: string;
  role?: string;
  description?: string;
  persona: string;
  model?: string;
  provider?: string;
  tools: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  /** Per-node instruction override from the resolved hierarchy, when present. */
  instructions?: string;
  /** Hierarchy node id this resolution came from, when present. */
  nodeId?: string;
  /** What the agent is when it runs, resolved once at the start of the run. */
  runtime?: AgentRuntime;
}

/**
 * @description A persisted hierarchy resolved for one agentic run.
 * @summary Pairs the expanded {@link ResolvedAgentHierarchy} with an
 * `agentProfileId` index so the runtime can look up any node's children and
 * per-node instructions in O(1) while delegating. `hierarchyId` is echoed into
 * the run view and start event so callers can trace which tree a run used.
 * @interface AgenticHierarchyResolution
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticHierarchyResolution {
  hierarchyId: string;
  resolved: ResolvedAgentHierarchy;
  byAgent: Map<string, ResolvedAgentHierarchyNode>;
}

/**
 * @description Result of one agent turn plus its extracted text content.
 * @summary `content` is the assistant text with any reasoning stripped, ready to
 * append to a transcript or return from a delegated child.
 * @interface AgenticTurnOutcome
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticTurnOutcome {
  turn: AgentTurnResult;
  content: string;
}
