import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { EventBus } from "../events/EventBus";
import { SERVER_CLOSING, SessionLogService } from "../session/SessionLogService";
import { TurnTrackingService } from "../session/turnTracking";
import type { SessionEvent } from "../../../shared/session/models";
import {
  PROVIDER_REPLAY_FIELD,
  withoutProviderReplay,
  type LlmMessage,
} from "../../../shared/session/models";
import {
  HarnessError,
  LlmServiceError,
} from "../../../shared/errors";
import { withHarnessContext } from "../context";
import { LATEST_REMINDER_REQUEST_CHANNEL } from "../context/latest-reminder";
import {
  SystemPromptService,
  renderPromptSections,
  type PromptAssembly,
} from "../prompt/SystemPromptService";
import { LlmSelector } from "../llm/LlmSelector";
import { MockLlmService } from "../llm/MockLlmService";
import { providerOwnTools } from "../llm/providerOwnTools";
import { TokenMeterService } from "../llm/TokenMeterService";
import type { AttachmentService } from "../attachment/AttachmentService";
import {
  createAttachmentTurnCache,
  hasDurableAttachmentBlocks,
  resolveRequestAttachments as expandAttachmentBlocks,
  type AttachmentTurnCache,
} from "../attachment/request";
import { resolveContextWindow } from "../../../shared/session/projections/tokens";
import type { SessionPartialText } from "../../../shared/session/info";
import { LlmRoutingService } from "../ai/routing/LlmRoutingService";
import type { LlmSelection } from "../ai/models";
import type { AgentProfileService } from "../studio/AgentProfileService";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import type { InteractionService } from "../interaction/InteractionService";
import {
  InteractionCancelledError,
  InteractionDelegatedError,
  QuestionUnavailableError,
} from "../interaction/errors";
import { ASK_USER_TOOL_NAME } from "../interaction/tools";
import { decideTurnQuestion, questionOf } from "./turnQuestion";
import {
  AGENT_DEFAULT_MAX_OUTPUT_TOKENS,
  agentOutputLimit,
  isAgentDelegationToolName,
  type AgentRuntime,
} from "../../../shared/agents";
import { SKILL_TOOL_NAME } from "../tools/builtin/skill.tool";
import type { LlmChunkHandler, LlmFinishReason, LlmStreamChunk } from "../llm/types";
import type { LlmReasoningRequest, LlmRequest, LlmResponse, LlmServiceConfig, LlmToolCall, LlmUsage } from "../llm/interfaces";
import type { LlmCredentialScope } from "../credentials";
import {
  ToolRegistry,
} from "../tools/ToolRegistry";
import type {
  ConcurrencyLimits,
  ToolCall,
  ToolResult,
} from "../tools/Tool";
import {
  Agent,
  type AgentModelSelection,
  type AgentStatus,
} from "./Agent";
import { buildRequestHeaderPayload } from "./requestSnapshot";

/**
 * @description Minimal LLM seam accepted by {@link AgentLoopService.runTurn}
 * @summary Any implementation exposing a model name and an OpenAI-compatible
 * streaming `stream` method can drive a turn. {@link LlmSelector} and the
 * provider services satisfy this contract.
 * @interface LlmServiceLike
 * @category Agent
 */
export interface LlmServiceLike {
  /**
   * @description Model identifier reported by the implementation
   * @type {string}
   * @readonly
   */
  readonly modelName?: string;
  /**
   * @description Stream one completion, forwarding chunks as they arrive
   * @param {LlmRequest} request - the completion request.
   * @param {LlmChunkHandler} onChunk - callback invoked for each stream chunk.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmResponse>} the finalized response with usage and finish reason.
   * @method
   */
  stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse>;
}

/**
 * @description Optional overrides for a single agent turn
 * @summary Every field is optional; unresolved values fall back to the agent,
 * the session, the configured {@link LlmSelector}, or the loop defaults.
 * @interface AgentTurnOptions
 * @category Agent
 */
export interface AgentTurnOptions {
  /**
   * @description Explicit agent identity for this turn
   * @type {string}
   */
  agentId?: string;
  /**
   * @description Project whose scope should select the LLM credential.
   * @summary When set, the turn's provider credential reference is resolved
   * against the project → workspace → organization binding chain for each
   * request; when absent the process-wide default-org credential is used.
   * @type {string}
   */
  projectId?: string;
  /**
   * @description Explicit workspace override for LLM credential resolution.
   * @summary Normally derived from the project's assigned workspace; set it to
   * consult a workspace directly.
   * @type {string}
   */
  workspaceId?: string;
  /**
   * @description Tenant id for LLM credential resolution.
   * @summary Defaults to the single-organization id when omitted.
   * @type {string}
   */
  organizationId?: string;
  taskId?: string;
  /** Number of the try of the task; absent is the first (`1`). Written into every `assistant/message` payload. */
  attempt?: number;
  /** Workflow block of the run, when the turn is one block of a workflow. */
  blockId?: string;
  runId?: string;
  /**
   * @description Model override as a bare id or a provider/model selection
   * @type {string | AgentModelSelection}
   */
  model?: string | AgentModelSelection;
  /**
   * @description Reasoning effort of every request of the turn
   * @summary Absent uses the reasoning effort stored on the session, as the
   * provider and model are read from it; with none stored the provider's
   * default applies.
   * @type {string}
   */
  reasoningEffort?: LlmReasoningRequest["effort"];
  /**
   * @description Fallback models tried in order when the turn's model fails
   * @summary The chain of the turn is the primary model followed by these
   * provider/model pairs, in order and without repeating a pair already tried.
   * Absent keeps the routing policy's role chain.
   * @type {readonly Array<{ provider: string; model: string }>}
   */
  reserves?: readonly { provider: string; model: string }[];
  /**
   * @description Output token limit sent in each request of the turn
   * @summary Applied to every request of the turn; when the caller already put
   * a smaller limit on the request, the smaller one stays. Absent leaves the
   * caller's request limit as it is.
   * @type {number}
   */
  maxTokens?: number;
  /**
   * @description Wrapper applied to every provider client the turn uses
   * @summary Lets a caller that counts tokens around the model wrap the
   * clients the turn resolves itself (the primary client and each reserve
   * client). Absent leaves the clients unwrapped.
   * @type {function(LlmServiceLike): LlmServiceLike}
   */
  wrapClient?: (client: LlmServiceLike) => LlmServiceLike;
  /**
   * @description Ask for the fast service tier on the turn's requests
   * @summary Explicit per-turn choice from the person's message; off when absent.
   * The loop re-gates it for every provider/model selection and never persists
   * it, so sub-agents, goal rounds and scheduled turns (which do not pass it)
   * stay on the standard tier.
   * @type {boolean}
   */
  fastMode?: boolean;
  /**
   * @description Maximum number of LLM steps for this turn
   * @type {number}
   */
  maxSteps?: number;
  /**
   * @description Cancellation signal observed before and during the turn
   * @type {AbortSignal}
   */
  signal?: AbortSignal;
  /**
   * @description LLM implementation to use instead of the selected provider
   * @type {LlmServiceLike}
   */
  llm?: LlmServiceLike;
  /**
   * @description Llm service configuration supplied by the caller; the loop
   * resolves configuration through {@link LlmSelector} and does not read it.
   * @type {LlmServiceConfig}
   */
  llmConfig?: LlmServiceConfig;
  /**
   * @description Extra system prompt text appended after the assembled prompt
   * @type {string}
   */
  systemPrompt?: string;
  /**
   * @description Tool names used to narrow the offered tool schemas
   * @type {Array<string>}
   */
  toolNames?: string[];
  /**
   * @description Concurrency and batching limits applied to tool execution
   * @type {ConcurrencyLimits}
   */
  toolLimits?: ConcurrencyLimits;
  /**
   * @description Callback invoked for every stream chunk, in addition to the
   * live `llm/stream` event
   * @type {LlmChunkHandler}
   */
  onChunk?: LlmChunkHandler;
  /**
   * @description Called once the turn's user message is durable in the log
   * @summary Runs on the turn's own slot of the session queue, after the input
   * was stored normally. A caller that must acknowledge persistence without
   * waiting for the model (schedule delivery) resolves its promise here.
   * @type {function(): void}
   */
  onInputCommitted?: () => void;
  /**
   * @description Admission check run on step 0 after `agent/pre-step`
   * @summary Receives the exact user message about to be stored. Returning
   * `false` ends the turn as cancelled without appending `user/message`, so a
   * stale continuation prompt never enters the durable log.
   * @type {function(LlmMessage): boolean | Promise<boolean>}
   */
  inputGuard?: (message: LlmMessage) => boolean | Promise<boolean>;
}

/**
 * @description Outcome of one completed or cancelled agent turn
 * @summary Carries the agent and the durable events produced by the turn, plus
 * the last response and token usage aggregated across every step.
 * @interface AgentTurnResult
 * @category Agent
 */
export interface AgentTurnResult {
  /**
   * @description Agent that ran the turn
   * @type {Agent}
   */
  agent: Agent;
  /**
   * @description Turn identity; empty when the turn was already aborted
   * @type {string}
   */
  turnId: string;
  /**
   * @description Durable events appended during the turn, in sequence order
   * @type {Array<SessionEvent>}
   */
  events: SessionEvent[];
  /**
   * @description Last LLM response, when a completion ran
   * @type {LlmResponse}
   */
  response?: LlmResponse;
  /**
   * @description Token usage summed across every step of the turn
   * @type {LlmUsage}
   */
  usage: LlmUsage;
  /**
   * @description Final finish reason; forced to `max-steps` at the step limit
   * @summary The step limit uses `max-steps`, so a caller can tell it apart
   * from a provider token-limit completion.
   * @type {LlmFinishReason}
   */
  finishReason: LlmFinishReason;
  /**
   * @description True when the turn stopped because of cancellation
   * @type {boolean}
   */
  cancelled: boolean;
  /**
   * @description Number of LLM steps actually executed
   * @type {number}
   */
  steps: number;
}

interface StepPrePayload {
  assembly: PromptAssembly;
  request: LlmRequest;
  sessionId: string;
  agentId: string;
  turnId: string;
  step: number;
  model: AgentModelSelection;
  /** False when the agent of the conversation asked for no memory. */
  useMemory?: boolean;
  /**
   * @description User input entering the turn on step 0, before it is committed
   * @summary Present only on step 0. A `agent/pre-step` listener may inspect it
   * (for example a `UserPromptSubmit` hook); later steps omit it.
   * @type {LlmMessage}
   */
  input?: LlmMessage;
}

/**
 * @description Event channel dispatched when a turn reaches a natural stop
 * @summary A `bail` channel: the first listener returning a decision with
 * `continue: true` asks the loop for one more step. With no listener the turn
 * ends exactly as before.
 * @const TURN_STOP_DECISION_EVENT
 * @category Agent
 */
export const TURN_STOP_DECISION_EVENT = "agent/turn-stop-decision";

/**
 * @description Payload of one {@link PROVIDER_CALL_CHANNEL} dispatch
 * @summary Names the conversation, the agent, the turn, the run and the
 * provider and model about to be called, with the signal of the turn.
 * @interface ProviderCallPayload
 * @category Agent
 */
export interface ProviderCallPayload {
  sessionId: string;
  agentId: string;
  turnId: string;
  /** The run of the turn: `options.runId`, else the turn id. */
  runId: string;
  provider: string;
  model: string;
  /** Signal of the turn, which ends a question the listener asked. */
  signal?: AbortSignal;
}

/**
 * @description Event channel dispatched before each call of a provider
 * @summary A `parallel` channel: a listener that throws stops the turn, with
 * its message already stored and no reserve tried. The turn ends as with any
 * failed call of a model (`turn/end` with `status: "failed"` and the error).
 * @const PROVIDER_CALL_CHANNEL
 * @category Agent
 */
export const PROVIDER_CALL_CHANNEL = "agent/provider-call";

/**
 * @description Payload of one {@link PROVIDER_ROUTE_CHANNEL} dispatch
 * @summary Names the conversation, the agent, the turn, the run, the primary
 * provider and model and the reserves of the turn. A listener's answer may
 * carry `use`: the reserve to call as the cheaper primary of this step.
 * @interface ProviderRoutePayload
 * @category Agent
 */
export interface ProviderRoutePayload {
  sessionId: string;
  agentId: string;
  turnId: string;
  /** The run of the turn: `options.runId`, else the turn id. */
  runId: string;
  provider: string;
  model: string;
  reserves: Array<{ provider: string; model: string }>;
  /** Reserve named by a listener to use as the cheaper primary of this step. */
  use?: { provider: string; model: string };
}

/**
 * @description Event channel dispatched once before the calls of a step
 * @summary A `waterfall` channel: a listener may name the reserve to use as
 * the cheaper primary of this step through `use` (one that is not a reserve
 * is ignored). A failure of it is logged and the step goes on as today.
 * @const PROVIDER_ROUTE_CHANNEL
 * @category Agent
 */
export const PROVIDER_ROUTE_CHANNEL = "agent/provider-route";

/**
 * @description Default cap on forced continuations per turn
 * @summary Used when a stop-decision listener omits `maxContinuations`.
 * @const DEFAULT_MAX_STOP_CONTINUATIONS
 * @category Agent
 */
export const DEFAULT_MAX_STOP_CONTINUATIONS = 3;

/**
 * @description Longest wait, in milliseconds, for the aborted turns when the server closes
 * @summary Longer than the grace a command has between SIGTERM and SIGKILL.
 * @const CLOSE_TURNS_TIMEOUT_MS
 * @category Agent
 */
export const CLOSE_TURNS_TIMEOUT_MS = 5_000;

/**
 * @description Answer accepted from an `agent/turn-stop-decision` listener
 * @summary `continue: true` forces one more step with `reason` appended as a
 * `developer/message` event; `maxContinuations` caps forced continuations for
 * the turn and defaults to {@link DEFAULT_MAX_STOP_CONTINUATIONS}.
 * @interface AgentTurnStopDecision
 * @category Agent
 */
export interface AgentTurnStopDecision {
  continue?: boolean;
  reason?: string;
  maxContinuations?: number;
}

/**
 * @description Payload of the `agent/turn-stop-decision` bail channel
 * @summary Carries the turn identity, the step count reached, the finish reason
 * and how many forced continuations already ran.
 * @interface AgentTurnStopPayload
 * @category Agent
 * @extends {AgentTurnStopDecision}
 */
export interface AgentTurnStopPayload extends AgentTurnStopDecision {
  turnId: string;
  agentId: string;
  sessionId: string;
  steps: number;
  finishReason: LlmFinishReason;
  continuations: number;
}

const DEFAULT_MAX_STEPS = 8;
/** A conversation of an agent has no step cap of its own; an explicit per-turn cap still applies. */
const AGENT_DEFAULT_MAX_STEPS = Number.MAX_SAFE_INTEGER;

/** Tools that can read a saved attachment path for the model. */
const FILE_READING_TOOL_NAMES = new Set([
  "fs_read",
  "fs_list",
  "fs_meta",
  "fs_write",
  "fs_edit",
  "str_replace",
  "apply_patch",
  "glob",
  "grep",
  "shell",
  "bash_persistent",
  "pty",
  "job_create",
]);

function zeroUsage(): LlmUsage {
  return { inputTokens: 0, outputTokens: 0 };
}

/** Tool result error codes of a question card that ended without an answer. */
const QUESTION_UNANSWERED_CODES = new Set([
  "ASK_CANCELLED",
  "ASK_TIMED_OUT",
  "ASK_STOPPED",
  "DELEGATED_CALLER",
  "NO_PROVIDER",
  "499",
]);

function addUsage(target: LlmUsage, usage: LlmUsage): void {
  target.inputTokens += usage.inputTokens;
  target.outputTokens += usage.outputTokens;
  target.totalTokens =
    (target.totalTokens ?? 0) + (usage.totalTokens ?? 0);
  target.cacheReadTokens =
    (target.cacheReadTokens ?? 0) + (usage.cacheReadTokens ?? 0);
  target.cacheWriteTokens =
    (target.cacheWriteTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
  target.reasoningTokens =
    (target.reasoningTokens ?? 0) + (usage.reasoningTokens ?? 0);
  if (usage.serviceTier !== undefined) target.serviceTier = usage.serviceTier;
}

function messageContent(message: LlmMessage): string {
  const content = message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        !!block && typeof block === "object"
    )
    .filter((block) => block.type === undefined || block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

/** The answer of one question as text: the selected labels, then the typed text, joined by ", ". */
function answerTextOf(
  answer: { selected?: string[]; custom?: string } | undefined
): string {
  const parts = Array.isArray(answer?.selected) ? [...answer.selected] : [];
  const custom = answer?.custom;
  if (typeof custom === "string" && custom.length > 0) parts.push(custom);
  return parts.join(", ");
}

/** Whether the arguments of a call are a whole JSON object. */
function isWhole(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw);
    return !!parsed && typeof parsed === "object" && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

function parseToolArguments(raw: string): Record<string, any> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function toDurableAssistantMessage(response: LlmResponse): LlmMessage {
  const blocks: Array<Record<string, any>> = [];
  const reasoning = (response.message as Record<string, any>)
    .reasoningContent as string | undefined;
  if (reasoning) blocks.push({ type: "reasoning", text: reasoning });
  const text = messageContent(response.message);
  if (text) blocks.push({ type: "text", text });
  for (const call of response.message.toolCalls ?? []) {
    blocks.push({
      type: "tool-call",
      id: call.id,
      name: call.name,
      arguments: call.arguments,
    });
  }
  return {
    id: response.message.id,
    role: "assistant",
    content: blocks.length > 0 ? blocks : text,
    ...(reasoning ? { reasoningContent: reasoning } : {}),
    ...(response.message.toolCalls?.length
      ? { toolCalls: response.message.toolCalls }
      : {}),
    ...(response.message[PROVIDER_REPLAY_FIELD] !== undefined
      ? { [PROVIDER_REPLAY_FIELD]: response.message[PROVIDER_REPLAY_FIELD] }
      : {}),
  };
}

/** What the loop keeps while a step writes: the domain form of {@link SessionPartialText}. */
interface PartialTextState {
  readonly stepId: string;
  readonly startSeq: number;
  pieces: number;
  readonly blocks: Array<{ type: "text" | "reasoning"; text: string }>;
}

/**
 * @description Turn/step loop that drives an agent against the LLM and tools
 * @summary Decaf service `harness-agents`. For each session it owns one
 * {@link Agent}, assembles the system prompt, derives transcript history,
 * streams completions, executes requested tools, and appends every durable
 * event through {@link SessionLogService} while publishing the matching live
 * event on the {@link EventBus}. Turns are capped by a configurable step limit.
 * @class AgentLoopService
 * @category Agent
 * @extends {Service}
 * @example
 * ```typescript
 * const loop = new AgentLoopService();
 * const result = await loop.runTurn("session-1", "hello", { maxSteps: 4 });
 * ```
 */
@service("harness-agents")
export class AgentLoopService extends Service {
  /**
   * @description Event bus used for live turn, step, message, and tool events
   * @type {EventBus}
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  /**
   * @description Append-only session log that owns durable turn history
   * @type {SessionLogService}
   */
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  /**
   * @description System prompt assembly and tool-schema provider
   * @type {SystemPromptService}
   */
  @service("harness-prompts")
  protected prompts!: SystemPromptService;

  /**
   * @description Registry that executes tool calls, including guards and persistence
   * @type {ToolRegistry}
   */
  @service("harness-tools")
  protected tools!: ToolRegistry;

  /**
   * @description LLM provider selector used when no LLM is injected per turn
   * @type {LlmSelector}
   */
  @service("harness-llm")
  protected llm!: LlmSelector;

  @service("harness-ai-routing")
  protected routing!: LlmRoutingService;

  /**
   * @description Reads the context window the session log already states
   * @type {TokenMeterService}
   */
  @service("harness-token-meter")
  protected meter!: TokenMeterService;

  /**
   * @description Record of the turns that run in this process
   * @type {TurnTrackingService}
   */
  @service("harness-turn-tracking")
  protected tracking!: TurnTrackingService;

  private readonly agents = new Map<string, Agent>();
  private readonly turnQueues = new Map<string, Promise<void>>();
  /** Text written so far by the running step of each conversation that writes. */
  private readonly partials = new Map<string, PartialTextState>();
  private mock?: MockLlmService;
  private maxSteps = DEFAULT_MAX_STEPS;
  /** Whether an answer that ends with a question opens the question card; on until configured off. */
  private questionCardOnQuestion = true;

  /**
   * @description Create the agent loop service
   */
  constructor() {
    super();
  }

  /**
   * @description Configure loop-wide defaults
   * @summary Sets the fallback step cap applied to every turn that does not
   * pass its own `maxSteps`, and the switch that opens the question card when
   * an answer ends with a question (on by default; the agents settings service
   * hands its stored value here). Invalid values are rejected before any state
   * changes.
   * @param {Object} config - configuration object; `maxSteps` must be a positive integer and `questionCardOnQuestion` a boolean.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @throws {HarnessError} when `maxSteps` is not a positive integer or `questionCardOnQuestion` is not a boolean.
   * @method
   */
  configure(
    config: { maxSteps?: number; questionCardOnQuestion?: boolean } = {},
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.configure);
    if (
      config.maxSteps !== undefined &&
      (!Number.isInteger(config.maxSteps) || config.maxSteps < 1)
    ) {
      throw new HarnessError("maxSteps must be a positive integer");
    }
    if (
      config.questionCardOnQuestion !== undefined &&
      typeof config.questionCardOnQuestion !== "boolean"
    ) {
      throw new HarnessError("questionCardOnQuestion must be a boolean");
    }
    if (config.maxSteps !== undefined) {
      this.maxSteps = config.maxSteps;
    }
    if (config.questionCardOnQuestion !== undefined) {
      this.questionCardOnQuestion = config.questionCardOnQuestion;
    }
    log.debug("Configured agent loop", {
      maxSteps: this.maxSteps,
      questionCardOnQuestion: this.questionCardOnQuestion,
    });
  }

  /**
   * @description Get or create the agent for a session
   * @summary Agents are cached one per session: a second call for the same
   * `sessionId` returns the existing instance and ignores the other options.
   * A newly created agent is cached and announced asynchronously on the live
   * `agent/created` event; announcement failures are logged but not thrown.
   * @param {Object} options - `sessionId` is required; `id` and `model` are optional.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Agent} the cached or newly created agent.
   * @throws {HarnessError} when the session id is missing or empty.
   * @method
   */
  createAgent(
    options: {
      id?: string;
      sessionId: string;
      model?: string | AgentModelSelection;
    },
    ...args: MaybeContextualArg<any>
  ): Agent {
    const { log } = this.logCtx(withHarnessContext(args), this.createAgent);
    const existing = this.agents.get(options.sessionId);
    if (existing) return existing;
    const agent = new Agent({
      id: options.id,
      sessionId: options.sessionId,
      model: this.normalizeModel(options.model),
    });
    this.agents.set(agent.sessionId, agent);
    log.info(`Created agent "${agent.id}" for session "${agent.sessionId}"`);
    void this.bus
      .dispatch("agent/created", {
        agentId: agent.id,
        sessionId: agent.sessionId,
        model: agent.model,
      })
      .catch((error: unknown) => {
        log.error("Failed to announce agent creation", error);
      });
    return agent;
  }

  /**
   * @description Look up the cached agent for a session
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Agent | undefined} the agent, or undefined when the session has none.
   * @method
   */
  getAgent(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Agent | undefined {
    const { log } = this.logCtx(withHarnessContext(args), this.getAgent);
    const agent = this.agents.get(sessionId);
    log.debug(`Agent for session "${sessionId}" is ${agent ? "known" : "missing"}`);
    return agent;
  }

  /**
   * @description List the sessions that currently have an agent
   * @summary Returns a snapshot of the cached agent sessions. The catalog
   * publisher uses it to target every active conversation when skills change.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Array<string>} the active session ids.
   * @method
   */
  sessionIds(...args: MaybeContextualArg<any>): string[] {
    const { log } = this.logCtx(withHarnessContext(args), this.sessionIds);
    const ids = [...this.agents.keys()];
    log.debug(`Listing ${ids.length} active agent session(s)`);
    return ids;
  }

  /**
   * @description Report the lifecycle state of a session's agent
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {AgentStatus | undefined} the status, or undefined when no agent exists.
   * @method
   */
  agentStatus(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): AgentStatus | undefined {
    return this.getAgent(sessionId, ...args)?.status;
  }

  /**
   * @description Whether the session already has a turn running or queued
   * @param {string} sessionId - the session to inspect.
   * @return {boolean} true while a turn holds or waits on the session queue.
   * @method
   * @memberOf AgentLoopService
   */
  isBusy(sessionId: string): boolean {
    return this.turnQueues.has(sessionId);
  }

  /**
   * @description The text written so far by the running step of a conversation
   * @summary One object per conversation that writes: made with the `step/start` event of the
   * step (its `seq`), `pieces` counts each `llm/stream` of the step from 1, and `blocks` joins
   * the text and reasoning deltas received. It is gone when the step or the turn ends. The
   * answer is a copy taken now, so a caller serializing it never sees it change.
   * @param {string} sessionId - the conversation to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {SessionPartialText | undefined} the text so far, or nothing when no step writes.
   * @method
   * @memberOf AgentLoopService
   */
  partialText(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): SessionPartialText | undefined {
    const { log } = this.logCtx(withHarnessContext(args), this.partialText);
    const partial = this.partials.get(sessionId);
    log.debug(
      `Partial text of session "${sessionId}" is ${partial ? "present" : "absent"}`
    );
    return partial
      ? {
          stepId: partial.stepId,
          startSeq: partial.startSeq,
          pieces: partial.pieces,
          blocks: partial.blocks.map((block) => ({ ...block })),
        }
      : undefined;
  }

  /**
   * @description Run one full agent turn for a session
   * @summary Ensures the session exists, gets or creates its agent, enqueues the
   * input, and loops up to the step cap: assemble the prompt, derive history,
   * dispatch `agent/pre-step` and `agent/request`, stream the completion while
   * publishing `llm/stream`, persist the assistant message, execute tool calls
   * through {@link ToolRegistry}, and persist each step. Durable
   * `turn/start`, `step/start`, `user/message`, `system/message`,
   * `request/header` (one per actual provider call), `request/context` (when the
   * context window of the route changes), `assistant/message`,
   * `tool/call`, `tool/result`, `step/end`, and `turn/end` events are appended
   * to the session log and mirrored live on the bus. A stopped answer with text
   * and no tool call whose last paragraph asks a question (`questionOf`) takes one
   * more step of the same turn with `toolChoice` forced to `ask_user` when the
   * tool is offered and a person can answer (`decideTurnQuestion`); a forced step
   * without a valid call opens the same card with the question text and puts the
   * typed answer in the history as a user message, and never ends the turn with
   * an error. Usage is summed across
   * steps in tokens. Turns of one session are serialized in call order: a turn
   * waits in the session queue until the previous turn settled, and a signal
   * already aborted (before or while queued) stores its input once without
   * calling the model. Provider and tool failures propagate to the caller and
   * leave the agent in the `error` state. Once this settles the turn does not run
   * any more, also when its `turn/end` could not be written.
 * @param {string} sessionId - the session to run against.
 * @param {string | Object} input - raw text or `{ content, id?, message? }`.
 * @param {AgentTurnOptions} options - per-turn overrides; defaults to `{}`.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {Promise<AgentTurnResult>} the turn outcome with events, usage, and response.
 * @throws {HarnessError} when the session id is empty or no model can be resolved.
 * @throws {SessionNotFoundError} `404` when the conversation does not exist or was deleted; a turn never creates one.
 * @method
 */
  async runTurn(
    sessionId: string,
    input: string | { content: string; id?: string; message?: LlmMessage },
    options: AgentTurnOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<AgentTurnResult> {
    if (!sessionId) {
      throw new HarnessError("Agent turn requires a session id");
    }
    const target = await this.sessions
      .getSession(sessionId, ...args)
      .catch(() => undefined);
    if (target?.room) {
      throw new HarnessError(
        "A room answers through its agents: name one with @.",
        "RoomTurnError",
        409
      );
    }
    // Whoever starts it, the turn can be stopped from its session, by the id of its input.
    const inputId =
      (typeof input === "string" ? undefined : input.message?.id ?? input.id) ??
      `user-${randomUUID()}`;
    if (options.signal?.aborted) {
      return this.abortedTurn(sessionId, input, inputId, options, ...args);
    }
    return this.enqueueSessionTurn(sessionId, async () => {
      if (options.signal?.aborted) {
        return this.abortedTurn(sessionId, input, inputId, options, ...args);
      }
      // Its input is not stored: who asked for it, such as a schedule, asks again after the restart.
      if (this.sessions.isClosing()) {
        return this.cancelledResult(sessionId, options, [], ...args);
      }
      const controller = new AbortController();
      const stop = (): void => controller.abort(options.signal?.reason);
      options.signal?.addEventListener("abort", stop, { once: true });
      const release = this.sessions.beginTurn(sessionId, controller, inputId);
      try {
        return await this.runRegisteredTurn(
          sessionId,
          typeof input === "string"
            ? { content: input, id: inputId }
            : { ...input, id: inputId },
          { ...options, signal: controller.signal },
          ...args
        );
      } finally {
        options.signal?.removeEventListener("abort", stop);
        release();
      }
    });
  }

  /**
   * @description Stop every turn because the server closes
   * @summary Aborts the running turns, lets no other begin and waits until they stored what they had.
   * Their `turn/end` is not written, so a restart finds them interrupted and can go on.
   * @param {number} [timeoutMs] - longest wait, for a tool that ignores the stop.
   * @return {Promise<void>} resolves when no turn runs, or after the wait.
   * @method
   * @memberOf AgentLoopService
   */
  async closeTurns(timeoutMs = CLOSE_TURNS_TIMEOUT_MS): Promise<void> {
    this.sessions.closeTurns();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let late = false;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        late = true;
        resolve();
      }, timeoutMs);
    });
    while (this.turnQueues.size > 0 && !late) {
      await Promise.race([Promise.all(this.turnQueues.values()), limit]);
      // The queue forgets a turn, and a waiting message takes its place, just after it settled.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    clearTimeout(timer);
  }

  /** Serializes turns of one session so only one turn owns its log at a time. */
  private enqueueSessionTurn<T>(
    sessionId: string,
    run: () => Promise<T>
  ): Promise<T> {
    const previous = this.turnQueues.get(sessionId) ?? Promise.resolve();
    const result = previous.then(run, run);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.turnQueues.set(sessionId, tail);
    void tail.finally(() => {
      if (this.turnQueues.get(sessionId) === tail) {
        this.turnQueues.delete(sessionId);
      }
    });
    return result;
  }

  /** Stores the input once and reports an already-aborted turn. */
  private async abortedTurn(
    sessionId: string,
    input: string | { content: string; id?: string; message?: LlmMessage },
    inputId: string,
    options: AgentTurnOptions,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentTurnResult> {
    const content = typeof input === "string" ? input : input.content;
    if (typeof content !== "string") {
      throw new HarnessError("Agent input content must be a string");
    }
    const message: LlmMessage =
      typeof input === "string"
        ? { id: inputId, role: "user", content }
        : input.message ?? { id: inputId, role: "user", content };
    const events: SessionEvent[] = [];
    const existing = await this.sessions
      .history(sessionId, ...args)
      .catch(() => [] as SessionEvent[]);
    let stored = existing.find(
      (event) =>
        event.type === "user/message" &&
        (event.id === message.id || event.payload?.["id"] === message.id)
    );
    if (!stored) {
      stored = await this.sessions.append(
        sessionId,
        "user/message",
        // No turn tells that it was stopped, so the message does.
        { ...message, stopped: true } as unknown as Record<string, any>,
        ...args
      );
    }
    if (stored) events.push(stored);
    return this.cancelledResult(sessionId, options, events, ...args);
  }

  /** The result of a turn that never began. */
  private cancelledResult(
    sessionId: string,
    options: AgentTurnOptions,
    events: SessionEvent[],
    ...args: MaybeContextualArg<any>
  ): AgentTurnResult {
    return {
      agent:
        this.agents.get(sessionId) ??
        this.createAgent({ sessionId, model: options.model }, ...args),
      turnId: "",
      events,
      usage: zeroUsage(),
      finishReason: "aborted",
      cancelled: true,
      steps: 0,
    };
  }

  /** Runs a turn that its session knows and can stop. */
  private async runRegisteredTurn(
    sessionId: string,
    input: { content: string; id?: string; message?: LlmMessage },
    options: AgentTurnOptions,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentTurnResult> {
    const { log } = (await this.logCtx(args, "runTurn", true)).for(
      this.runTurn
    );
    const session = await this.sessions.getSession(sessionId, ...args);
    let agentRuntime: AgentRuntime | undefined;
    if (session.agentProfileId) {
      const profiles = tryService<AgentProfileService>(
        "harness-agent-profiles"
      );
      if (!profiles) {
        throw new HarnessError(
          `The agent profile service is unavailable for session "${sessionId}"`,
          "AgentProfileUnavailableError",
          503
        );
      }
      agentRuntime = await profiles.runtimeOfSession(session, ...args);
    }
    if (agentRuntime?.approvalMode) {
      await tryService<PermissionPresetService>(
        "harness-permissions"
      )?.startAgent(sessionId, agentRuntime.approvalMode, ...args);
    }
    // Without an override the turn runs where the session does: a resumed or
    // delegated turn must not move to the booted provider.
    const selector0 = this.llm instanceof LlmSelector ? this.llm : undefined;
    const kept =
      session.provider && session.model
        ? { provider: session.provider, model: session.model }
        : undefined;
    const read = kept && (selector0?.replacedSelection(kept) ?? kept);
    const stored = read && this.llm?.hasProvider(read.provider) ? read : undefined;
    const requestedModel = (():
      | string
      | AgentModelSelection
      | undefined => {
      if (!agentRuntime) {
        // A conversation that stores no provider stays on the one it used.
        return (
          options.model ??
          stored ??
          this.agents.get(sessionId)?.model ??
          session.model
        );
      }
      // Provider and model go in pairs: a model alone is not one of the agent's
      // provider, so the pair of the agent stands.
      if (typeof options.model === "object" && options.model.provider) {
        return options.model;
      }
      const route = agentRuntime.route;
      return route.model
        ? { provider: route.provider || undefined, model: route.model }
        : undefined;
    })();
    const llm = await this.resolveLlm(options, ...args);
    const model = this.normalizeModel(
      requestedModel ?? stored ?? session.model ?? llm.modelName
    );
    if (!model) {
      throw new HarnessError(
        `Cannot run a turn for session "${sessionId}" without a model`
      );
    }
    const selector = llm instanceof LlmSelector ? llm : undefined;
    const named = {
      provider:
        model.provider ??
        (selector && selector.ready ? selector.provider : "custom"),
      model: model.model,
    };
    const primary: LlmSelection = {
      ...(selector?.replacedSelection(named) ?? named),
      role: "primary",
    };
    const narrowedAgent = Boolean(
      agentRuntime &&
        (agentRuntime.toolsMode !== "all" || agentRuntime.skills.length > 0)
    );
    if (
      agentRuntime &&
      narrowedAgent &&
      providerOwnTools(llm, primary.provider)
    ) {
      throw new HarnessError(
        `Agent "${agentRuntime.agentId}" cannot run on provider "${primary.provider}": that program runs its own tools, and the agent chose a list of tools or skills that cannot be handed to it`,
        "AgentOwnToolsError",
        400
      );
    }
    const registeredTools = this.tools.list(...args).map((tool) => tool.name);
    const canonicalOf = (name: string): string =>
      this.tools.get(name, ...args)?.name ?? name;
    const allowedToolNames = agentRuntime
      ? agentToolNames(agentRuntime, registeredTools, canonicalOf, options.toolNames)
      : options.toolNames
        ? [...new Set(options.toolNames.map(canonicalOf))]
        : undefined;
    const effectiveReserves =
      options.reserves ??
      (agentRuntime && agentRuntime.reserves.length > 0
        ? agentRuntime.reserves
        : undefined);
    const effectiveMaxTokens = agentRuntime
      ? Math.min(
          agentOutputLimit(
            agentRuntime.maxTokens,
            options.maxTokens ?? AGENT_DEFAULT_MAX_OUTPUT_TOKENS
          ),
          options.maxTokens ?? Number.POSITIVE_INFINITY
        )
      : options.maxTokens;
    const effectiveSystemPrompt =
      options.systemPrompt !== undefined
        ? options.systemPrompt
        : agentRuntime?.systemPrompt;
    const skipSelection =
      agentRuntime && narrowedAgent
        ? (selection: LlmSelection): string | undefined =>
            providerOwnTools(llm, selection.provider)
              ? `Skipped reserve "${selection.provider}/${selection.model}": that program runs its own tools, and the agent chose a list of tools or skills that cannot be handed to it`
              : undefined
        : undefined;
    const agent = this.createAgent(
      {
        id: agentRuntime?.agentId ?? options.agentId,
        sessionId,
        model,
      },
      ...args
    );
    agent.setStatus("running");
    agent.model = model;
    const entry = agent.enqueue(input);
    const turnId = randomUUID();
    const runId = options.runId ?? turnId;
    const credentialScope = this.credentialScopeOf(options);
    // A turn without an explicit effort follows the runtime, then the session,
    // as the session already stores its provider and model.
    const reasoningEffort =
      options.reasoningEffort ??
      (agentRuntime?.effort as LlmReasoningRequest["effort"] | undefined) ??
      ((session as { reasoningEffort?: string }).reasoningEffort as
        | LlmReasoningRequest["effort"]
        | undefined);
    /** The provider the last request went to; a stopped answer never returns its own. */
    let usedSelection: LlmSelection | undefined;
    const maxSteps =
      options.maxSteps ??
      (agentRuntime ? AGENT_DEFAULT_MAX_STEPS : this.maxSteps);
    const events: SessionEvent[] = [];
    const usage = zeroUsage();
    let finishReason: LlmFinishReason = "stop";
    let response: LlmResponse | undefined;
    let steps = 0;
    let cancelled = false;
    let inputCommitted = false;
    let requestPrepared = false;
    let turnStarted = false;
    let turnEnded = false;
    /** Recorded once per turn when a cheaper reserve answers near a budget alert. */
    let budgetFallbackRecorded = false;
    let committedSystem: string | undefined;
    let windowRoute: string | undefined;
    let continuations = 0;
    let turnToolNames = allowedToolNames;
    let nextForcedTool: string | undefined;
    let forcedQuestionText: string | undefined;
    let questionSuppressed = false;
    let fallbackAnswers = 0;
    const attachmentCache = createAttachmentTurnCache();
    const closing = (): boolean => options.signal?.reason === SERVER_CLOSING;

    const append = async (
      type: string,
      payload: Record<string, any>
    ): Promise<SessionEvent> => {
      const event = await this.sessions.append(
        sessionId,
        type,
        payload,
        ...args
      );
      events.push(event);
      return event;
    };
    const emit = async (
      type: string,
      payload: Record<string, any>,
      ts?: number
    ): Promise<void> => {
      const frame =
        payload && typeof payload === "object"
          ? {
              sessionId,
              turnId,
              ts: typeof ts === "number" ? ts : Date.now(),
              ...payload,
            }
          : payload;
      await this.bus.dispatch(type, frame, ...args);
    };
    const appendAndEmit = async (
      type: string,
      payload: Record<string, any>
    ): Promise<SessionEvent> => {
      const event = await append(type, payload);
      await emit(type, withoutProviderReplay(payload), event.ts);
      return event;
    };
    let partial: PartialTextState | undefined;
    let partialUsage: LlmUsage | undefined;
    const resetPartial = (): void => {
      if (partial) partial.blocks.length = 0;
      partialUsage = undefined;
    };
    const clearPartial = (): void => {
      if (partial && this.partials.get(sessionId) === partial) {
        this.partials.delete(sessionId);
      }
      partial = undefined;
    };
    const collectPartial = (chunk: LlmStreamChunk): void => {
      if (!partial) return;
      if (chunk.type === "text-delta" || chunk.type === "reasoning-delta") {
        const kind = chunk.type === "text-delta" ? "text" : "reasoning";
        const last = partial.blocks.at(-1);
        if (last?.type === kind) last.text += chunk.text;
        else partial.blocks.push({ type: kind, text: chunk.text });
        return;
      }
      if (chunk.type === "usage") partialUsage = { ...chunk.usage };
    };
    /**
     * Opens the same question card the tool opens, for a question the forced
     * step did not deliver as a valid call. The answer enters the history as a
     * user message, which every provider accepts; a cancelled or unavailable
     * card ends the turn with the text already shown, never with an error.
     */
    const askFallbackQuestion = async (
      question: string
    ): Promise<boolean> => {
      const interactions = tryService<InteractionService>(
        "harness-interactions"
      );
      if (!interactions) {
        questionSuppressed = true;
        return false;
      }
      let result: Awaited<ReturnType<InteractionService["askQuestions"]>>;
      try {
        result = await interactions.askQuestions(
          sessionId,
          [{ question }],
          options.signal ? { signal: options.signal } : {},
          ...args
        );
      } catch (error: unknown) {
        questionSuppressed = true;
        if (error instanceof InteractionCancelledError && options.signal?.aborted) {
          cancelled = true;
        }
        if (
          !(error instanceof InteractionCancelledError) &&
          !(error instanceof InteractionDelegatedError) &&
          !(error instanceof QuestionUnavailableError)
        ) {
          log.warn(
            `The question card of session "${sessionId}" could not be answered`,
            error
          );
        }
        return false;
      }
      const answer = answerTextOf(result.answers[0]);
      if (answer.trim().length === 0) {
        questionSuppressed = true;
        return false;
      }
      fallbackAnswers += 1;
      await appendAndEmit("developer/message", {
        turnId,
        message: {
          id: `question-answer-${turnId}-${fallbackAnswers}`,
          role: "user",
          content: `The user answered your question "${question}": ${answer}`,
        },
      });
      return true;
    };

    try {
      const turnStart = {
        turnId,
        agentId: agent.id,
        sessionId,
        model,
        inputId: entry.id,
      };
      await appendAndEmit("turn/start", turnStart);
      turnStarted = true;
      const firstSeq = events[0]?.seq ?? 0;

      while (steps < maxSteps) {
        const step = steps;
        const stepId = `${turnId}:${step}`;
        const forcedTool = nextForcedTool;
        nextForcedTool = undefined;
        const stepStart = {
          turnId,
          step,
          stepId,
          agentId: agent.id,
          sessionId,
          model,
        };
        const stepStartEvent = await appendAndEmit("step/start", stepStart);
        partial = {
          stepId,
          startSeq: stepStartEvent.seq,
          pieces: 0,
          blocks: [],
        };
        this.partials.set(sessionId, partial);

        const assembly = await this.prompts.assemble(
          {
            sessionId,
            agentId: agent.id,
            toolNames: allowedToolNames,
            signal: options.signal,
            ...(agentRuntime
              ? {
                  projectInstructions: agentRuntime.projectInstructions,
                  rules: agentRuntime.rules,
                }
              : {}),
          },
          ...args
        );
        const history = await this.sessions.deriveMessages(sessionId, ...args);
        let request: LlmRequest = {
          model: model.model,
          messages: history,
          tools: assembly.tools,
          sessionId,
          signal: options.signal,
          ...(effectiveSystemPrompt
            ? { agentInstructions: effectiveSystemPrompt }
            : {}),
          ...(agentRuntime
            ? { projectInstructions: agentRuntime.projectInstructions }
            : {}),
          ...(reasoningEffort
            ? { reasoning: { effort: reasoningEffort } }
            : {}),
          ...(effectiveMaxTokens !== undefined
            ? { maxTokens: effectiveMaxTokens }
            : {}),
          ...(options.fastMode === true ? { fastMode: true } : {}),
          ...(credentialScope ? { credentialScope } : {}),
        };
        const preStep = await this.bus.dispatch<StepPrePayload>(
          "agent/pre-step",
          {
            assembly,
            request,
            sessionId,
            agentId: agent.id,
            turnId,
            step,
            model,
            ...(agentRuntime ? { useMemory: agentRuntime.useMemory } : {}),
            ...(step === 0 ? { input: entry.message } : {}),
          },
          ...args
        );
        if ((preStep as { kind?: unknown } | undefined)?.kind === "reject") {
          // A pre-step guard refused this step: end the turn without a model call.
          cancelled = true;
          finishReason = "aborted";
          clearPartial();
          await appendAndEmit("step/end", {
            turnId,
            step,
            stepId,
            cancelled: true,
          });
          break;
        }
        const effective: StepPrePayload = {
          ...preStep,
          assembly: preStep?.assembly ?? assembly,
          request: preStep?.request ?? request,
        };
        if (step === 0 && allowedToolNames !== undefined) {
          turnToolNames = effective.assembly.tools.map((tool) => tool.name);
        }
        if (effective.request.tools === request.tools) {
          effective.request = {
            ...effective.request,
            tools: effective.assembly.tools,
          };
        }

        if (!inputCommitted) {
          const message = entry.message;
          const goalSourced =
            (message as { source?: { kind?: string } }).source?.kind === "goal";
          if (options.inputGuard || goalSourced) {
            let allowed = true;
            let stored: SessionEvent | undefined;
            let emitStored = true;
            await this.sessions.runInAppendQueue(
              sessionId,
              async (append) => {
                if (options.inputGuard) {
                  allowed = await options.inputGuard(message);
                  if (!allowed) return;
                }
                emitStored = !options.signal?.aborted;
                stored = await append("user/message", message);
              },
              ...args
            );
            if (!allowed) {
              cancelled = true;
              finishReason = "aborted";
              clearPartial();
              await appendAndEmit("step/end", {
                turnId,
                step,
                stepId,
                cancelled: true,
              });
              break;
            }
            if (stored) {
              events.push(stored);
              if (emitStored) {
                await emit(
                  "user/message",
                  withoutProviderReplay(message) as Record<string, any>,
                  stored.ts
                );
              }
            }
          } else if (options.signal?.aborted) {
            await append("user/message", entry.message);
          } else {
            await appendAndEmit("user/message", entry.message);
          }
          inputCommitted = true;
          options.onInputCommitted?.();
        }
        if (options.signal?.aborted) {
          cancelled = true;
          finishReason = "aborted";
          clearPartial();
          await appendAndEmit("step/end", {
            turnId,
            step,
            stepId,
            cancelled: true,
          });
          break;
        }

        if (!requestPrepared) {
          if (effective.assembly.system) {
            const systemMessage = {
              id: `system-${turnId}`,
              role: "system" as const,
              content: effectiveSystemPrompt
                ? `${effective.assembly.system}\n\n${effectiveSystemPrompt}`
                : effective.assembly.system,
            };
            committedSystem = systemMessage.content;
            const sections = renderPromptSections({
              sections: effective.assembly.sections,
              variables: effective.assembly.variables,
            });
            const systemPayload = {
              message: systemMessage,
              ...(sections.length > 0 ? { sections } : {}),
            };
            await appendAndEmit("system/message", systemPayload);
          }
          requestPrepared = true;
          effective.request = {
            ...effective.request,
            messages: await this.sessions.deriveMessages(sessionId, ...args),
          };
        }

        const prepared = await this.bus.dispatch<LlmRequest>(
          "agent/request",
          effective.request,
          ...args
        );
        const contextual = await this.bus.dispatch<LlmRequest>(
          LATEST_REMINDER_REQUEST_CHANNEL,
          prepared,
          ...args
        );
        const maxTokens = maxTokensOf(contextual?.maxTokens, effectiveMaxTokens);
        request = {
          ...contextual,
          model: contextual?.model ?? model.model,
          sessionId,
          signal: options.signal,
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          ...(credentialScope ? { credentialScope } : {}),
          ...(forcedTool
            ? {
                toolChoice: {
                  type: "function" as const,
                  function: { name: forcedTool },
                },
              }
            : {}),
        };

        const recordRequestHeader = async (
          selection: LlmSelection,
          scopedRequest: LlmRequest
        ): Promise<void> => {
          try {
            await this.bus.dispatch<ProviderCallPayload>(
              PROVIDER_CALL_CHANNEL,
              {
                sessionId,
                agentId: agent.id,
                turnId,
                runId,
                provider: selection.provider,
                model: selection.model,
                ...(options.signal ? { signal: options.signal } : {}),
              },
              ...args
            );
          } catch (error: unknown) {
            throw noFallbackError(error);
          }
          const payload = buildRequestHeaderPayload({
            turnId,
            step,
            stepId,
            agentId: agent.id,
            sessionId,
            provider: selection.provider,
            model: selection.model,
            request: scopedRequest,
            committedSystem,
          });
          usedSelection = selection;
          resetPartial();
          await appendAndEmit(
            "request/header",
            payload as unknown as Record<string, any>
          );
          // The window belongs to the provider and the model, not to the model id
          // alone. The log states it only when it is not what the session has.
          const route = `${selection.provider}/${selection.model}`;
          if (route === windowRoute) return;
          windowRoute = route;
          const contextWindow =
            selector?.contextWindow(selection.provider, selection.model) ??
            resolveContextWindow(selection.model);
          const known = await this.meter.pressure(sessionId, ...args);
          if (known.contextWindow !== contextWindow) {
            await appendAndEmit("request/context", {
              turnId,
              stepId,
              contextWindow,
            });
          }
        };

        let stepPrimary: LlmSelection = primary;
        let stepReserves = effectiveReserves;
        let routed: ProviderRoutePayload | undefined;
        try {
          routed = await this.bus.dispatch<ProviderRoutePayload>(
            PROVIDER_ROUTE_CHANNEL,
            {
              sessionId,
              agentId: agent.id,
              turnId,
              runId,
              provider: primary.provider,
              model: primary.model,
              reserves: [...(effectiveReserves ?? [])],
            },
            ...args
          );
        } catch (error: unknown) {
          log.warn("The routing question before the call failed; the step goes on", {
            sessionId,
            turnId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        const use = routed?.use;
        if (
          use &&
          effectiveReserves?.some(
            (reserve) =>
              reserve.provider === use.provider &&
              reserve.model === use.model
          )
        ) {
          const chosen: LlmSelection = {
            provider: use.provider,
            model: use.model,
            role: "cheap",
          };
          if (!budgetFallbackRecorded) {
            budgetFallbackRecorded = true;
            try {
              await this.routing?.recordFallback(
                {
                  requestedRole: "primary",
                  from: primary,
                  to: chosen,
                  reason: "budget",
                  sessionId,
                  agentId: agent.id,
                  at: Date.now(),
                },
                ...args
              );
            } catch (error: unknown) {
              log.warn("Could not record the budget fallback", {
                sessionId,
                turnId,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
          stepPrimary = chosen;
          stepReserves = [
            { provider: primary.provider, model: primary.model },
            ...(effectiveReserves ?? []).filter(
              (reserve) =>
                !(
                  reserve.provider === use.provider &&
                  reserve.model === use.model
                )
            ),
          ];
        }
        resetPartial();
        try {
          const streamed = await this.streamWithFallback(
            request,
            async (chunk) => {
              collectPartial(chunk);
              if (partial) partial.pieces += 1;
              await emit("llm/stream", {
                chunk,
                ...(partial ? { piece: partial.pieces } : {}),
                turnId,
                stepId,
                agentId: agent.id,
                sessionId,
              });
              await options.onChunk?.(chunk);
            },
            llm,
            stepPrimary,
            sessionId,
            agent.id,
            recordRequestHeader,
            attachmentCache,
            stepReserves,
            options.wrapClient,
            skipSelection,
            ...args
          );
          response = streamed.response;
          usedSelection = streamed.selection;
        } catch (error) {
          if (options.signal?.aborted) {
            cancelled = true;
            finishReason = "aborted";
            const content = (partial?.blocks ?? [])
              .filter((block) => block.text.trim().length > 0)
              .map((block) => ({ ...block }));
            if (content.length > 0) {
              const reasoning = content
                .filter((block) => block.type === "reasoning")
                .map((block) => block.text)
                .join("");
              const interruptedMessage: LlmMessage = {
                id: `assistant-${randomUUID()}`,
                role: "assistant",
                content,
                ...(reasoning ? { reasoningContent: reasoning } : {}),
              };
              const attributedProvider =
                usedSelection && usedSelection.provider !== "custom"
                  ? usedSelection.provider
                  : model.provider ??
                    (selector && selector.ready ? selector.provider : undefined);
              const attributedModel = usedSelection?.model ?? model.model;
              await appendAndEmit("assistant/message", {
                message: interruptedMessage,
                interrupted: true,
                finishReason: "aborted",
                stepId,
                ...(attributedProvider ? { provider: attributedProvider } : {}),
                model: attributedModel,
                agentId: agent.id,
                runId,
                sessionId,
                ...(options.projectId ? { projectId: options.projectId } : {}),
                ...(options.taskId ? { taskId: options.taskId } : {}),
                ...(options.attempt ? { attempt: options.attempt } : {}),
                ...(options.blockId ? { blockId: options.blockId } : {}),
                ...(partialUsage ? { usage: partialUsage } : {}),
              });
              if (partialUsage) addUsage(usage, partialUsage);
            } else if (partialUsage) {
              addUsage(usage, partialUsage);
            }
            clearPartial();
            await appendAndEmit("step/end", {
              turnId,
              step,
              stepId,
              cancelled: true,
              error:
                error instanceof Error ? error.message : String(error),
            });
            break;
          }
          if (forcedTool) {
            // The provider refused the forced choice (for example thinking with a forced
            // tool): keep the text already shown, close the step and open the card.
            const content = (partial?.blocks ?? [])
              .filter((block) => block.text.trim().length > 0)
              .map((block) => ({ ...block }));
            if (content.length > 0) {
              const reasoning = content
                .filter((block) => block.type === "reasoning")
                .map((block) => block.text)
                .join("");
              const keptMessage: LlmMessage = {
                id: `assistant-${randomUUID()}`,
                role: "assistant",
                content,
                ...(reasoning ? { reasoningContent: reasoning } : {}),
              };
              await appendAndEmit("assistant/message", {
                message: keptMessage,
                interrupted: true,
                finishReason: "error",
                stepId,
                model: model.model,
                agentId: agent.id,
                runId,
                sessionId,
                ...(partialUsage ? { usage: partialUsage } : {}),
              });
            }
            if (partialUsage) addUsage(usage, partialUsage);
            clearPartial();
            await appendAndEmit("step/end", {
              turnId,
              step,
              stepId,
              finishReason: "error",
              error: error instanceof Error ? error.message : String(error),
            });
            steps += 1;
            if (options.signal?.aborted) {
              cancelled = true;
              forcedQuestionText = undefined;
              break;
            }
            const answered = forcedQuestionText
              ? await askFallbackQuestion(forcedQuestionText)
              : false;
            forcedQuestionText = undefined;
            if (answered) {
              if (steps >= maxSteps) {
                finishReason = "max-steps";
                log.warn(`Agent turn hit the ${maxSteps}-step limit`, {
                  sessionId,
                  turnId,
                });
                break;
              }
              continue;
            }
            if (options.signal?.aborted) cancelled = true;
            break;
          }
          throw error;
        }

        addUsage(usage, response.usage);
        finishReason = response.finishReason;
        // A call the token limit cut must not run with the arguments that are left. None of
        // the answer's calls is kept: one without a result would refuse the next request.
        const cut =
          response.finishReason === "max-tokens"
            ? (response.message.toolCalls as LlmToolCall[] | undefined)?.find(
                (call) => !isWhole(call.arguments)
              )
            : undefined;
        if (cut) {
          const { toolCalls: _dropped, ...message } = response.message;
          response = { ...response, message: message as LlmMessage };
        }
        const durableAssistant = toDurableAssistantMessage(response);
        const attributedProvider =
          usedSelection && usedSelection.provider !== "custom"
            ? usedSelection.provider
            : model.provider ??
              (selector && selector.ready ? selector.provider : undefined);
        const attributedModel = usedSelection?.model ?? model.model;
        const assistantPayload = {
          message: durableAssistant,
          usage: response.usage,
          finishReason: response.finishReason,
          stepId,
          ...(attributedProvider ? { provider: attributedProvider } : {}),
          model: attributedModel,
          agentId: agent.id,
          runId,
          sessionId,
          ...(options.projectId ? { projectId: options.projectId } : {}),
          ...(options.taskId ? { taskId: options.taskId } : {}),
          ...(options.attempt ? { attempt: options.attempt } : {}),
          ...(options.blockId ? { blockId: options.blockId } : {}),
        };
        await appendAndEmit("assistant/message", assistantPayload);

        const toolCalls = (response.message.toolCalls ?? []) as LlmToolCall[];
        const toolResults: ToolResult[] = [];
        if (toolCalls.length > 0) {
          const batch: ToolCall[] = toolCalls.map((call) =>
            this.toToolCall(call)
          );
          for (const call of batch) {
            const payload = {
              call,
              arguments: toolCalls.find((entry) => entry.id === call.id)
                ?.arguments,
              turnId,
              stepId,
              sessionId,
            };
            await appendAndEmit("tool/call", payload);
          }
          toolResults.push(
            ...(await this.tools.execute(
              sessionId,
              batch,
              {
                ...(options.toolLimits ?? {}),
                ...(options.signal ? { signal: options.signal } : {}),
                ...(turnToolNames !== undefined
                  ? { toolNames: turnToolNames }
                  : {}),
              },
              ...args
            ))
          );
          const resultTimestamps = new Map<string, number>();
          try {
            const persisted = await this.sessions.history(sessionId, ...args);
            for (let index = persisted.length - 1; index >= 0; index -= 1) {
              const entry = persisted[index];
              if (entry.type !== "tool/result") continue;
              const entryPayload = (entry.payload ?? {}) as Record<string, any>;
              const callId =
                entryPayload["call"]?.id ?? entryPayload["result"]?.callId;
              if (
                typeof callId === "string" &&
                !resultTimestamps.has(callId)
              ) {
                resultTimestamps.set(callId, entry.ts);
              }
            }
          } catch {
            // Frames fall back to emit time when the durable timestamp cannot be read.
          }
          for (const result of toolResults) {
            await emit(
              "tool/result",
              { result, turnId, stepId, sessionId },
              resultTimestamps.get(result.callId)
            );
          }
        }
        for (const call of toolCalls) {
          const result = toolResults.find((entry) => entry.callId === call.id);
          if (
            canonicalOf(call.name) === ASK_USER_TOOL_NAME &&
            result?.isError &&
            QUESTION_UNANSWERED_CODES.has(String(result.error?.code ?? ""))
          ) {
            // A card of this turn ended without an answer: no further card this turn.
            questionSuppressed = true;
          }
        }

        const stepEnd = {
          turnId,
          step,
          stepId,
          finishReason: response.finishReason,
          usage: response.usage,
          toolCalls: toolCalls.map((call) => call.id),
          toolResults: toolResults.map((result) => ({
            callId: result.callId,
            name: result.name,
            isError: result.isError,
          })),
        };
        clearPartial();
        await appendAndEmit("step/end", stepEnd);
        steps += 1;
        if (cut) {
          throw new LlmServiceError(
            `The answer stopped at the output token limit before the call to "${cut.name}" was complete, so it did not run. Raise "Max output tokens" of the model, or ask for less at once.`
          );
        }

        if (forcedTool) {
          const call = toolCalls.find(
            (entry) => canonicalOf(entry.name) === forcedTool
          );
          const result = call
            ? toolResults.find((entry) => entry.callId === call.id)
            : undefined;
          if (result && !result.isError) {
            // A valid call was answered: the normal tool flow lets the model go on.
          } else if (
            result?.isError &&
            QUESTION_UNANSWERED_CODES.has(String(result.error?.code ?? ""))
          ) {
            // The person cancelled or did not answer the card: no more card this turn.
            questionSuppressed = true;
          } else {
            if (options.signal?.aborted) {
              cancelled = true;
              forcedQuestionText = undefined;
              break;
            }
            const asked = messageContent(response.message);
            const question = questionOf(asked) ?? forcedQuestionText;
            const answered = question
              ? await askFallbackQuestion(question)
              : false;
            forcedQuestionText = undefined;
            if (!answered) {
              if (options.signal?.aborted) cancelled = true;
              break;
            }
            if (options.signal?.aborted) {
              cancelled = true;
              break;
            }
            if (steps >= maxSteps) {
              finishReason = "max-steps";
              log.warn(`Agent turn hit the ${maxSteps}-step limit`, {
                sessionId,
                turnId,
              });
              break;
            }
            continue;
          }
        }
        forcedQuestionText = undefined;

        const owesAnotherStep =
          response.finishReason === "tool-calls" &&
          toolCalls.length > 0 &&
          toolResults.length > 0;
        if (owesAnotherStep) {
          if (options.signal?.aborted) {
            cancelled = true;
            break;
          }
          if (steps >= maxSteps) {
            finishReason = "max-steps";
            log.warn(`Agent turn hit the ${maxSteps}-step limit`, {
              sessionId,
              turnId,
            });
            break;
          }
          continue;
        }
        if (options.signal?.aborted) {
          cancelled = true;
          break;
        }
        if (!forcedTool) {
          const ownTools = providerOwnTools(
            llm,
            usedSelection?.provider ?? primary.provider
          );
          let askable = false;
          if (!ownTools && !questionSuppressed) {
            const interactions = tryService<InteractionService>(
              "harness-interactions"
            );
            const source = (entry.message as { source?: { kind?: string } })
              .source?.kind;
            askable =
              source !== "schedule" &&
              interactions !== undefined &&
              (await interactions
                .canAskQuestions(sessionId, ...args)
                .catch(() => false));
          }
          const decision = decideTurnQuestion({
            text: messageContent(response.message),
            finishReason,
            toolCalls: toolCalls.length,
            aborted: options.signal?.aborted === true,
            cancelled,
            steps,
            maxSteps,
            offeredTools: (request.tools ?? []).map((tool) => tool.name),
            providerOwnTools: ownTools,
            askable,
            suppressed: questionSuppressed,
            questionCardOnQuestion: this.questionCardOnQuestion,
          });
          if (decision.force && decision.question) {
            nextForcedTool = ASK_USER_TOOL_NAME;
            forcedQuestionText = decision.question;
            continue;
          }
        }
        const stopPayload: AgentTurnStopPayload = {
          turnId,
          agentId: agent.id,
          sessionId,
          steps,
          finishReason,
          continuations,
        };
        const stopAnswer = await this.bus.dispatch<AgentTurnStopDecision>(
          TURN_STOP_DECISION_EVENT,
          stopPayload,
          ...args
        );
        const stopDecision =
          stopAnswer && stopAnswer !== stopPayload ? stopAnswer : undefined;
        if (stopDecision?.continue === true) {
          const cap =
            typeof stopDecision.maxContinuations === "number" &&
            Number.isFinite(stopDecision.maxContinuations) &&
            stopDecision.maxContinuations >= 0
              ? Math.floor(stopDecision.maxContinuations)
              : DEFAULT_MAX_STOP_CONTINUATIONS;
          if (continuations >= cap) {
            log.warn(
              `Agent turn reached the ${cap} stop continuation cap; ending the turn`,
              { sessionId, turnId, continuations }
            );
            break;
          }
          const reason =
            typeof stopDecision.reason === "string" &&
            stopDecision.reason.trim().length > 0
              ? stopDecision.reason
              : "continue: blocked by Stop hook";
          continuations += 1;
          await appendAndEmit("developer/message", {
            turnId,
            message: {
              id: `stop-${turnId}-${continuations}`,
              role: "user",
              content: reason,
            },
          });
          if (steps >= maxSteps) {
            finishReason = "max-steps";
            log.warn(`Agent turn hit the ${maxSteps}-step limit`, {
              sessionId,
              turnId,
            });
            break;
          }
          continue;
        }
        break;
      }

      await this.bus.dispatch(
        "agent/turn-stopping",
        {
          turnId,
          agentId: agent.id,
          sessionId,
          steps,
          finishReason,
          cancelled,
        },
        ...args
      );
      const turnEnd = {
        turnId,
        agentId: agent.id,
        sessionId,
        status: cancelled ? "cancelled" : "done",
        steps,
        finishReason,
        usage,
      };
      // After a close the turn stays open in the log: a restart finds it interrupted, not stopped.
      if (!closing()) await appendAndEmit("turn/end", turnEnd);
      turnEnded = true;
      const persisted = await this.sessions.history(sessionId, ...args);
      events.splice(
        0,
        events.length,
        ...persisted.filter((event) => event.seq >= firstSeq)
      );
      agent.setStatus(cancelled ? "stopped" : "idle");
      log.info(`Completed agent turn "${turnId}"`, {
        sessionId,
        steps,
        finishReason,
        cancelled,
      });
      return {
        agent,
        turnId,
        events,
        response,
        usage,
        finishReason,
        cancelled,
        steps,
      };
    } catch (error) {
      agent.setStatus(
        "error",
        error instanceof Error ? error.message : String(error)
      );
      log.error(`Agent turn "${turnId}" failed`, error);
      if (turnStarted && !turnEnded && !closing()) {
        try {
          const failedTurnEnd = {
            turnId,
            agentId: agent.id,
            sessionId,
            status: "failed" as const,
            steps,
            finishReason: "error" as const,
            usage,
            error: {
              name: error instanceof Error ? error.name : "Error",
              message: error instanceof Error ? error.message : String(error),
            },
          };
          await appendAndEmit("turn/end", failedTurnEnd);
          turnEnded = true;
        } catch (appendError: unknown) {
          log.error(
            `Agent turn "${turnId}" failed to record its failed turn/end`,
            appendError
          );
        }
      }
      throw error;
    } finally {
      clearPartial();
      this.partials.delete(sessionId);
      this.tracking.markTurnEnded(sessionId, turnId);
    }
  }

  private normalizeModel(
    value?: string | AgentModelSelection
  ): AgentModelSelection | undefined {
    if (!value) return undefined;
    if (typeof value === "string") {
      return value.length > 0 ? { model: value } : undefined;
    }
    return value.model ? value : undefined;
  }

  /**
   * @description Build the credential scope for a turn from its overrides.
   * @summary Copies only the scope fields the caller supplied, so an omitted
   * `organizationId` still defaults to the single organization inside the
   * resolver. Returns `undefined` when no scope was requested, which keeps the
   * process-wide default-org credential in effect.
   * @param {AgentTurnOptions} options - the turn's overrides.
   * @returns {LlmCredentialScope | undefined} the request scope, or
   * `undefined` when the turn carries none.
   * @private
   */
  private credentialScopeOf(
    options: AgentTurnOptions
  ): LlmCredentialScope | undefined {
    const { organizationId, projectId, workspaceId } = options;
    if (!organizationId && !projectId && !workspaceId) return undefined;
    return {
      ...(organizationId ? { organizationId } : {}),
      ...(projectId ? { projectId } : {}),
      ...(workspaceId ? { workspaceId } : {}),
    };
  }

  private async resolveLlm(
    options: AgentTurnOptions,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmServiceLike> {
    if (options.llm) return options.llm;
    await this.llm.ensureReady(...args);
    return this.llm;
  }

  /**
   * The request for one provider/model selection: the fast choice is kept only
   * while that selection's provider descriptor advertises the model as fast-capable.
   */
  private requestForSelection(
    request: LlmRequest,
    selection: LlmSelection,
    llm: LlmServiceLike
  ): LlmRequest {
    const { fastMode, ...rest } = request;
    const fast =
      fastMode === true &&
      (llm instanceof LlmSelector
        ? llm.supportsFast(selection.provider, selection.model)
        : true);
    return {
      ...rest,
      model: selection.model,
      ...(fast ? { fastMode: true } : {}),
    };
  }

  private async streamWithFallback(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    llm: LlmServiceLike,
    primary: LlmSelection,
    sessionId: string,
    agentId: string,
    recordHeader: (selection: LlmSelection, request: LlmRequest) => Promise<void>,
    attachmentCache: AttachmentTurnCache,
    reserves?: readonly { provider: string; model: string }[],
    wrapClient?: (client: LlmServiceLike) => LlmServiceLike,
    skipSelection?: (selection: LlmSelection) => string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{ response: LlmResponse; selection?: LlmSelection }> {
    const wrap = (client: LlmServiceLike): LlmServiceLike =>
      wrapClient ? wrapClient(client) : client;
    // A mock turn is answered by mock: no routing chain, and never by the
    // client the selector happens to have booted.
    if (primary.provider === "mock") {
      let client = llm;
      if (llm instanceof LlmSelector && llm.provider !== "mock") {
        if (!this.mock) {
          const mock = new MockLlmService();
          await mock.boot({ provider: "mock", model: primary.model });
          this.mock = mock;
        }
        client = this.mock;
      }
      const scoped = this.requestForSelection(request, primary, llm);
      await recordHeader(primary, scoped);
      const outbound = await this.resolveAttachmentBlocks(
        scoped,
        primary,
        llm,
        sessionId,
        attachmentCache,
        ...args
      );
      return {
        response: await wrap(client).stream(outbound, onChunk, ...args),
        selection: primary,
      };
    }
    // A turn that names another provider than the booted one (or one whose
    // saved settings changed) is sent through that provider's own client.
    const streamDirect = async (): Promise<{
      response: LlmResponse;
      selection?: LlmSelection;
    }> => {
      const direct =
        llm instanceof LlmSelector &&
        llm.ready &&
        llm.hasProvider(primary.provider) &&
        (primary.provider !== llm.provider || llm.hasOverride(primary.provider))
          ? wrap(await llm.clientFor(primary.provider, primary.model, ...args))
          : wrap(llm);
      const scoped = this.requestForSelection(request, primary, llm);
      await recordHeader(primary, scoped);
      const outbound = await this.resolveAttachmentBlocks(
        scoped,
        primary,
        llm,
        sessionId,
        attachmentCache,
        ...args
      );
      return {
        response: await direct.stream(outbound, onChunk, ...args),
        selection: primary,
      };
    };
    const routing = this.routing;
    if (!routing) return streamDirect();
    if (reserves === undefined) {
      let chain: LlmSelection[];
      try {
        chain = routing.chain("primary", { agentId }, primary);
      } catch {
        return streamDirect();
      }
      if (chain.length <= 1) return streamDirect();
    }
    const outcome = await routing.executeWithFallback<LlmResponse>(
      {
        requestedRole: "primary",
        scopes: { agentId },
        sessionId,
        agentId,
        selection: primary,
        ...(reserves !== undefined ? { reserves } : {}),
        execute: (selection) =>
          this.executeSelection(
            request,
            onChunk,
            llm,
            selection,
            recordHeader,
            sessionId,
            attachmentCache,
            wrapClient,
            skipSelection,
            ...args
          ).catch((error: unknown) => {
            if (request.signal?.aborted) throw noFallbackError(error);
            throw error;
          }),
      },
      ...args
    );
    return { response: outcome.result, selection: outcome.selection };
  }

  /**
   * @description Stream one selection of the turn's chain on its own client
   * @summary Never switches the active provider: the client comes from
   * {@link clientForSelection} and is wrapped by `wrapClient` when supplied. An
   * already-aborted turn fails before any call.
   * @param {LlmRequest} request - the turn's request before model scoping.
   * @param {LlmChunkHandler} onChunk - callback invoked for each stream chunk.
   * @param {LlmServiceLike} llm - the turn's LLM service.
   * @param {LlmSelection} selection - the provider and model to try.
   * @param {function(LlmSelection, LlmRequest): Promise<void>} recordHeader -
   * records the `request/header` and resets the partial text.
   * @param {string} sessionId - the conversation of the turn.
   * @param {AttachmentTurnCache} attachmentCache - per-turn attachment cache.
   * @param {function(LlmServiceLike): LlmServiceLike} [wrapClient] - optional
   * wrapper applied to the resolved client.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmResponse>} the completed response from that selection.
   * @throws {LlmServiceError} when the turn is already aborted.
   * @private
   */
  private async executeSelection(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    llm: LlmServiceLike,
    selection: LlmSelection,
    recordHeader: (selection: LlmSelection, request: LlmRequest) => Promise<void>,
    sessionId: string,
    attachmentCache: AttachmentTurnCache,
    wrapClient?: (client: LlmServiceLike) => LlmServiceLike,
    skipSelection?: (selection: LlmSelection) => string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse> {
    if (request.signal?.aborted) {
      throw noFallbackError(new LlmServiceError("LLM request was aborted"));
    }
    const skipReason = skipSelection?.(selection);
    if (skipReason) {
      throw new LlmServiceError(skipReason);
    }
    const scoped = this.requestForSelection(request, selection, llm);
    const client = await this.clientForSelection(llm, selection, ...args);
    await recordHeader(selection, scoped);
    const outbound = await this.resolveAttachmentBlocks(
      scoped,
      selection,
      llm,
      sessionId,
      attachmentCache,
      ...args
    );
    return (wrapClient ? wrapClient(client) : client).stream(
      outbound,
      onChunk,
      ...args
    );
  }

  /**
   * @description The provider client that serves one selection
   * @summary Uses the selector's active client when the selection is its own
   * provider, or a separately booted client for another provider or an
   * override, so a reserve never restarts the provider of other turns. A plain
   * {@link LlmServiceLike} (a caller-supplied model) serves every selection.
   * @param {LlmServiceLike} llm - the turn's LLM service.
   * @param {LlmSelection} selection - the provider and model to serve.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmServiceLike>} the client for this selection.
   * @private
   */
  private async clientForSelection(
    llm: LlmServiceLike,
    selection: LlmSelection,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmServiceLike> {
    if (llm instanceof LlmSelector) {
      if (!llm.ready) await llm.ensureReady(...args);
      return llm.clientFor(selection.provider, selection.model, ...args);
    }
    return llm;
  }

  /**
   * @description Expand the durable attachment references of a request into provider content blocks
   * @summary Runs after the `request/header` snapshot is recorded, so the
   * durable log keeps references and never the bytes. An image becomes a data
   * URL for a model that reads images, or the text-only placeholder when the
   * provider declares `vision: false`; a text file becomes text with its
   * content; any other file becomes a handle stating its contents cannot be
   * read. A request without attachment blocks is returned unchanged.
   * @param {LlmRequest} request - the request scoped to the provider/model selection.
   * @param {LlmSelection} selection - the provider and model the request goes to.
   * @param {LlmServiceLike} llm - the active LLM service, read for model capabilities.
   * @param {...MaybeContextualArg} args - request-scoped decaf context carrying the attachment owner.
   * @return {Promise<LlmRequest>} the request whose user messages carry resolved blocks.
   * @private
   */
  private async resolveAttachmentBlocks(
    request: LlmRequest,
    selection: LlmSelection,
    llm: LlmServiceLike,
    sessionId: string,
    attachmentCache: AttachmentTurnCache,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmRequest> {
    const messages = request.messages ?? [];
    if (!hasDurableAttachmentBlocks(messages)) return request;
    const vision =
      llm instanceof LlmSelector
        ? llm.providerDescriptor(selection.provider)?.modelCapabilities?.[
            selection.model
          ]?.vision
        : undefined;
    const hasFileTools = (request.tools ?? []).some((tool) =>
      FILE_READING_TOOL_NAMES.has(tool.name)
    );
    const options = {
      acceptImages: vision !== false,
      hasFileTools,
      sessionId,
      cache: attachmentCache,
    };
    const attachments = tryService<AttachmentService>("harness-attachments");
    const resolved =
      attachments?.isReady === true
        ? await attachments.resolveForRequest(messages, options, ...args)
        : await expandAttachmentBlocks(messages, {
            acceptImages: options.acceptImages,
            hasFileTools: options.hasFileTools,
            read: () =>
              Promise.reject(new Error("attachment storage is unavailable")),
          });
    return { ...request, messages: resolved };
  }

  private toToolCall(call: LlmToolCall): ToolCall {
    return {
      id: call.id,
      name: call.name,
      args: parseToolArguments(call.arguments),
    };
  }
}

/**
 * @description The output token limit for one request of a turn
 * @summary Keeps the smaller of the request's existing limit and the turn's
 * limit; returns whichever is present when only one is set.
 * @param {number} [requested] - the limit already on the request.
 * @param {number} [limit] - the limit the turn's options named.
 * @return {number | undefined} the limit to send, or `undefined` when neither
 * limit is set.
 */
function maxTokensOf(
  requested: number | undefined,
  limit: number | undefined
): number | undefined {
  if (requested === undefined) return limit;
  if (limit === undefined) return requested;
  return Math.min(requested, limit);
}

/**
 * @description Tools offered to an agent turn: the mode of the agent, without the delegation
 * tools of another conversation, plus the one of the run itself.
 * @param {AgentRuntime} runtime - what the agent is when it runs.
 * @param {readonly string[]} registered - canonical names registered in the registry.
 * @param {function(string): string} canonicalOf - resolves an alias to its canonical name.
 * @param {readonly string[]} [extra] - the delegate tool the run itself registered.
 * @return {string[]} the tool names of the turn.
 * @function agentToolNames
 */
function agentToolNames(
  runtime: AgentRuntime,
  registered: readonly string[],
  canonicalOf: (name: string) => string,
  extra: readonly string[] | undefined
): string[] {
  const registeredSet = new Set(registered);
  const chosen = runtime.tools
    .map(canonicalOf)
    .filter((name) => registeredSet.has(name));
  let names: string[];
  if (runtime.toolsMode === "all") {
    names = [...registered];
  } else if (runtime.toolsMode === "except") {
    const excluded = new Set(chosen);
    names = registered.filter((name) => !excluded.has(name));
  } else {
    names = chosen;
  }
  names = names.filter((name) => !isAgentDelegationToolName(name));
  for (const raw of extra ?? []) {
    const name = canonicalOf(raw);
    if (registeredSet.has(name) && isAgentDelegationToolName(name)) {
      if (!names.includes(name)) names.push(name);
    }
  }
  if (
    runtime.skills.length > 0 &&
    registeredSet.has(SKILL_TOOL_NAME) &&
    !names.includes(SKILL_TOOL_NAME)
  ) {
    names.push(SKILL_TOOL_NAME);
  }
  return [...new Set(names)];
}

/**
 * @description Mark a failure so the routing chain does not try a reserve
 * @summary Keeps an object error as it is, adding `noFallback: true`, and
 * wraps a non-object failure in a {@link LlmServiceError} marked the same way.
 * @param {unknown} error - the failure to mark.
 * @return {unknown} the marked failure.
 */
function noFallbackError(error: unknown): unknown {
  if (error && (typeof error === "object" || typeof error === "function")) {
    return Object.assign(error as object, { noFallback: true });
  }
  return Object.assign(new LlmServiceError("LLM request was aborted"), {
    noFallback: true,
  });
}

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}
