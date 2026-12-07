import type { SessionEvent } from "../session/models";
import type { AgentModelSelection } from "../agent/Agent";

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
 * Machine-routable subagent failure classes.
 */
export type SubagentErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_DEPTH"
  | "NO_PROVIDER"
  | "DUPLICATE_PROVIDER"
  | "UNSUPPORTED_CAPABILITY"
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
