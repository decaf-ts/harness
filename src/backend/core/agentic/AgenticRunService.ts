import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Observable } from "rxjs";
import type { AgentProfileService } from "../studio/AgentProfileService";
import type { AgentHierarchyService } from "../hierarchy/AgentHierarchyService";
import type { ResolvedAgentHierarchyNode } from "../hierarchy/types";
import type { ProjectService } from "../project/ProjectService";
import { ProjectPausedError } from "../project/errors";
import { TaskError } from "../task/errors";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import {
  AgentLoopService,
  type AgentTurnOptions,
  type LlmServiceLike,
} from "../agent/AgentLoopService";
import { withHarnessContext } from "../context";
import { AgenticBudgetExceededError, AgenticCancelledError, AgenticRunError, AgenticRunNotFoundError } from "./errors";
import {
  registerAgenticEventTypes,
  AGENTIC_CANCEL_EVENT,
  AGENTIC_CHILD_END_EVENT,
  AGENTIC_DELEGATE_EVENT,
  AGENTIC_ERROR_EVENT,
  AGENTIC_RUN_CONTINUE_EVENT,
  AGENTIC_RUN_END_EVENT,
  AGENTIC_RUN_START_EVENT,
  AGENTIC_SESSION_EVENT,
  AGENTIC_WARNING_EVENT,
} from "./events";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../events/EventBus";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import type { LlmSelector } from "../llm/LlmSelector";
import type { LlmRequest, LlmResponse } from "../llm/LlmService";
import type { LlmChunkHandler } from "../llm/LlmService";
import type { SessionLogService } from "../session/SessionLogService";
import type { SessionEvent, LlmMessage } from "../../../shared/session/models";
import { usageTokens } from "../../../shared/session/projections/tokens";
import {
  AGENT_DEFAULT_MAX_OUTPUT_TOKENS,
  DEFAULT_AGENTS_SETTINGS,
  agentOutputLimit,
  agentOutputTokensCeiling,
  agentsSettingCeiling,
  type AgentRuntime,
} from "../../../shared/agents";
import {
  SUBAGENT_CHILD_EVENT_TYPE,
  SUBAGENT_DESCRIPTOR_EVENT_TYPE,
} from "../subagent/events";
import {
  SUBAGENT_DESCRIPTOR_VERSION,
  type SubagentDescriptor,
} from "../subagent/types";
import type { ToolRegistry } from "../tools/ToolRegistry";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import type { LlmUsage } from "../llm/LlmService";
import {
  AgentDelegateTool,
  type AgenticDelegateOutcome,
} from "./AgentDelegateTool";
import type {
  AgenticCardMaker,
  AgenticChildResolution,
  AgenticHierarchyResolution,
  AgenticRunBudget,
  AgenticRunBudgetInput,
  AgenticRunContinueInput,
  AgenticRunDependencies,
  AgenticRunEventFrame,
  AgenticRunRequest,
  AgenticRunStatus,
  AgenticRunUsage,
  AgenticRunView,
  AgenticSessionMeta,
} from "./types";

const DEFAULT_BUDGET: AgenticRunBudget = {
  maxDepth: DEFAULT_AGENTS_SETTINGS.maxDepth,
  maxChildren: DEFAULT_AGENTS_SETTINGS.maxChildren,
  maxSteps: DEFAULT_AGENTS_SETTINGS.maxSteps,
  maxTokens: DEFAULT_AGENTS_SETTINGS.maxTokens,
  maxOutputTokensPerCall: DEFAULT_AGENTS_SETTINGS.maxOutputTokens,
};

const HARD_MAX_DEPTH = agentsSettingCeiling("maxDepth");
const HARD_MAX_CHILDREN = agentsSettingCeiling("maxChildren");
const HARD_MAX_STEPS = agentsSettingCeiling("maxSteps");
const HARD_MAX_TOKENS = agentsSettingCeiling("maxTokens");

const MAX_PROMPT_CHARS = 20_000;
/** Limit of the request of a task run; a card, a review or a finding may be long. */
export const MAX_TASK_PROMPT_CHARS = 400_000;

function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") {
    throw new AgenticRunError(`${field} must be a string`, "INVALID_REQUEST");
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new AgenticRunError(`${field} must be a non-empty string`, "INVALID_REQUEST");
  }
  if (trimmed.length > max) {
    throw new AgenticRunError(
      `${field} must be at most ${max} characters`,
      "INVALID_REQUEST"
    );
  }
  return trimmed;
}

function positiveInt(value: unknown, fallback: number, hardMax: number): number {
  if (value === undefined || value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new AgenticRunError("budget values must be positive integers", "INVALID_REQUEST");
  }
  return Math.min(parsed, hardMax);
}

/** Number of the try of a task run; absent stays absent (the first try). */
function optionalAttempt(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new AgenticRunError("attempt must be a positive integer", "INVALID_REQUEST");
  }
  return parsed;
}

function budgetFrom(input: AgenticRunBudgetInput | undefined): AgenticRunBudget {
  const raw = input ?? {};
  return {
    maxDepth: positiveInt(raw.maxDepth, DEFAULT_BUDGET.maxDepth, HARD_MAX_DEPTH),
    maxChildren: positiveInt(raw.maxChildren, DEFAULT_BUDGET.maxChildren, HARD_MAX_CHILDREN),
    maxSteps: positiveInt(raw.maxSteps, DEFAULT_BUDGET.maxSteps, HARD_MAX_STEPS),
    maxTokens: positiveInt(raw.maxTokens, DEFAULT_BUDGET.maxTokens, HARD_MAX_TOKENS),
    maxOutputTokensPerCall: positiveInt(
      raw.maxOutputTokensPerCall,
      DEFAULT_BUDGET.maxOutputTokensPerCall,
      agentOutputTokensCeiling()
    ),
  };
}

function zeroUsage(): AgenticRunUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

/**
 * @description The tokens of one answer, against the token limit of a run
 * @param {LlmUsage} [usage] - what the provider reported.
 * @return {number} its total; without one, the four kinds added, as the cached tokens are not in the input.
 */
function usageTotal(usage: LlmUsage | undefined): number {
  if (!usage) return 0;
  if (typeof usage.totalTokens === "number") return usage.totalTokens;
  return usageTokens({ ...usage, inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 });
}

function addUsage(target: AgenticRunUsage, usage: LlmUsage | undefined): void {
  if (!usage) return;
  target.inputTokens += usage.inputTokens ?? 0;
  target.outputTokens += usage.outputTokens ?? 0;
  target.totalTokens += usageTotal(usage);
}

function messageText(value: LlmResponse["message"]["content"]): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .filter(
      (block): block is { type?: string; text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("");
}

function turnText(response: LlmResponse | undefined): string {
  return response ? messageText(response.message.content) : "";
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function settingsDelegates(settings: Record<string, any> | undefined): string[] {
  if (!settings || typeof settings !== "object") return [];
  const raw = settings.delegates ?? settings.children ?? settings.team;
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  for (const entry of raw) {
    const candidate =
      typeof entry === "string"
        ? entry
        : entry && typeof entry === "object"
          ? optionalText((entry as Record<string, unknown>).agentId) ??
            optionalText((entry as Record<string, unknown>).id) ??
            optionalText((entry as Record<string, unknown>).value)
          : undefined;
    if (candidate && !ids.includes(candidate)) ids.push(candidate);
  }
  return ids;
}

function toChildResolution(
  runtime: AgentRuntime,
  instructions?: string,
  nodeId?: string
): AgenticChildResolution {
  return {
    agentId: runtime.agentId,
    name: runtime.name ?? runtime.agentId,
    ...(runtime.role ? { role: runtime.role } : {}),
    ...(runtime.description ? { description: runtime.description } : {}),
    persona: runtime.persona ?? "",
    model: runtime.route.model || undefined,
    provider: runtime.route.provider || undefined,
    tools: [...runtime.tools],
    ...(runtime.memory ? { memory: runtime.memory } : {}),
    ...(runtime.handoff ? { handoff: runtime.handoff } : {}),
    ...(runtime.settings ? { settings: runtime.settings } : {}),
    ...(instructions !== undefined ? { instructions } : {}),
    ...(nodeId !== undefined ? { nodeId } : {}),
    runtime,
  };
}

function composeSystemPrompt(
  profile: Pick<AgenticChildResolution, "agentId" | "name" | "role" | "description">,
  children: readonly AgenticChildResolution[],
  toolName?: string
): string {
  if (children.length === 0 || !toolName) return "";
  return [
    `You are the orchestrator "${profile.name ?? profile.agentId}".`,
    `You can distribute work to the following child agents by calling the "${toolName}" tool:`,
    ...children.map(
      (child) =>
        `- ${child.agentId}: ${child.name}${
          child.role ? ` [${child.role}]` : ""
        }${child.description ? ` - ${child.description}` : ""}`
    ),
    "Delegate only work that matches a child's role; answer directly otherwise. Combine the child results into your final reply.",
  ].join("\n");
}

interface RunState {
  runId: string;
  rootSessionId: string;
  rootAgentId: string;
  rootRuntime: AgentRuntime;
  runtimes: Map<string, AgentRuntime>;
  requestedOutputCap?: number;
  prompt: string;
  /** Turn input of a continuation: content, message id and durable message. */
  turnInput?: {
    content: string;
    id: string;
    message: LlmMessage;
  };
  /** Task the run works on, when it belongs to one. */
  taskId?: string;
  /** Number of the try of its task; absent is the first (`1`). */
  attempt?: number;
  /** Workflow run and block the run executes, when it is one block of a workflow. */
  block?: {
    runId: string;
    blockId: string;
    makesCards?: {
      workflowId: string;
      name: string;
      projectId?: string;
      workspaceId?: string;
    };
  };
  /** Listener of the model's pieces, when the caller asked for them. */
  onChunk?: LlmChunkHandler;
  /** Detaches the caller's signal from the run's controller. */
  detachSignal?: () => void;
  /** What the run does for its task: work (`work`, absent reads as it), review it (`review`) or answer a question (`answer`). */
  role?: "work" | "review" | "answer";
  /** 1 for the start, plus 1 for each `agentic/run-continue`. */
  turn: number;
  /** Last text of the root agent. */
  content?: string;
  /**
   * Credential scope shared by the root turn and every delegated turn, copied
   * from the start request so the whole run resolves against one
   * project/workspace/organization. Absent for a run that requested no scope.
   */
  credentialScope?: {
    organizationId?: string;
    projectId?: string;
    workspaceId?: string;
  };
  budget: AgenticRunBudget;
  status: AgenticRunStatus;
  usage: AgenticRunUsage;
  sessions: Map<string, AgenticSessionMeta>;
  createdAt: number;
  updatedAt: number;
  controller: AbortController;
  childCount: number;
  toolCounter: number;
  budgetExceeded: boolean;
  error?: string;
  childAgentIds?: string[];
  hierarchy?: AgenticHierarchyResolution;
  baseLlm?: LlmServiceLike;
  completion: Promise<void>;
  resolveCompletion: () => void;
}

interface LoadedRun {
  view: AgenticRunView;
  sessions: AgenticSessionMeta[];
  events: Array<{ event: SessionEvent; meta: AgenticSessionMeta }>;
}

function frameOf(
  runId: string,
  event: SessionEvent,
  meta: AgenticSessionMeta
): AgenticRunEventFrame {
  return {
    runId,
    sessionId: event.sessionId,
    parentSessionId: meta.parentSessionId,
    agentId: meta.agentId,
    label: meta.label,
    depth: meta.depth,
    type: event.type,
    payload: event.payload,
    seq: event.seq,
    ts: event.ts,
  };
}

/**
 * @description Wraps a provider so every call is counted against the run's token budget
 * @summary Two children running at the same time may each pass the run's token
 * limit by one call, because each decides with what was spent before its call.
 */
class BudgetedLlm implements LlmServiceLike {
  readonly modelName?: string;

  constructor(
    private readonly base: LlmServiceLike,
    private readonly state: RunState,
    private readonly perCallMax: number
  ) {
    try {
      this.modelName = base.modelName;
    } catch {
      this.modelName = undefined;
    }
  }

  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse> {
    if (this.state.controller.signal.aborted) {
      throw new AgenticCancelledError();
    }
    const remaining = this.state.budget.maxTokens - this.state.usage.totalTokens;
    if (remaining <= 0) {
      this.state.budgetExceeded = true;
      throw new AgenticBudgetExceededError(
        `agentic run "${this.state.runId}" exhausted its ${this.state.budget.maxTokens}-token budget`
      );
    }
    const cap = Math.max(1, Math.min(this.perCallMax, remaining));
    const maxTokens =
      typeof request.maxTokens === "number" && request.maxTokens > 0
        ? Math.min(request.maxTokens, cap)
        : cap;
    const response = await this.base.stream(
      { ...request, maxTokens },
      onChunk,
      ...args
    );
    addUsage(this.state.usage, response.usage);
    return response;
  }
}

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description Orchestrates multi-agent agentic runs.
 * @summary Starts from a root agent profile, resolves the delegation tree (a
 * persisted {@link AgentHierarchy} when one is supplied or found, otherwise
 * `childAgentIds`/`settings.delegates`), spawns one session per agent, drives
 * the turn loop, and records usage, budget, and lifecycle events. When a
 * hierarchy is used the runtime also applies its depth ceiling and forwards each
 * node's per-node `instructions` as an `Instructions:` section of the child's
 * system prompt.
 * @class AgenticRunService
 * @extends Service
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
@service("harness-agentic-runs")
export class AgenticRunService extends Service {
  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  @service("harness-agents")
  protected injectedAgents!: AgentLoopService;

  @service("harness-tools")
  protected injectedTools!: ToolRegistry;

  @service("harness-agent-profiles")
  protected injectedProfiles!: AgentProfileService;

  @service("harness-agent-hierarchies")
  protected injectedHierarchies!: AgentHierarchyService;

  @service("harness-workspace-registry")
  protected injectedWorkspaces!: WorkspaceRegistry;

  @service("harness-llm")
  protected injectedSelector!: LlmSelector;

  private busRef?: EventBus;
  private sessionsRef?: SessionLogService;
  private agentsRef?: AgentLoopService;
  private toolsRef?: ToolRegistry;
  private profilesRef?: AgentProfileService;
  private hierarchiesRef?: AgentHierarchyService;
  private workspacesRef?: WorkspaceRegistry;
  private selectorRef?: LlmSelector;
  private llmRef?: LlmServiceLike;
  private defaultsRef: Partial<AgenticRunBudget> = {};
  private readonly active = new Map<string, RunState>();
  private readonly continuing = new Set<string>();
  private readonly endListeners = new Set<(view: AgenticRunView) => void>();

  constructor() {
    super();
    registerAgenticEventTypes();
  }

  /**
   * @description Store collaborator overrides and budget defaults.
   * @summary Any collaborator supplied here replaces the service that would
   * otherwise be resolved by name; `hierarchies` is what enables persisted
   * hierarchy resolution for `start`. Budget values are clamped to the hard
   * limits and merged over the built-in defaults.
   * @param {AgenticRunDependencies} [deps] - collaborator and budget overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Function} a no-op disposer kept for service-lifecycle symmetry.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  initialize(
    deps: AgenticRunDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (deps.bus) this.busRef = deps.bus;
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.agents) this.agentsRef = deps.agents;
    if (deps.tools) this.toolsRef = deps.tools;
    if (deps.profiles) this.profilesRef = deps.profiles;
    if (deps.hierarchies) this.hierarchiesRef = deps.hierarchies;
    if (deps.workspaces) this.workspacesRef = deps.workspaces;
    if (deps.selector) this.selectorRef = deps.selector;
    if (deps.llm) this.llmRef = deps.llm;
    if (deps.maxDepth !== undefined) {
      this.defaultsRef.maxDepth = positiveInt(deps.maxDepth, DEFAULT_BUDGET.maxDepth, HARD_MAX_DEPTH);
    }
    if (deps.maxChildren !== undefined) {
      this.defaultsRef.maxChildren = positiveInt(deps.maxChildren, DEFAULT_BUDGET.maxChildren, HARD_MAX_CHILDREN);
    }
    if (deps.maxSteps !== undefined) {
      this.defaultsRef.maxSteps = positiveInt(deps.maxSteps, DEFAULT_BUDGET.maxSteps, HARD_MAX_STEPS);
    }
    if (deps.maxTokens !== undefined) {
      this.defaultsRef.maxTokens = positiveInt(deps.maxTokens, DEFAULT_BUDGET.maxTokens, HARD_MAX_TOKENS);
    }
    if (deps.maxOutputTokens !== undefined) {
      this.defaultsRef.maxOutputTokensPerCall = positiveInt(
        deps.maxOutputTokens,
        AGENT_DEFAULT_MAX_OUTPUT_TOKENS,
        agentOutputTokensCeiling()
      );
    }
    log.info("Initialized agentic Studio run service", {
      defaults: this.defaultsRef,
      llmInjected: !!this.llmRef,
    });
    return () => undefined;
  }

  private get bus(): EventBus {
    return this.busRef ?? this.injectedBus;
  }

  private get sessions(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  private get agents(): AgentLoopService {
    return this.agentsRef ?? this.injectedAgents;
  }

  private get tools(): ToolRegistry {
    return this.toolsRef ?? this.injectedTools;
  }

  private get profiles(): AgentProfileService {
    return this.profilesRef ?? this.injectedProfiles;
  }

  private get hierarchies(): AgentHierarchyService | undefined {
    return this.hierarchiesRef ?? this.injectedHierarchies;
  }

  private get workspaces(): WorkspaceRegistry {
    return this.workspacesRef ?? this.injectedWorkspaces;
  }

  private get selector(): LlmSelector {
    return this.selectorRef ?? this.injectedSelector;
  }

  private budget(input?: AgenticRunBudgetInput): AgenticRunBudget {
    const merged: AgenticRunBudgetInput = { ...this.defaultsRef, ...(input ?? {}) };
    return budgetFrom(merged);
  }

  /**
   * @description Resolve and validate the workspace a run works in
   * @summary Prefers an explicit `workspaceId`; otherwise asks the project
   * service for the workspace of `projectId` when the project has one. A
   * resolved workspace is validated with `WorkspaceRegistry.requireRoot` before
   * anything is created, so an unknown workspace fails with `404`. A project
   * that does not exist leaves the run without a workspace; any other project
   * lookup failure propagates.
   * @param {AgenticRunRequest} request - the run start request.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string | undefined>} the validated workspace id, if any.
   * @private
   */
  private async workspaceIdFor(
    request: AgenticRunRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const asked = optionalText(request?.workspaceId);
    if (asked) {
      await this.workspaces.requireRoot(asked);
      return asked;
    }
    const projectId = optionalText(request?.projectId);
    if (!projectId) return undefined;
    let workspaceId: string | undefined;
    try {
      const projects = Service.get<ProjectService>("harness-projects");
      const project = await projects.get(projectId, ...args);
      workspaceId = optionalText(project?.workspaceId);
    } catch (error: unknown) {
      if (error instanceof TaskError && error.code === 404) return undefined;
      throw error;
    }
    if (!workspaceId) return undefined;
    await this.workspaces.requireRoot(workspaceId);
    return workspaceId;
  }

  /**
   * @description Start an agentic run from a root agent.
   * @summary Resolves the delegation tree first: an explicit `hierarchyId` is
   * resolved and must be rooted at `rootAgentId`; otherwise the newest hierarchy
   * rooted at `rootAgentId` is used, and only when neither exists does the
   * runtime fall back to `childAgentIds`/`settings.delegates`. A resolved
   * hierarchy also caps `budget.maxDepth` with the tree's `maxDepth`, sets the
   * run's `hierarchyId`, and supplies per-node `instructions`. A
   * `workspaceId` on the request is resolved through
   * `WorkspaceRegistry.requireRoot` before any conversation is created, and the
   * conversation of the run stores it; when only `projectId` is given, the
   * project's workspace applies if the project has one. A
   * `projectId`/`scopeWorkspaceId`/`organizationId` on the request is captured
   * once as the run's credential scope (`scopeWorkspaceId` in place of
   * `workspaceId`) and handed to the root turn and every delegated turn, and
   * kept in the `agentic/run-start` event so a continuation reads it from
   * there, so all requests in the run resolve the provider credential
   * against the same project → workspace → organization chain; omitting the
   * scope leaves the process-wide default-org credential in effect. The root
   * session and start event are written before execution; with `wait` the call
   * returns after the run finishes, otherwise it returns immediately with a
   * running view. A `block` request (`{ runId, blockId }` of a workflow block)
   * runs like a task: no hierarchy, no child agents, the wider task prompt
   * limit, the conversation stores the block as `origin: "agentic"`, the start
   * event carries the same `block` for correlation, and the run follows the
   * request's `agentRevision` (when given), `route` and `signal`, forwarding
   * `onChunk` to the root turn.
   * @param {AgenticRunRequest} request - the root agent, prompt, budget, and
   * optional hierarchy id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticRunView>} the run view (running, or terminal when
   * `wait` was set).
   * @throws {AgenticRunError} `INVALID_REQUEST` when the resolved hierarchy is
   * rooted at a different agent, or when the root agent profile has an empty
   * model and so cannot start a run (HTTP 400).
   * @throws {HarnessError} `404` when the requested workspace does not exist.
   * @throws {AgentProfileNotFoundError} when the root agent profile is missing.
   * @throws {ProjectPausedError} (409) when a run without a task, parent or
   * block names a project or workspace whose project is paused or archived.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  async start(
    request: AgenticRunRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticRunView> {
    const { log } = (await this.logCtx(args, "start", true)).for(this.start);
    const rootAgentId = requiredText(request?.rootAgentId, "rootAgentId", 200);
    const taskId = optionalText(request?.taskId);
    const attempt = optionalAttempt(request?.attempt);
    const block = request?.block
      ? {
          runId: requiredText(request.block.runId, "block.runId", 200),
          blockId: requiredText(request.block.blockId, "block.blockId", 200),
          ...(request.block.makesCards
            ? {
                makesCards: {
                  workflowId: requiredText(
                    request.block.makesCards.workflowId,
                    "block.makesCards.workflowId",
                    120
                  ),
                  name: requiredText(
                    request.block.makesCards.name,
                    "block.makesCards.name",
                    300
                  ),
                  ...(optionalText(request.block.makesCards.projectId)
                    ? { projectId: optionalText(request.block.makesCards.projectId) }
                    : {}),
                  ...(optionalText(request.block.makesCards.workspaceId)
                    ? {
                        workspaceId: optionalText(
                          request.block.makesCards.workspaceId
                        ),
                      }
                    : {}),
                },
              }
            : {}),
        }
      : undefined;
    if (request?.signal?.aborted) {
      throw new AgenticCancelledError("the agentic run was cancelled");
    }
    const startMessageId = optionalText(request?.messageId);
    const prompt = requiredText(
      request?.prompt,
      "prompt",
      taskId || block ? MAX_TASK_PROMPT_CHARS : MAX_PROMPT_CHARS
    );
    const parentSessionId = optionalText(request?.parentSessionId);
    if (!taskId && !parentSessionId && !block) {
      const scopeProjectId = optionalText(request?.projectId);
      const scopeWorkspaceId = optionalText(request?.workspaceId);
      if (scopeProjectId || scopeWorkspaceId) {
        const projects = tryService<Pick<ProjectService, "stopped">>(
          "harness-projects"
        );
        if (projects) {
          const stop = await projects.stopped(
            {
              ...(scopeProjectId ? { projectId: scopeProjectId } : {}),
              ...(scopeWorkspaceId ? { workspaceId: scopeWorkspaceId } : {}),
            },
            ...args
          );
          if (stop) throw new ProjectPausedError(stop);
        }
      }
    }
    const role =
      request?.role === "review"
        ? ("review" as const)
        : request?.role === "work"
          ? ("work" as const)
          : request?.role === "answer"
            ? ("answer" as const)
            : undefined;
    const taskLike = Boolean(taskId || block);
    const hierarchy = taskLike
      ? undefined
      : await this.loadHierarchy(
          request?.hierarchyId,
          rootAgentId,
          ...args
        );
    const budget = this.budget(request?.budget);
    if (hierarchy) {
      const requestedDepth = request?.budget?.maxDepth;
      budget.maxDepth =
        requestedDepth === undefined
          ? Math.min(hierarchy.resolved.maxDepth, HARD_MAX_DEPTH)
          : Math.min(budget.maxDepth, hierarchy.resolved.maxDepth);
    }
    const childAgentIds =
      hierarchy || taskLike
        ? undefined
        : this.normalizeChildIds(request?.childAgentIds, budget.maxChildren);
    const rootNode = hierarchy?.byAgent.get(rootAgentId);
    const place = taskId || block
      ? request?.placeInstructions
      : rootNode?.instructions;
    const route = request?.route
      ? {
          provider: requiredText(request.route.provider, "route.provider", 200),
          model: requiredText(request.route.model, "route.model", 200),
        }
      : undefined;
    const resolvedRuntime =
      request?.agentRevision !== undefined
        ? await this.profiles.runtimeOf(
            rootAgentId,
            request.agentRevision,
            place,
            ...args
          )
        : await this.profiles.runtimeForRun(rootAgentId, place, ...args);
    const rootRuntime = route
      ? { ...resolvedRuntime, route }
      : resolvedRuntime;
    if (request.approve) {
      await Service.get<PermissionPresetService>(
        "harness-permissions"
      ).approveAgentStart(rootRuntime.approvalMode, request.approve);
    }
    const requestedOutputCap =
      request?.budget?.maxOutputTokensPerCall !== undefined
        ? budget.maxOutputTokensPerCall
        : undefined;
    const workspaceId = await this.workspaceIdFor(request, ...args);
    const runId = `agentic-${randomUUID()}`;
    const rootSessionId = runId;
    const label =
      optionalText(request?.label) ?? rootRuntime.name ?? rootAgentId;
    const now = Date.now();
    const scopeWorkspaceId = request?.scopeWorkspaceId ?? request?.workspaceId;
    const credentialScope =
      request?.organizationId || request?.projectId || scopeWorkspaceId
        ? {
            ...(request.organizationId
              ? { organizationId: request.organizationId }
              : {}),
            ...(request.projectId ? { projectId: request.projectId } : {}),
            ...(scopeWorkspaceId ? { workspaceId: scopeWorkspaceId } : {}),
          }
        : undefined;
    const rootMeta: AgenticSessionMeta = {
      sessionId: rootSessionId,
      parentSessionId: null,
      agentId: rootAgentId,
      label,
      depth: 0,
    };

    await this.sessions.createSession(
      {
        sessionId: rootSessionId,
        title: label,
        model: rootRuntime.route.model ?? "",
        provider: rootRuntime.route.provider || undefined,
        agentProfileId: rootAgentId,
        ...(rootRuntime.revision !== undefined
          ? { agentRevision: rootRuntime.revision }
          : {}),
        status: "active",
        ...(workspaceId ? { workspaceId } : {}),
        ...(taskId || block
          ? {
              origin: "agentic",
              ...(taskId ? { taskId } : {}),
              ...(parentSessionId ? { parentSessionId } : {}),
            }
          : {}),
      },
      ...args
    );

    let resolveCompletion!: () => void;
    const completion = new Promise<void>((resolve) => {
      resolveCompletion = resolve;
    });
    const state: RunState = {
      runId,
      rootSessionId,
      rootAgentId,
      rootRuntime,
      runtimes: new Map([[rootAgentId, rootRuntime]]),
      requestedOutputCap,
      prompt,
      ...(taskId && startMessageId
        ? {
            turnInput: {
              content: prompt,
              id: startMessageId,
              message: {
                id: startMessageId,
                role: "user",
                content: prompt,
              },
            },
          }
        : {}),
      ...(taskId ? { taskId } : {}),
      ...(attempt ? { attempt } : {}),
      ...(block ? { block } : {}),
      ...(request?.onChunk ? { onChunk: request.onChunk } : {}),
      ...(role ? { role } : {}),
      turn: 1,
      credentialScope,
      budget,
      status: "running",
      usage: zeroUsage(),
      sessions: new Map([[rootSessionId, rootMeta]]),
      createdAt: now,
      updatedAt: now,
      controller: new AbortController(),
      childCount: 0,
      toolCounter: 0,
      budgetExceeded: false,
      childAgentIds,
      hierarchy,
      completion,
      resolveCompletion,
    };
    this.active.set(runId, state);
    if (request?.signal) {
      const signal = request.signal;
      const abort = () => {
        state.controller.abort(new AgenticCancelledError("the agentic run was cancelled"));
      };
      if (signal.aborted) {
        abort();
      } else {
        signal.addEventListener("abort", abort, { once: true });
        state.detachSignal = () => signal.removeEventListener("abort", abort);
      }
    }

    if (role === "review" || role === "answer") {
      await Service.get<PermissionPresetService>(
        "harness-permissions"
      ).select(rootSessionId, "read-only", ...args);
    }

    try {
      await this.sessions.append(
        rootSessionId,
        AGENTIC_RUN_START_EVENT,
        {
          runId,
          rootSessionId,
          rootAgentId,
          prompt,
          budget,
          ...(hierarchy
            ? { hierarchyId: hierarchy.hierarchyId, hierarchyName: hierarchy.resolved.name }
            : {}),
          ...(taskId ? { taskId } : {}),
          ...(block ? { block } : {}),
          ...(role ? { role } : {}),
          ...(credentialScope ? { credentialScope } : {}),
          session: rootMeta,
          startedAt: now,
        },
        ...args
      );
    } catch (error: unknown) {
      this.active.delete(runId);
      state.detachSignal?.();
      throw error;
    }
    log.info(`Started agentic run "${runId}"`, {
      rootAgentId,
      budget,
    });

    const execution = this.execute(state, ...args);
    if (request?.wait) {
      await execution;
      return this.viewOfState(state);
    }
    void execution.catch((error: unknown) => {
      log.error(`Agentic run "${runId}" crashed`, error);
    });
    return this.viewOfState(state);
  }

  /**
   * @description The workflow block of a conversation that may make cards
   * @summary Answers while a run of a block with `makesCards` is at work in that
   * conversation; otherwise answers nothing.
   * @param {string} sessionId - conversation id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {AgenticCardMaker | undefined} the run, block and workflow that make cards.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  cardMaker(
    sessionId: string,
    ..._args: MaybeContextualArg<any>
  ): AgenticCardMaker | undefined {
    if (typeof sessionId !== "string" || !sessionId.trim().length) {
      return undefined;
    }
    for (const state of this.active.values()) {
      const makes = state.block?.makesCards;
      if (!makes || state.rootSessionId !== sessionId) continue;
      return {
        runId: state.block!.runId,
        blockId: state.block!.blockId,
        workflowId: makes.workflowId,
        name: makes.name,
        ...(makes.projectId ? { projectId: makes.projectId } : {}),
        ...(makes.workspaceId ? { workspaceId: makes.workspaceId } : {}),
      };
    }
    return undefined;
  }

  /**
   * @description Another turn in the conversation of a run of a task that ended or was cut
   * @summary One continuation of a run at a time: the active map and the set of runs being
   * continued are tested and the id enters the set before the first await. A run that is
   * active or in the set is `BUSY` (409); a run without a task in its start event is
   * `INVALID_REQUEST`. The state is rebuilt from the conversation and its agent with
   * `runtimeOfSession`, the durable `agentic/run-continue` event is appended, and the turn
   * runs as `start` without `wait`. A message id already in the log runs nothing and answers
   * the present view. The credential scope is read from the `agentic/run-start`
   * event (the one `start` kept), so a continuation keeps the scope the run began
   * with.
   * @param {string} runId - the run id.
   * @param {AgenticRunContinueInput} input - prompt, message id and source of the turn.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticRunView>} the running (or present) run view.
   * @throws {AgenticRunError} `BUSY` when the run is active or being continued, or
   * `INVALID_REQUEST` when the run has no task or the input is malformed.
   * @throws {AgenticRunNotFoundError} when the run id is unknown.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  async continueRun(
    runId: string,
    input: AgenticRunContinueInput,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticRunView> {
    const id = requiredText(runId, "runId", 200);
    if (this.active.has(id) || this.continuing.has(id)) {
      throw new AgenticRunError(`Agentic run "${id}" is busy`, "BUSY");
    }
    this.continuing.add(id);
    try {
      const prompt = requiredText(input?.prompt, "prompt", MAX_TASK_PROMPT_CHARS);
      const messageId = requiredText(input?.messageId, "messageId", 120);
      const attempt = optionalAttempt(input?.attempt);
      const source = input?.source;
      if (
        !source ||
        source.kind !== "task" ||
        typeof source.taskId !== "string" ||
        !source.taskId.trim()
      ) {
        throw new AgenticRunError(
          "A continuation must name the task that asked for it",
          "INVALID_REQUEST"
        );
      }
      if (await this.hasStoredMessage(id, messageId, ...args)) {
        return await this.get(id, ...args);
      }
      let history: SessionEvent[];
      try {
        history = await this.sessions.history(id, ...args);
      } catch (error: unknown) {
        if (error instanceof SessionNotFoundError) {
          throw new AgenticRunNotFoundError(`Agentic run "${id}" was not found`);
        }
        throw error;
      }
      const start = history.find(
        (event) => event.type === AGENTIC_RUN_START_EVENT
      );
      if (!start) {
        throw new AgenticRunNotFoundError(`Agentic run "${id}" was not found`);
      }
      const startTaskId = optionalText(start.payload?.taskId);
      if (!startTaskId) {
        throw new AgenticRunError(
          `Agentic run "${id}" does not belong to a task`,
          "INVALID_REQUEST"
        );
      }
      const taskId = source.taskId;
      let session = await this.sessions.getSession(id, ...args);
      if (session.taskId !== taskId) {
        session = await this.sessions.updateSession(
          id,
          { taskId },
          ...args
        );
      }
      const rootRuntime = await this.profiles.runtimeOfSession(session, ...args);
      const now = Date.now();
      await this.sessions.append(
        id,
        AGENTIC_RUN_CONTINUE_EVENT,
        { runId: id, taskId, startedAt: now },
        ...args
      );
      const continues =
        history.filter((event) => event.type === AGENTIC_RUN_CONTINUE_EVENT)
          .length + 1;
      const rootAgentId =
        optionalText(session.agentProfileId) ??
        optionalText(start.payload?.rootAgentId) ??
        rootRuntime.agentId;
      const rootMeta =
        this.sessionMetaOf(start.payload?.session) ?? {
          sessionId: id,
          parentSessionId: null,
          agentId: rootAgentId,
          label: optionalText(session.title) ?? rootRuntime.name ?? rootAgentId,
          depth: 0,
        };
      const lastEnd = [...history]
        .reverse()
        .find((event) => event.type === AGENTIC_RUN_END_EVENT);
      const usage = lastEnd?.payload?.usage
        ? {
            inputTokens: Number(lastEnd.payload.usage.inputTokens ?? 0),
            outputTokens: Number(lastEnd.payload.usage.outputTokens ?? 0),
            totalTokens: Number(lastEnd.payload.usage.totalTokens ?? 0),
          }
        : this.usageFromEvents(history);
      const budget = lastEnd?.payload?.budget
        ? { ...DEFAULT_BUDGET, ...lastEnd.payload.budget }
        : { ...DEFAULT_BUDGET };
      const storedScope = start.payload?.credentialScope as
        | {
            organizationId?: string;
            projectId?: string;
            workspaceId?: string;
          }
        | undefined;
      const credentialScope =
        storedScope ??
        (session.projectId || session.workspaceId
          ? {
              ...(session.projectId ? { projectId: session.projectId } : {}),
              ...(session.workspaceId ? { workspaceId: session.workspaceId } : {}),
            }
          : undefined);
      const previousContent = optionalText(lastEnd?.payload?.content);
      const role =
        start.payload?.role === "review"
          ? ("review" as const)
          : start.payload?.role === "work"
            ? ("work" as const)
            : start.payload?.role === "answer"
              ? ("answer" as const)
              : undefined;
      let resolveCompletion!: () => void;
      const completion = new Promise<void>((resolve) => {
        resolveCompletion = resolve;
      });
      const state: RunState = {
        runId: id,
        rootSessionId: id,
        rootAgentId,
        rootRuntime,
        runtimes: new Map([[rootAgentId, rootRuntime]]),
        prompt,
        turnInput: {
          content: prompt,
          id: messageId,
          message: {
            id: messageId,
            role: "user",
            content: prompt,
            source,
          },
        },
        taskId,
        ...(attempt ? { attempt } : {}),
        ...(role ? { role } : {}),
        turn: 1 + continues,
        ...(previousContent !== undefined ? { content: previousContent } : {}),
        credentialScope,
        budget,
        status: "running",
        usage,
        sessions: new Map([[id, rootMeta]]),
        createdAt: Number(start.payload?.startedAt ?? start.ts),
        updatedAt: now,
        controller: new AbortController(),
        childCount: 0,
        toolCounter: 0,
        budgetExceeded: false,
        completion,
        resolveCompletion,
      };
      this.active.set(id, state);
      this.continuing.delete(id);
      const execution = this.execute(state, ...args);
      const { log } = (await this.logCtx(args, "continueRun", true)).for(
        this.continueRun
      );
      log.info(`Continued agentic run "${id}"`, { taskId, turn: state.turn });
      void execution.catch((error: unknown) => {
        log.error(`Agentic run "${id}" crashed`, error);
      });
      return this.viewOfState(state);
    } catch (error: unknown) {
      this.continuing.delete(id);
      throw error;
    }
  }

  /**
   * @description Listen to the end of every run
   * @summary Called at the end of `finish` for every run, after the active run left the map.
   * @param {function(AgenticRunView): void} listener - called with the finished view.
   * @returns {function(): void} stops listening.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  onRunEnd(listener: (view: AgenticRunView) => void): () => void {
    this.endListeners.add(listener);
    return () => {
      this.endListeners.delete(listener);
    };
  }

  private async hasStoredMessage(
    sessionId: string,
    messageId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    try {
      const events = await this.sessions.history(sessionId, ...args);
      return events.some(
        (event) =>
          event.type === "user/message" && event.payload?.id === messageId
      );
    } catch {
      return false;
    }
  }

  /**
   * @description Read the current view of an agentic run.
   * @summary Returns the in-memory view for an active run, otherwise reloads the
   * persisted sessions and events for a finished run.
   * @param {string} runId - the run id returned by {@link AgenticRunService#start}.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticRunView>} the run view with status, usage, budget,
   * and session metadata.
   * @throws {AgenticRunNotFoundError} when the run id is unknown.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  async get(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticRunView> {
    const id = requiredText(runId, "runId", 200);
    const active = this.active.get(id);
    if (active) return this.viewOfState(active);
    const loaded = await this.loadRun(id, ...args);
    return loaded.view;
  }

  /**
   * @description Wait for an agentic run to end and answer its final view.
   * @summary A live run resolves when its execution finishes or is cancelled; a
   * run that already ended (or was never live in this process) answers its
   * persisted view.
   * @param {string} runId - the run id returned by {@link AgenticRunService#start}.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticRunView>} the ended run view.
   * @throws {AgenticRunNotFoundError} when the run id is unknown.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  async waitForRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticRunView> {
    const id = requiredText(runId, "runId", 200);
    const active = this.active.get(id);
    if (active) await active.completion;
    return this.get(id, ...args);
  }

  /**
   * @description Cancel a running agentic run.
   * @summary Aborts the run's controller and records an `agentic/cancel` event.
   * Cancelling an unknown or already-finished run is a no-op that reports
   * `cancelled: false`.
   * @param {string} runId - the run id to cancel.
   * @param {string} [reason] - optional human-readable cancellation reason.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<{runId: string, cancelled: boolean}>} whether a run was
   * actively cancelled.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  async cancel(
    runId: string,
    reason?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ runId: string; cancelled: boolean }> {
    const id = requiredText(runId, "runId", 200);
    const state = this.active.get(id);
    if (!state) return { runId: id, cancelled: false };
    const detail = optionalText(reason) ?? "cancelled by the studio control surface";
    state.status = "cancelled";
    state.updatedAt = Date.now();
    state.controller.abort(new AgenticCancelledError(detail));
    try {
      await this.sessions.append(
        state.rootSessionId,
        AGENTIC_CANCEL_EVENT,
        { runId: id, reason: detail },
        ...args
      );
    } catch {
      // The abort already stopped the run; a failed audit append must not hide it.
    }
    return { runId: id, cancelled: true };
  }

  /**
   * @description Stream a run's transcript and lifecycle events as SSE frames.
   * @summary Replays persisted events for a finished run and follows live events
   * from the event bus for an active one. Every frame carries the run/session
   * identity needed to rebuild the delegation tree; the stream completes on the
   * terminal `agentic/run-end` event.
   * @param {string} runId - the run id to stream.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Observable<AgenticRunEventFrame>} a hot observable of event frames.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  stream(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Observable<AgenticRunEventFrame> {
    return this.streamFrom(runId, undefined, ...args);
  }

  /**
   * @description Follow the live events of an agentic run from now on
   * @summary Subscribes to the session events of the run first and seeds its conversations from
   * the active run, or from the log when it has finished, so no event is missed. Each event of the
   * root or of a child conversation is emitted once as a frame; a delegation event adds the child
   * that begins later, so its conversation is followed too. `streamFrom` composes the replay with
   * this, and the updates source of the server follows a run through it. The stream completes on
   * `agentic/run-end`.
   * @param {string} runId - the run id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Observable<AgenticRunEventFrame>} the live frames of the run.
   * @throws {AgenticRunError} when the run id is empty.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  liveRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Observable<AgenticRunEventFrame> {
    const id = requiredText(runId, "runId", 200);
    return new Observable<AgenticRunEventFrame>((subscriber) => {
      const meta = new Map<string, AgenticSessionMeta>();
      const buffered: SessionEvent[] = [];
      let ready = false;
      let closed = false;
      let completed = false;

      const finish = () => {
        if (completed) return;
        completed = true;
        subscriber.complete();
      };

      const send = (event: SessionEvent, info: AgenticSessionMeta) => {
        if (closed || completed) return;
        subscriber.next(frameOf(id, event, info));
        if (event.type === AGENTIC_RUN_END_EVENT) finish();
      };

      const handle = (event: SessionEvent) => {
        if (closed || completed) return;
        if (!ready) {
          buffered.push(event);
          return;
        }
        const info = meta.get(event.sessionId);
        if (!info) return;
        send(event, info);
        if (event.type !== AGENTIC_DELEGATE_EVENT) return;
        const childSessionId = optionalText(event.payload?.childSessionId);
        if (!childSessionId || meta.has(childSessionId)) return;
        meta.set(childSessionId, {
          sessionId: childSessionId,
          parentSessionId: event.sessionId,
          agentId: optionalText(event.payload?.agentId) ?? "unknown",
          label: optionalText(event.payload?.label) ?? childSessionId,
          depth: Number.isFinite(event.payload?.depth)
            ? Number(event.payload.depth)
            : info.depth + 1,
        });
      };

      const active = this.active.get(id);
      if (active) {
        for (const info of active.sessions.values()) meta.set(info.sessionId, info);
        ready = true;
      }
      const live = this.bus
        .observable<SessionEvent>(SESSION_EVENT_CHANNEL, ...args)
        .subscribe({
          next: (event) => handle(event),
          error: (error: unknown) => subscriber.error(error),
        });
      if (!active) {
        void this.loadRun(id, ...args)
          .then((loaded) => {
            if (closed) return;
            for (const info of loaded.sessions) meta.set(info.sessionId, info);
            ready = true;
            const waiting = buffered.splice(0);
            for (const event of waiting) handle(event);
          })
          .catch((error: unknown) => {
            if (!closed) subscriber.error(error);
          });
      }

      return () => {
        closed = true;
        live.unsubscribe();
      };
    });
  }

  /**
   * @description Stream a run's transcript from an exclusive event order
   * @summary Same frames as {@link AgenticRunService#stream}, with the present
   * state frame first and only persisted or live events whose `seq` is greater
   * than `after`; a reopening page does not receive the history it already has.
   * The live frames come from {@link AgenticRunService#liveRun}, subscribed
   * before the replay is read so nothing is lost in between. The stream completes
   * at the last end with no later continue, or after the replay when the run is
   * neither active nor being continued.
   * @param {string} runId - the run id to stream.
   * @param {number} [after] - exclusive lower bound; omitted returns all.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Observable<AgenticRunEventFrame>} a hot observable of event frames.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  streamFrom(
    runId: string,
    after: number | undefined,
    ...args: MaybeContextualArg<any>
  ): Observable<AgenticRunEventFrame> {
    const id = requiredText(runId, "runId", 200);
    return new Observable<AgenticRunEventFrame>((subscriber) => {
      const seen = new Set<string>();
      const buffered: AgenticRunEventFrame[] = [];
      let replaying = true;
      let closed = false;
      let completed = false;

      const finish = () => {
        if (completed) return;
        completed = true;
        subscriber.complete();
      };

      const send = (frame: AgenticRunEventFrame, allowEnd = true) => {
        if (closed || completed) return;
        const key = `${frame.sessionId}:${frame.seq ?? ""}`;
        if (seen.has(key)) return;
        seen.add(key);
        if (after !== undefined && typeof frame.seq === "number" && frame.seq <= after) return;
        subscriber.next(frame);
        if (allowEnd && frame.type === AGENTIC_RUN_END_EVENT) finish();
      };

      const live = this.liveRun(id, ...args).subscribe({
        next: (frame) => {
          if (replaying) {
            buffered.push(frame);
            return;
          }
          send(frame);
        },
        error: (error: unknown) => subscriber.error(error),
      });

      void this.loadRun(id, ...args)
        .then((loaded) => {
          if (closed) return;
          subscriber.next({
            runId: loaded.view.runId,
            sessionId: loaded.view.rootSessionId,
            parentSessionId: null,
            agentId: loaded.view.rootAgentId,
            label: loaded.view.sessions[0]?.label ?? loaded.view.rootAgentId,
            depth: 0,
            type: "agentic/state",
            payload: { ...loaded.view },
            ts: Date.now(),
          });
          let lastContinue = -1;
          loaded.events.forEach((entry, index) => {
            if (entry.event.type === AGENTIC_RUN_CONTINUE_EVENT) {
              lastContinue = index;
            }
          });
          for (let index = 0; index < loaded.events.length; index += 1) {
            const entry = loaded.events[index];
            send(frameOf(id, entry.event, entry.meta), index > lastContinue);
            if (completed) break;
          }
          replaying = false;
          if (!completed) {
            for (const frame of buffered) send(frame);
            buffered.length = 0;
          }
          if (
            !completed &&
            !this.active.has(id) &&
            !this.continuing.has(id)
          ) {
            finish();
          }
        })
        .catch((error: unknown) => subscriber.error(error));

      return () => {
        closed = true;
        live.unsubscribe();
      };
    });
  }

  private async execute(
    state: RunState,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "execute", true)).for(this.execute);
    try {
      if (!this.llmRef) {
        await this.selector.ensureReady(...args);
      }
      state.baseLlm = this.llmRef ?? this.selector;
      if (!state.taskId && !state.block) await this.preloadRuntimes(state, ...args);
      const outcome = await this.runAgent(
        state,
        this.rootResolution(state),
        state.rootSessionId,
        state.turnInput ?? state.prompt,
        0,
        null,
        ...args
      );
      if (outcome.cancelled || state.controller.signal.aborted) {
        await this.finish(state, "cancelled", { error: "the agentic run was cancelled" }, ...args);
      } else {
        await this.finish(state, "done", { content: outcome.content }, ...args);
      }
      log.info(`Agentic run "${state.runId}" completed`, {
        usage: state.usage,
        children: state.childCount,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (state.controller.signal.aborted) {
        await this.finish(state, "cancelled", { error: message }, ...args);
        log.info(`Agentic run "${state.runId}" cancelled`);
      } else {
        await this.finish(state, "error", { error: message }, ...args);
        log.error(`Agentic run "${state.runId}" failed`, error);
      }
    }
  }

  /**
   * @description Drive one agent session's turn loop inside a run.
   * @summary Registers the delegation tool when the agent still has resolvable
   * children, composes the child's system prompt, and runs a turn whose options
   * carry the run's shared `credentialScope` (when one was requested) so the
   * root and every delegated session resolve the same scoped LLM credential.
   * @param {RunState} state - the owning run state.
   * @param {AgenticChildResolution} profile - the agent profile to run.
   * @param {string} sessionId - the session to run the turn against.
   * @param {string} prompt - the turn input.
   * @param {number} depth - the agent's depth in the delegation tree.
   * @param {string | null} parentSessionId - the delegating session, if any.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<{ content: string; cancelled: boolean }>} the turn's
   * model-facing text and whether its session stopped it.
   * @private
   */
  private async runAgent(
    state: RunState,
    profile: AgenticChildResolution,
    sessionId: string,
    prompt: string | { content: string; id?: string; message?: LlmMessage },
    depth: number,
    parentSessionId: string | null,
    ...args: MaybeContextualArg<any>
  ): Promise<{ content: string; cancelled: boolean }> {
    const children =
      state.taskId || state.block
        ? []
        : depth < state.budget.maxDepth
          ? await this.resolveChildren(state, profile, depth, ...args)
          : [];
    let toolName: string | undefined;
    let disposeTool: (() => void) | undefined;
    if (children.length > 0) {
      const tool = new AgentDelegateTool(
        this.nextToolName(state),
        children,
        (child, childPrompt, label) =>
          this.delegate(state, profile, sessionId, depth, child, childPrompt, label, ...args)
      );
      toolName = tool.name;
      disposeTool = this.tools.register(tool, ...args);
    }
    try {
      const runtime =
        profile.runtime ??
        state.runtimes.get(profile.agentId) ??
        (await this.profiles.runtimeForRun(
          profile.agentId,
          profile.instructions,
          ...args
        ));
      state.runtimes.set(profile.agentId, runtime);
      if (!state.baseLlm) {
        throw new HarnessError(
          `Agentic run "${state.runId}" has no LLM available`,
          "AgenticRunNoLlm",
          503
        );
      }
      const roster = composeSystemPrompt(
        toChildResolution(runtime, profile.instructions, profile.nodeId),
        children,
        toolName
      );
      const systemPrompt = [runtime.systemPrompt, roster]
        .filter((text) => text.trim().length > 0)
        .join("\n\n");
      const cap = state.requestedOutputCap ?? agentOutputTokensCeiling();
      const options: AgentTurnOptions = state.taskId || state.block
        ? {
            agentId: profile.agentId,
            runId: state.block ? state.block.runId : state.runId,
            ...(state.block ? { blockId: state.block.blockId } : {}),
            ...(state.taskId ? { taskId: state.taskId } : {}),
            ...(state.attempt ? { attempt: state.attempt } : {}),
            ...(state.requestedOutputCap !== undefined
              ? { maxTokens: this.outputLimitFor(state, runtime) }
              : {}),
            signal: state.controller.signal,
            ...(state.onChunk ? { onChunk: state.onChunk } : {}),
            ...(state.credentialScope ? state.credentialScope : {}),
            ...(systemPrompt ? { systemPrompt } : {}),
            // The default of the application is the one of the start of the run.
            ...(runtime.route.model
              ? {
                  model: {
                    provider: runtime.route.provider || undefined,
                    model: runtime.route.model,
                  },
                }
              : {}),
            llm: state.baseLlm as LlmServiceLike,
          }
        : {
            agentId: profile.agentId,
            runId: state.runId,
            ...(state.attempt ? { attempt: state.attempt } : {}),
            signal: state.controller.signal,
            maxSteps: state.budget.maxSteps,
            ...(state.credentialScope ? state.credentialScope : {}),
            ...(toolName ? { toolNames: [toolName] } : {}),
            ...(systemPrompt ? { systemPrompt } : {}),
            maxTokens: this.outputLimitFor(state, runtime),
            // The default of the application is the one of the start of the run.
            ...(runtime.route.model
              ? {
                  model: {
                    provider: runtime.route.provider || undefined,
                    model: runtime.route.model,
                  },
                }
              : {}),
            llm: state.baseLlm as LlmServiceLike,
            wrapClient: (client) => new BudgetedLlm(client, state, cap),
          };
      const turn = await this.agents.runTurn(sessionId, prompt, options, ...args);
      if (state.taskId || state.block) addUsage(state.usage, turn.usage);
      const cancelled = Boolean(turn.cancelled);
      if (cancelled && parentSessionId === null && !state.controller.signal.aborted) {
        state.controller.abort(new AgenticCancelledError("the agentic run was stopped"));
      }
      return { content: turnText(turn.response), cancelled };
    } finally {
      disposeTool?.();
    }
  }

  /**
   * @description Spawn a delegated child session and run its turn.
   * @summary Enforces the run's child/depth/token budgets, creates the child
   * session and subagent descriptors, then runs the child through
   * {@link runAgent}, which inherits the run's shared `credentialScope` so a
   * delegated turn never falls back to a different tenant's credential.
   * @param {RunState} state - the owning run state.
   * @param {AgenticChildResolution} parentProfile - the delegating agent.
   * @param {string} parentSessionId - the delegating session.
   * @param {number} parentDepth - the delegating agent's depth.
   * @param {AgenticChildResolution} child - the child agent to run.
   * @param {string} prompt - the delegated prompt.
   * @param {string} [label] - override for the child session label.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticDelegateOutcome>} the child session and its content.
   * @throws {AgenticBudgetExceededError} when a child/depth/token budget is hit.
   * @throws {AgenticCancelledError} when the run was cancelled.
   * @private
   */
  private async delegate(
    state: RunState,
    parentProfile: AgenticChildResolution,
    parentSessionId: string,
    parentDepth: number,
    child: AgenticChildResolution,
    prompt: string,
    label: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticDelegateOutcome> {
    if (state.controller.signal.aborted) throw new AgenticCancelledError();
    if (state.childCount >= state.budget.maxChildren) {
      state.budgetExceeded = true;
      throw new AgenticBudgetExceededError(
        `agentic run "${state.runId}" reached its ${state.budget.maxChildren}-child limit`
      );
    }
    if (state.usage.totalTokens >= state.budget.maxTokens) {
      state.budgetExceeded = true;
      throw new AgenticBudgetExceededError(
        `agentic run "${state.runId}" exhausted its ${state.budget.maxTokens}-token budget`
      );
    }
    const depth = parentDepth + 1;
    if (depth > state.budget.maxDepth) {
      throw new AgenticRunError(
        `delegation depth ${depth} exceeds maxDepth ${state.budget.maxDepth}`,
        "INVALID_REQUEST"
      );
    }
    // Before the first await: two calls at once must not both pass the last place.
    state.childCount += 1;
    const { log } = (await this.logCtx(args, "delegate", true)).for(this.delegate);
    const childSessionId = `agentic-child-${randomUUID()}`;
    const childLabel = label ?? child.name;
    const meta: AgenticSessionMeta = {
      sessionId: childSessionId,
      parentSessionId,
      agentId: child.agentId,
      label: childLabel,
      depth,
    };
    state.sessions.set(childSessionId, meta);
    state.updatedAt = Date.now();

    const childRuntime = child.runtime ?? state.runtimes.get(child.agentId);
    const parentRuntime =
      parentProfile.runtime ?? state.runtimes.get(parentProfile.agentId);
    const childModel =
      childRuntime?.route.model ||
      child.model ||
      parentRuntime?.route.model ||
      state.rootRuntime.route.model ||
      "";
    const childProvider =
      childRuntime?.route.provider ||
      child.provider ||
      parentRuntime?.route.provider ||
      state.rootRuntime.route.provider ||
      undefined;
    await this.sessions.createSession(
      {
        sessionId: childSessionId,
        parentSessionId,
        origin: "agentic",
        title: childLabel,
        model: childModel,
        ...(childProvider ? { provider: childProvider } : {}),
        agentProfileId: child.agentId,
        ...(childRuntime?.revision !== undefined
          ? { agentRevision: childRuntime.revision }
          : {}),
        status: "active",
      },
      ...args
    );
    await this.sessions.append(
      childSessionId,
      AGENTIC_SESSION_EVENT,
      { runId: state.runId, ...meta },
      ...args
    );
    const descriptor: SubagentDescriptor = {
      version: SUBAGENT_DESCRIPTOR_VERSION,
      provider: "agentic",
      parentSessionId,
      depth,
      label: childLabel,
      context: "spawn",
      createdAt: Date.now(),
    };
    await this.sessions.append(
      childSessionId,
      SUBAGENT_DESCRIPTOR_EVENT_TYPE,
      { ...descriptor },
      ...args
    );
    await this.sessions.append(
      parentSessionId,
      SUBAGENT_CHILD_EVENT_TYPE,
      { ...descriptor, childSessionId },
      ...args
    );
    await this.sessions.append(
      parentSessionId,
      AGENTIC_DELEGATE_EVENT,
      {
        runId: state.runId,
        childSessionId,
        parentSessionId,
        agentId: child.agentId,
        label: childLabel,
        depth,
        prompt,
      },
      ...args
    );
    log.info(`Agentic run "${state.runId}" delegated to "${child.agentId}"`, {
      childSessionId,
      depth,
    });

    try {
      const outcome = await this.runAgent(
        state,
        child,
        childSessionId,
        prompt,
        depth,
        parentSessionId,
        ...args
      );
      await this.appendSafe(
        parentSessionId,
        AGENTIC_CHILD_END_EVENT,
        {
          runId: state.runId,
          childSessionId,
          agentId: child.agentId,
          label: childLabel,
          depth,
          status:
            outcome.cancelled || state.controller.signal.aborted
              ? "cancelled"
              : "done",
        },
        ...args
      );
      return {
        childSessionId,
        agentId: child.agentId,
        label: childLabel,
        depth,
        content: outcome.content,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      await this.appendSafe(
        parentSessionId,
        AGENTIC_CHILD_END_EVENT,
        {
          runId: state.runId,
          childSessionId,
          agentId: child.agentId,
          label: childLabel,
          depth,
          status: "error",
          error: message,
        },
        ...args
      );
      throw error;
    }
  }

  /**
   * @description Resolve the persisted hierarchy a run should delegate through.
   * @summary Uses the explicit `hierarchyId` when given, rejecting a tree whose
   * `rootAgentId` differs from the run's root; otherwise asks the hierarchy
   * service for the newest tree rooted at `rootAgentId`. Returns `undefined`
   * when no hierarchy service is available or no tree matches, and otherwise
   * indexes every resolved node by `agentProfileId` for fast child lookup.
   * @param {string} [hierarchyId] - the explicit hierarchy id, when supplied.
   * @param {string} rootAgentId - the run's root agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticHierarchyResolution|undefined>} the resolved tree
   * and its agent index, or `undefined` when none applies.
   * @throws {AgenticRunError} `INVALID_REQUEST` when an explicit hierarchy is
   * rooted at a different agent.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  private async loadHierarchy(
    hierarchyId: string | undefined,
    rootAgentId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticHierarchyResolution | undefined> {
    const service = this.hierarchies;
    if (!service) return undefined;
    let resolved;
    if (hierarchyId !== undefined && hierarchyId !== null) {
      const id = requiredText(hierarchyId, "hierarchyId", 200);
      resolved = await service.resolve(id, ...args);
      if (resolved.rootAgentId !== rootAgentId) {
        throw new AgenticRunError(
          `hierarchy "${id}" is rooted at "${resolved.rootAgentId}", not "${rootAgentId}"`,
          "INVALID_REQUEST"
        );
      }
    } else {
      resolved = await service.resolveByRoot(rootAgentId, {}, ...args);
    }
    if (!resolved) return undefined;
    const byAgent = new Map<string, ResolvedAgentHierarchyNode>();
    const walk = (node: ResolvedAgentHierarchyNode) => {
      byAgent.set(node.agentProfileId, node);
      for (const child of node.children) walk(child);
    };
    walk(resolved.root);
    return { hierarchyId: resolved.hierarchyId, resolved, byAgent };
  }

  /**
   * @description Build the root child resolution, folding in hierarchy data.
   * @summary Starts from the root profile and, when a hierarchy is active,
   * attaches the root node's `instructions` override and `nodeId`.
   * @param {RunState} state - the active run state.
   * @returns {AgenticChildResolution} the root resolution used to seed the run.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  private rootResolution(state: RunState): AgenticChildResolution {
    const node = state.hierarchy?.byAgent.get(state.rootAgentId);
    return toChildResolution(
      state.rootRuntime,
      node?.instructions,
      node?.nodeId
    );
  }

  private outputLimitFor(state: RunState, runtime: AgentRuntime): number {
    const limit = agentOutputLimit(
      runtime.maxTokens,
      state.budget.maxOutputTokensPerCall
    );
    return state.requestedOutputCap !== undefined
      ? Math.min(limit, state.requestedOutputCap)
      : limit;
  }

  private async preloadRuntimes(
    state: RunState,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const load = async (
      agentId: string,
      instructions?: string
    ): Promise<AgentRuntime | undefined> => {
      const cached = state.runtimes.get(agentId);
      if (cached) return cached;
      try {
        const runtime = await this.profiles.runtimeForRun(
          agentId,
          instructions,
          ...args
        );
        state.runtimes.set(agentId, runtime);
        return runtime;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        await this.appendSafe(
          state.rootSessionId,
          AGENTIC_WARNING_EVENT,
          { runId: state.runId, agentId, message },
          ...args
        );
        return undefined;
      }
    };
    if (state.hierarchy) {
      const walk = async (node: ResolvedAgentHierarchyNode) => {
        await load(node.agentProfileId, node.instructions);
        for (const child of node.children) await walk(child);
      };
      for (const child of state.hierarchy.resolved.root.children) {
        await walk(child);
      }
      return;
    }
    const queue: Array<{ runtime: AgentRuntime; depth: number }> = [
      { runtime: state.rootRuntime, depth: 0 },
    ];
    const seen = new Set([state.rootAgentId]);
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= state.budget.maxDepth) continue;
      const configured =
        current.depth === 0 && state.childAgentIds
          ? state.childAgentIds
          : settingsDelegates(current.runtime.settings);
      let count = 0;
      for (const agentId of configured) {
        if (count >= state.budget.maxChildren) break;
        if (agentId === current.runtime.agentId || seen.has(agentId)) continue;
        seen.add(agentId);
        count += 1;
        const runtime = await load(agentId);
        if (runtime) queue.push({ runtime, depth: current.depth + 1 });
      }
    }
  }

  /**
   * @description Resolve the children an agent may delegate to at a given depth.
   * @summary When a hierarchy is active, the node's resolved children are used
   * (deduplicated and capped at `budget.maxChildren`); an agent missing from the
   * hierarchy yields no children and records a warning event. Otherwise the
   * configured `childAgentIds` (at depth 0) or `settings.delegates` are looked
   * up in the run's pinned runtimes, and a missing profile is recorded as a
   * warning instead of failing the run.
   * @param {RunState} state - the active run state.
   * @param {AgenticChildResolution} profile - the delegating agent.
   * @param {number} depth - the delegating agent's depth.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgenticChildResolution[]>} the delegable children.
   * @category Agentic
   * @memberOf module:harness/core/agentic
   */
  private async resolveChildren(
    state: RunState,
    profile: AgenticChildResolution,
    depth: number,
    ...args: MaybeContextualArg<any>
  ): Promise<AgenticChildResolution[]> {
    if (state.hierarchy) {
      const node = state.hierarchy.byAgent.get(profile.agentId);
      if (!node) {
        await this.appendSafe(
          state.rootSessionId,
          AGENTIC_WARNING_EVENT,
          {
            runId: state.runId,
            agentId: profile.agentId,
            hierarchyId: state.hierarchy.hierarchyId,
            message: `agent "${profile.agentId}" is not present in hierarchy "${state.hierarchy.hierarchyId}"`,
          },
          ...args
        );
        return [];
      }
      const children: AgenticChildResolution[] = [];
      for (const child of node.children) {
        if (child.agentProfileId === profile.agentId) continue;
        if (children.some((entry) => entry.agentId === child.agentProfileId)) {
          continue;
        }
        let runtime = state.runtimes.get(child.agentProfileId);
        if (!runtime) {
          runtime = await this.profiles
            .runtimeForRun(child.agentProfileId, child.instructions, ...args)
            .catch(() => undefined);
          if (runtime) state.runtimes.set(child.agentProfileId, runtime);
        }
        if (!runtime) continue;
        children.push(
          toChildResolution(runtime, child.instructions, child.nodeId)
        );
        if (children.length >= state.budget.maxChildren) break;
      }
      return children;
    }
    const runtime = profile.runtime ?? state.runtimes.get(profile.agentId);
    const configured =
      depth === 0 && state.childAgentIds
        ? state.childAgentIds
        : settingsDelegates(runtime?.settings ?? profile.settings);
    const children: AgenticChildResolution[] = [];
    for (const agentId of configured) {
      if (agentId === profile.agentId) continue;
      if (children.some((child) => child.agentId === agentId)) continue;
      let childRuntime = state.runtimes.get(agentId);
      if (!childRuntime) {
        try {
          childRuntime = await this.profiles.runtimeForRun(
            agentId,
            undefined,
            ...args
          );
          state.runtimes.set(agentId, childRuntime);
        } catch (error: unknown) {
          const message =
            error instanceof Error ? error.message : String(error);
          await this.appendSafe(
            state.rootSessionId,
            AGENTIC_WARNING_EVENT,
            { runId: state.runId, agentId, message },
            ...args
          );
        }
      }
      if (childRuntime) children.push(toChildResolution(childRuntime));
      if (children.length >= state.budget.maxChildren) break;
    }
    return children;
  }

  private normalizeChildIds(
    value: unknown,
    max: number
  ): string[] | undefined {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value)) {
      throw new AgenticRunError("childAgentIds must be an array", "INVALID_REQUEST");
    }
    const ids: string[] = [];
    for (const entry of value) {
      const id = optionalText(entry);
      if (id && !ids.includes(id)) ids.push(id);
      if (ids.length >= max) break;
    }
    return ids;
  }

  private nextToolName(state: RunState): string {
    const shortId = state.runId.replace(/[^a-zA-Z0-9]/g, "").slice(-8);
    state.toolCounter += 1;
    return `agent_delegate_${shortId}_${state.toolCounter}`;
  }

  private async finish(
    state: RunState,
    status: AgenticRunStatus,
    extra: { content?: string; error?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    state.detachSignal?.();
    state.status = status;
    state.updatedAt = Date.now();
    state.error = extra.error;
    state.content = extra.content;
    const payload = {
      runId: state.runId,
      status,
      usage: { ...state.usage },
      budget: state.budget,
      budgetExceeded: state.budgetExceeded,
      childCount: state.childCount,
      hierarchyId: state.hierarchy?.hierarchyId,
      hierarchyName: state.hierarchy?.resolved.name,
      sessions: [...state.sessions.values()],
      content: extra.content,
      error: extra.error,
      finishedAt: state.updatedAt,
    };
    await this.appendSafe(state.rootSessionId, AGENTIC_RUN_END_EVENT, payload, ...args);
    if (status === "error" && extra.error) {
      await this.appendSafe(
        state.rootSessionId,
        AGENTIC_ERROR_EVENT,
        {
          runId: state.runId,
          code: state.budgetExceeded ? "BUDGET_EXCEEDED" : "RUN_FAILED",
          message: extra.error,
        },
        ...args
      );
    }
    if (this.active.get(state.runId) === state) this.active.delete(state.runId);
    state.resolveCompletion();
    const view = this.viewOfState(state);
    for (const listener of [...this.endListeners]) {
      try {
        listener(view);
      } catch {
        // A listener that throws never breaks the end of the run.
      }
    }
  }

  private async appendSafe(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.sessions.append(sessionId, type, payload, ...args);
    } catch {
      // Terminal bookkeeping must not mask the run outcome.
    }
  }

  private viewOfState(state: RunState): AgenticRunView {
    return {
      runId: state.runId,
      rootSessionId: state.rootSessionId,
      rootAgentId: state.rootAgentId,
      status: state.status,
      ...(state.hierarchy
        ? { hierarchyId: state.hierarchy.hierarchyId, hierarchyName: state.hierarchy.resolved.name }
        : {}),
      usage: { ...state.usage },
      budget: state.budget,
      sessions: [...state.sessions.values()].sort(compareSessionMeta),
      budgetExceeded: state.budgetExceeded,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      error: state.error,
      ...(state.content !== undefined ? { content: state.content } : {}),
      ...(state.taskId ? { taskId: state.taskId } : {}),
      ...(state.role ? { role: state.role } : {}),
      turn: state.turn,
    };
  }

  private async loadRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<LoadedRun> {
    let rootHistory: SessionEvent[];
    try {
      rootHistory = await this.sessions.history(runId, ...args);
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) {
        throw new AgenticRunNotFoundError(`Agentic run "${runId}" was not found`);
      }
      throw error;
    }
    const start = rootHistory.find((event) => event.type === AGENTIC_RUN_START_EVENT);
    if (!start) {
      throw new AgenticRunNotFoundError(`Agentic run "${runId}" was not found`);
    }
    const rootMeta = this.sessionMetaOf(start.payload?.session);
    if (!rootMeta) {
      throw new HarnessError(
        `Agentic run "${runId}" is missing its root session metadata`,
        "AgenticRunCorrupted",
        500
      );
    }
    const histories = new Map<string, SessionEvent[]>();
    histories.set(runId, rootHistory);
    const order: string[] = [runId];
    const meta = new Map<string, AgenticSessionMeta>();
    meta.set(runId, rootMeta);
    for (let index = 0; index < order.length; index += 1) {
      const sessionId = order[index];
      const history = histories.get(sessionId) ?? [];
      for (const event of history) {
        if (event.type !== AGENTIC_DELEGATE_EVENT) continue;
        const childSessionId = optionalText(event.payload?.childSessionId);
        if (!childSessionId || meta.has(childSessionId)) continue;
        const childMeta = this.sessionMetaOf({
          sessionId: childSessionId,
          parentSessionId: sessionId,
          agentId: event.payload?.agentId,
          label: event.payload?.label,
          depth: event.payload?.depth,
        });
        if (!childMeta) continue;
        meta.set(childSessionId, childMeta);
        order.push(childSessionId);
        try {
          histories.set(childSessionId, await this.sessions.history(childSessionId, ...args));
        } catch {
          histories.set(childSessionId, []);
        }
      }
    }
    const events: Array<{ event: SessionEvent; meta: AgenticSessionMeta }> = [];
    for (const sessionId of order) {
      const info = meta.get(sessionId);
      if (!info) continue;
      for (const event of histories.get(sessionId) ?? []) {
        events.push({ event, meta: info });
      }
    }
    events.sort((left, right) => {
      if (left.event.ts !== right.event.ts) return left.event.ts - right.event.ts;
      if (left.event.sessionId !== right.event.sessionId) {
        return left.event.sessionId.localeCompare(right.event.sessionId);
      }
      return left.event.seq - right.event.seq;
    });

    let lastContinueIndex = -1;
    rootHistory.forEach((event, index) => {
      if (event.type === AGENTIC_RUN_CONTINUE_EVENT) lastContinueIndex = index;
    });
    const end = [...rootHistory]
      .map((event, index) => ({ event, index }))
      .reverse()
      .find(
        (entry) =>
          entry.event.type === AGENTIC_RUN_END_EVENT &&
          entry.index > lastContinueIndex
      )?.event;
    const lastEnd = [...rootHistory]
      .reverse()
      .find((event) => event.type === AGENTIC_RUN_END_EVENT);
    const active = this.active.get(runId);
    const status: AgenticRunStatus = end
      ? ((end.payload?.status as AgenticRunStatus) ?? "done")
      : active?.status ?? "interrupted";
    const usage = end?.payload?.usage
      ? {
          inputTokens: Number(end.payload.usage.inputTokens ?? 0),
          outputTokens: Number(end.payload.usage.outputTokens ?? 0),
          totalTokens: Number(end.payload.usage.totalTokens ?? 0),
        }
      : this.usageFromEvents(events.map((entry) => entry.event));
    const budget = end?.payload?.budget
      ? { ...DEFAULT_BUDGET, ...end.payload.budget }
      : { ...DEFAULT_BUDGET };
    const createdAt = Number(start.payload?.startedAt ?? start.ts);
    const updatedAt =
      end?.ts ??
      events[events.length - 1]?.event.ts ??
      createdAt;
    let taskId = optionalText(start.payload?.taskId);
    for (const event of rootHistory) {
      if (event.type !== AGENTIC_RUN_CONTINUE_EVENT) continue;
      const continuedTaskId = optionalText(event.payload?.taskId);
      if (continuedTaskId) taskId = continuedTaskId;
    }
    const role =
      start.payload?.role === "review"
        ? ("review" as const)
        : start.payload?.role === "work"
          ? ("work" as const)
          : start.payload?.role === "answer"
            ? ("answer" as const)
            : undefined;
    const content = optionalText(lastEnd?.payload?.content);
    const turn =
      1 +
      rootHistory.filter((event) => event.type === AGENTIC_RUN_CONTINUE_EVENT)
        .length;
    return {
      view: {
        runId,
        rootSessionId: runId,
        rootAgentId: rootMeta.agentId,
        status,
        hierarchyId: optionalText(start.payload?.hierarchyId),
        hierarchyName: optionalText(start.payload?.hierarchyName),
        usage,
        budget,
        sessions: [...meta.values()].sort(compareSessionMeta),
        budgetExceeded: Boolean(end?.payload?.budgetExceeded),
        createdAt,
        updatedAt,
        error: optionalText(end?.payload?.error),
        ...(content !== undefined ? { content } : {}),
        ...(taskId ? { taskId } : {}),
        ...(role ? { role } : {}),
        turn,
      },
      sessions: [...meta.values()].sort(compareSessionMeta),
      events,
    };
  }

  private usageFromEvents(events: SessionEvent[]): AgenticRunUsage {
    const usage = zeroUsage();
    for (const event of events) {
      if (event.type === "turn/end" && event.payload?.usage) {
        addUsage(usage, event.payload.usage as LlmUsage);
      }
    }
    return usage;
  }

  private sessionMetaOf(value: unknown): AgenticSessionMeta | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const record = value as Record<string, unknown>;
    const sessionId = optionalText(record.sessionId);
    if (!sessionId) return undefined;
    const agentId = optionalText(record.agentId);
    if (!agentId) return undefined;
    const label = optionalText(record.label) ?? agentId;
    const parentSessionId =
      record.parentSessionId === null
        ? null
        : optionalText(record.parentSessionId) ?? null;
    const depth = Number.isFinite(record.depth) ? Number(record.depth) : 0;
    return {
      sessionId,
      parentSessionId,
      agentId,
      label,
      depth,
    };
  }
}

function compareSessionMeta(
  left: AgenticSessionMeta,
  right: AgenticSessionMeta
): number {
  if (left.depth !== right.depth) return left.depth - right.depth;
  return left.sessionId.localeCompare(right.sessionId);
}
