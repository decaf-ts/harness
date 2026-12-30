import type { SessionEvent } from "../../../shared/session/models";
import type { AgentModelSelection } from "../agent/Agent";
import type { LlmServiceLike } from "../agent/AgentLoopService";

/**
 * Provider name for spawning a fresh-context subagent.
 */
export const SPAWN_PROVIDER_NAME = "spawn";
/**
 * Provider name for forking the parent context into a subagent.
 */
export const FORK_PROVIDER_NAME = "fork";

/**
 * Version of the persisted subagent descriptor shape.
 */
export const SUBAGENT_DESCRIPTOR_VERSION = 1;

/**
 * How a subagent inherits the parent context.
 */
export type SubagentContextMode = "spawn" | "fork";

/**
 * Capabilities advertised by a subagent provider.
 */
export interface SubagentCapabilities {
  depthLimit: boolean;
  agentOptions: boolean;
  agentPreset: boolean;
  outputSchema: boolean;
}

/**
 * One seed event injected into a child session.
 */
export interface SubagentSeedEvent {
  type: string;
  payload: Record<string, any>;
}

/**
 * Context handed to a subagent provider before a run.
 */
export interface SubagentPrepareContext {
  parentSessionId: string;
  childSessionId: string;
  prompt: string;
  parentHistory: SessionEvent[];
}

/**
 * Result of preparing a subagent run.
 */
export interface SubagentPrepareResult {
  seed?: SubagentSeedEvent[];
}

/**
 * Provider contract for spawning or forking subagents.
 */
export interface SubagentProvider {
  readonly name: string;
  readonly context: SubagentContextMode;
  readonly inheritsParentContext: boolean;
  /**
   * Whether children created by this provider can be resumed with
   * `SubagentService.continue(...)`. A provider that does not declare `true`
   * rejects continuation with `UNSUPPORTED_CAPABILITY`; the built-in spawn and
   * fork providers both declare `true`.
   */
  readonly continuable: boolean;
  readonly capabilities: SubagentCapabilities;
  prepare(
    context: SubagentPrepareContext
  ): Promise<SubagentPrepareResult> | SubagentPrepareResult;
}

/**
 * Request to start a subagent run.
 */
export interface SubagentStartRequest {
  parentSessionId: string;
  prompt: string;
  provider?: string;
  label?: string;
  model?: string | AgentModelSelection;
  childSessionId?: string;
  maxDepth?: number;
  signal?: AbortSignal;
  systemPrompt?: string;
  maxSteps?: number;
  toolNames?: string[];
  /**
   * Agent profile to run in the child conversation; when set the child keeps
   * the profile id and revision and the agent loop resolves its text, model,
   * reserves, effort, limits, tools, skills, mode and memory.
   */
  agentProfileId?: string;
  /**
   * Called right after the child is active, before its turn runs; every refusal
   * comes before it as a rejection.
   */
  onStarted?: (child: {
    childSessionId: string;
    depth: number;
    label: string;
  }) => void;
}

/**
 * Request to continue an existing child session with another turn
 * @summary Unlike `SubagentStartRequest`, this never creates a child: the
 * target `childSessionId` must already be a subagent child whose provider
 * declares `continuable`, and the same session is reused for the new turn.
 * Omitted fields fall back to the child's recorded model and the service
 * defaults.
 * @interface SubagentContinueRequest
 * @category Subagent
 */
export interface SubagentContinueRequest {
  /** Id of the existing child session to continue. */
  childSessionId: string;
  /** Non-empty prompt for the continuation turn. */
  prompt: string;
  /** Model or selection override; defaults to the child session's model. */
  model?: string | AgentModelSelection;
  /** Abort signal cancelling the continuation turn. */
  signal?: AbortSignal;
  /** System prompt override for this turn. */
  systemPrompt?: string;
  /** Maximum agent steps for this turn; defaults to the service setting. */
  maxSteps?: number;
  /** Restrict the tools available for this turn. */
  toolNames?: string[];
  /** LLM override; defaults to the service-injected LLM. */
  llm?: LlmServiceLike;
}

/**
 * Persisted descriptor identifying a subagent run.
 */
export interface SubagentDescriptor {
  version: number;
  provider: string;
  parentSessionId: string;
  depth: number;
  label: string;
  context: SubagentContextMode;
  createdAt: number;
}

/**
 * Descriptor plus the child session id.
 */
export interface SubagentChildRecord extends SubagentDescriptor {
  childSessionId: string;
}

/**
 * Result of a completed subagent run.
 */
export interface SubagentRunResult {
  childSessionId: string;
  parentSessionId: string;
  provider: string;
  depth: number;
  label: string;
  finishReason: string;
  steps: number;
  cancelled: boolean;
  content: string;
}

/**
 * @description Machine-routable subagent failure classes
 * @summary Each code maps to one HTTP status in {@link SubagentError}; the
 * codes let callers distinguish a bad request, a missing or duplicate provider,
 * an unsupported provider capability, a busy child, and a failed child turn.
 * @typedef {string} SubagentErrorCode
 * @category Subagent
 */
export type SubagentErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_DEPTH"
  | "NO_PROVIDER"
  | "DUPLICATE_PROVIDER"
  | "UNSUPPORTED_CAPABILITY"
  /** The child session already has a turn in progress; maps to HTTP 409. */
  | "CHILD_BUSY"
  | "CHILD_FAILED";

/**
 * Type guard for a persisted subagent descriptor.
 *
 * @param {unknown} value - the value to inspect.
 * @return {boolean} whether the value is a valid subagent descriptor.
 */
export function isSubagentDescriptor(
  value: unknown
): value is SubagentDescriptor {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.version !== SUBAGENT_DESCRIPTOR_VERSION) return false;
  if (typeof record.provider !== "string" || record.provider.length === 0) {
    return false;
  }
  if (
    typeof record.parentSessionId !== "string" ||
    record.parentSessionId.length === 0
  ) {
    return false;
  }
  if (!isDepth(record.depth)) return false;
  if (typeof record.label !== "string") return false;
  if (record.context !== "spawn" && record.context !== "fork") return false;
  if (!Number.isFinite(record.createdAt)) return false;
  return true;
}

/**
 * Whether a value is a valid non-negative subagent depth.
 *
 * @param {unknown} value - the value to inspect.
 * @return {boolean} whether the value is a valid depth.
 */
export function isDepth(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

/**
 * Assert that a value is a valid subagent depth.
 */
export function assertDepth(value: unknown, label: string): number {
  if (!isDepth(value)) {
    throw new TypeError(`${label} must be a non-negative safe integer`);
  }
  return value;
}
