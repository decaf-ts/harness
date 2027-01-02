import type { MaybeContextualArg } from "@decaf-ts/core";
import type {
  AgentLoopService,
  LlmServiceLike,
} from "../../agent/AgentLoopService";
import { HarnessError } from "../../../../shared/errors";
import type { LlmResponse } from "../../llm/interfaces";
import type { SubagentService } from "../../subagent/SubagentService";
import type {
  SubagentChildRecord,
  SubagentRunResult,
} from "../../subagent/types";
import type { AgentCallService } from "../../studio/AgentCallService";
import type { TaskFlowService } from "../../task/TaskFlowService";

/**
 * @description Services a built-in subagent tool may call
 * @summary Spawn and fork only need the subagent seam; the control tools that
 * resume or interrupt an existing child also need the agent loop. `llm` is
 * optional so a test can drive a resumed child turn with a deterministic
 * double while production leaves it unset and resolves the selector.
 * `agentCalls` supplies the callable agent roster to `subagent_spawn` when the
 * base bundle wires it. `consults` resolves the task flow at each call: with a
 * flow that can consult, a spawn with an agent answers at once and the answer
 * arrives later as a wake of the conversation.
 * @interface SubagentToolDependencies
 * @category Tools
 */
export interface SubagentToolDependencies {
  subagents: SubagentService;
  agents?: AgentLoopService;
  llm?: LlmServiceLike;
  agentCalls?: AgentCallService;
  consults?: () =>
    | Pick<TaskFlowService, "consult" | "canConsult">
    | undefined;
}

/**
 * @description Error code attached to a rejected subagent tool call
 * @summary `INVALID_REQUEST` is a malformed or missing argument, `UNAUTHORIZED`
 * is a caller targeting a session outside its own subtree, `NOT_FOUND` is an
 * unknown target session, and `UNAVAILABLE` is a control action that cannot run
 * against the target's current state.
 * @typedef SubagentToolErrorCode
 * @category Tools
 */
export type SubagentToolErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "UNAVAILABLE";

const STATUS_BY_CODE: Record<SubagentToolErrorCode, number> = {
  INVALID_REQUEST: 400,
  UNAUTHORIZED: 403,
  NOT_FOUND: 404,
  UNAVAILABLE: 409,
};

/**
 * @description Failure raised by a built-in subagent tool
 * @summary Extends the harness error hierarchy so the tool registry normalizes
 * it into a failed `tool/result` instead of rejecting the whole batch. The
 * `subagentToolCode` mirrors the seam's `subagentCode` for test assertions.
 * @class SubagentToolError
 * @extends HarnessError
 * @category Tools
 */
export class SubagentToolError extends HarnessError {
  readonly subagentToolCode: SubagentToolErrorCode;

  constructor(msg: string, code: SubagentToolErrorCode = "INVALID_REQUEST") {
    super(msg, `SubagentToolError.${code}`, STATUS_BY_CODE[code]);
    this.subagentToolCode = code;
  }
}

/**
 * @description One descendant row in a caller's subagent tree
 * @summary Carries the durable descriptor plus the live "is a turn running"
 * flag. `active` describes turn activity, not task success.
 * @interface SubagentTreeEntry
 * @category Tools
 */
export interface SubagentTreeEntry extends SubagentChildRecord {
  active: boolean;
}

/**
 * @description Require a non-empty trimmed string argument
 * @param {unknown} value - the value to validate.
 * @param {string} label - the argument name used in the failure message.
 * @returns {string} the trimmed value.
 * @throws {SubagentToolError} `INVALID_REQUEST` when the value is not a
 * non-empty string.
 * @function requireString
 * @category Tools
 */
export function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new SubagentToolError(`${label} must be a non-empty string`);
  }
  return value.trim();
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function optionalPositiveInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && (value as number) > 0
    ? (value as number)
    : undefined;
}

/**
 * @description Extract the text content of an LLM response
 * @summary Accepts the string form and the content-block array form used by
 * provider responses, joining only text blocks.
 * @param {LlmResponse} [response] - the response to read.
 * @returns {string} the concatenated text, or an empty string.
 * @function responseText
 * @category Tools
 */
export function responseText(response?: LlmResponse): string {
  const content = response?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("");
}

/**
 * @description Build the optional delegation request fields from tool args
 * @summary Only well-formed fields are forwarded to the seam; free-form
 * strings are trimmed and numeric caps must be positive safe integers.
 * @param {Record<string, any>} args - the decoded tool arguments.
 * @param {string} parentSessionId - the calling session.
 * @param {string} prompt - the required child prompt.
 * @param {AbortSignal} [signal] - the per-call signal.
 * @returns {Object} a request accepted by `spawn` and `fork`.
 * @function buildStartRequest
 * @category Tools
 */
export function buildStartRequest(
  args: Record<string, any>,
  parentSessionId: string,
  prompt: string,
  signal?: AbortSignal,
  agentProfileId?: string
): {
  parentSessionId: string;
  prompt: string;
  label?: string;
  model?: string;
  maxDepth?: number;
  systemPrompt?: string;
  maxSteps?: number;
  signal?: AbortSignal;
  agentProfileId?: string;
} {
  const request: {
    parentSessionId: string;
    prompt: string;
    label?: string;
    model?: string;
    maxDepth?: number;
    systemPrompt?: string;
    maxSteps?: number;
    signal?: AbortSignal;
    agentProfileId?: string;
  } = { parentSessionId, prompt };
  const label = optionalString(args?.label);
  if (label !== undefined) request.label = label;
  const model = optionalString(args?.model);
  if (model !== undefined) request.model = model;
  const maxDepth = optionalPositiveInteger(args?.maxDepth);
  if (maxDepth !== undefined) request.maxDepth = maxDepth;
  const systemPrompt = optionalString(args?.systemPrompt);
  if (systemPrompt !== undefined) request.systemPrompt = systemPrompt;
  const maxSteps = optionalPositiveInteger(args?.maxSteps);
  if (maxSteps !== undefined) request.maxSteps = maxSteps;
  if (signal) request.signal = signal;
  if (agentProfileId) request.agentProfileId = agentProfileId;
  return request;
}

/**
 * @description Render a settled delegation as model-facing text
 * @param {SubagentRunResult} result - the seam outcome.
 * @returns {string} a compact multi-line summary.
 * @function renderSubagentResult
 * @category Tools
 */
export function renderSubagentResult(result: SubagentRunResult): string {
  return [
    `child session: ${result.childSessionId}`,
    `provider: ${result.provider}; depth: ${result.depth}; label: ${result.label}`,
    `finish: ${result.finishReason}; steps=${result.steps}; cancelled=${result.cancelled}`,
    "",
    result.content || "(the child produced no text)",
  ].join("\n");
}

/**
 * @description Metadata recorded on a delegation tool result
 * @param {SubagentRunResult} result - the seam outcome.
 * @returns {Record<string, any>} the serializable meta payload.
 * @function subagentResultMeta
 * @category Tools
 */
export function subagentResultMeta(
  result: SubagentRunResult
): Record<string, any> {
  return {
    childSessionId: result.childSessionId,
    parentSessionId: result.parentSessionId,
    provider: result.provider,
    depth: result.depth,
    label: result.label,
    finishReason: result.finishReason,
    steps: result.steps,
    cancelled: result.cancelled,
  };
}

/**
 * @description Prove a caller may control a target session
 * @summary Walks the durable `subagent/descriptor` parent links from the target
 * toward the root; control is authorized only when the calling session appears
 * as an ancestor. Self-targeting, unrelated trees, unknown sessions, and a
 * cyclic lineage are rejected. The seam owns the links, so a caller cannot
 * forge authority through tool arguments.
 * @param {SubagentService} subagents - the seam that holds the durable links.
 * @param {string} callerSessionId - the session invoking the tool.
 * @param {string} targetSessionId - the child session the caller wants to control.
 * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
 * @returns {Promise<void>} resolves when the caller is an ancestor.
 * @throws {SubagentToolError} `UNAUTHORIZED` when the caller is not an ancestor;
 * `NOT_FOUND` is not leaked, so an unknown target is reported as unauthorized.
 * @function assertDescendant
 * @category Tools
 */
export async function assertDescendant(
  subagents: SubagentService,
  callerSessionId: string,
  targetSessionId: string,
  ...ctxArgs: MaybeContextualArg<any>[]
): Promise<void> {
  if (callerSessionId === targetSessionId) {
    throw new SubagentToolError(
      "A subagent control call cannot target the calling session itself",
      "UNAUTHORIZED"
    );
  }
  const visited = new Set<string>();
  let cursor = targetSessionId;
  while (true) {
    if (visited.has(cursor)) {
      throw new SubagentToolError(
        `Subagent lineage for "${targetSessionId}" is cyclic`,
        "UNAUTHORIZED"
      );
    }
    visited.add(cursor);
    let descriptor;
    try {
      descriptor = await subagents.descriptorOf(cursor, ...ctxArgs);
    } catch {
      descriptor = undefined;
    }
    if (!descriptor) break;
    if (descriptor.parentSessionId === callerSessionId) return;
    cursor = descriptor.parentSessionId;
  }
  throw new SubagentToolError(
    `Session "${targetSessionId}" is not a descendant of the calling session`,
    "UNAUTHORIZED"
  );
}

/**
 * @description Collect the caller's whole subagent subtree
 * @summary Breadth-first traversal over the durable child links, returning
 * direct children before deeper descendants. A visited set guards against a
 * malformed or repeated link.
 * @param {SubagentService} subagents - the seam that holds the durable links.
 * @param {string} parentSessionId - the root of the subtree to read.
 * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
 * @returns {Promise<Array<SubagentTreeEntry>>} the descendant rows in traversal order.
 * @function collectDescendants
 * @category Tools
 */
export async function collectDescendants(
  subagents: SubagentService,
  parentSessionId: string,
  ...ctxArgs: MaybeContextualArg<any>[]
): Promise<SubagentTreeEntry[]> {
  const entries: SubagentTreeEntry[] = [];
  const visited = new Set<string>([parentSessionId]);
  const walk = async (parent: string): Promise<void> => {
    const children = await subagents.childrenOf(parent, ...ctxArgs);
    for (const child of children) {
      if (visited.has(child.childSessionId)) continue;
      visited.add(child.childSessionId);
      entries.push({
        ...child,
        active: subagents.isActive(child.childSessionId),
      });
      await walk(child.childSessionId);
    }
  };
  await walk(parentSessionId);
  return entries;
}
