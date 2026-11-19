import type { EventHandler } from "../events/EventBus.js";
import type {
  ToolCall,
  ToolDefinition,
  ToolErrorInfo,
  ToolResult,
} from "./Tool.js";

/**
 * @description Bail-channel event dispatched before a tool body runs
 * @summary The guard listener is registered first on this `bail` channel; any
 * listener may return a payload carrying a {@link ToolGuardDecision} to allow or
 * deny the call. The registry treats a `deny` decision as final.
 * @const TOOL_PRE_EXECUTE_EVENT
 * @category Tools
 */
export const TOOL_PRE_EXECUTE_EVENT = "tools/pre-execute";

/**
 * @description Serial-channel event dispatched after a tool call resolves
 * @summary Runs for allowed, denied, and failed calls alike. A listener may
 * replace the result by returning a payload with `result`; the registry persists
 * whatever result survives the chain.
 * @const TOOL_POST_EXECUTE_EVENT
 * @category Tools
 */
export const TOOL_POST_EXECUTE_EVENT = "tools/post-execute";

/**
 * @description Policy applied to tools that require approval
 * @summary - `auto` allows without prompting.
 * - `ask` delegates to the configured approval handler and fails closed.
 * - `never` denies every approval-requiring call.
 * @typedef ToolGuardMode
 * @category Tools
 */
export type ToolGuardMode = "auto" | "ask" | "never";

/**
 * @description Every guard mode accepted by {@link isToolGuardMode}
 * @const TOOL_GUARD_MODES
 * @category Tools
 */
export const TOOL_GUARD_MODES: readonly ToolGuardMode[] = [
  "auto",
  "ask",
  "never",
];

/**
 * @description Outcome a guard listener attaches to the pre-execute payload
 * @summary `allow` lets the tool body run; `deny` skips it and produces a failed
 * result. `code` is copied into the denial's {@link ToolErrorInfo}, defaulting to
 * `APPROVAL_REJECTED`.
 * @interface ToolGuardDecision
 * @category Tools
 */
export interface ToolGuardDecision {
  kind: "allow" | "deny";
  reason?: string;
  code?: string;
}

/**
 * @description Payload of the `tools/pre-execute` bail channel
 * @summary Listeners receive the pending call and its definition and may return
 * a copy with `decision` set. The first handler returning a payload reference
 * different from the input decides the call.
 * @interface ToolPipelineContext
 * @category Tools
 */
export interface ToolPipelineContext {
  call: ToolCall;
  tool: ToolDefinition;
  sessionId?: string;
  decision?: ToolGuardDecision;
}

/**
 * @description Payload of the `tools/post-execute` serial channel
 * @summary Carries the call, its definition, and the normalized result. A
 * listener may return a payload whose `result` replaces the persisted outcome.
 * @interface ToolPostExecutionContext
 * @category Tools
 */
export interface ToolPostExecutionContext {
  call: ToolCall;
  tool: ToolDefinition;
  result: ToolResult;
}

/**
 * @description Input handed to an approval handler in `ask` mode
 * @interface ToolApprovalRequest
 * @category Tools
 */
export interface ToolApprovalRequest {
  call: ToolCall;
  tool: ToolDefinition;
  sessionId?: string;
}

/**
 * @description Answer accepted from an approval handler
 * @summary Either a plain boolean or an object with an `approved` flag and an
 * optional human-readable denial `reason`.
 * @typedef ToolApprovalAnswer
 * @category Tools
 */
export type ToolApprovalAnswer =
  | boolean
  | { approved: boolean; reason?: string };

/**
 * @description Callback that decides approval-requiring calls in `ask` mode
 * @summary May be synchronous or asynchronous. Returning `true`/`{ approved:
 * true }` allows the call; `false`/`{ approved: false }` denies it; a rejection
 * denies it as `APPROVAL_UNAVAILABLE`.
 * @typedef ToolApprovalHandler
 * @category Tools
 */
export type ToolApprovalHandler = (
  request: ToolApprovalRequest
) => ToolApprovalAnswer | Promise<ToolApprovalAnswer>;

/**
 * @description Narrow an unknown value to a guard mode
 * @param {unknown} value - the value to inspect.
 * @returns {boolean} true when the value is `auto`, `ask`, or `never`.
 * @function isToolGuardMode
 * @category Tools
 */
export function isToolGuardMode(value: unknown): value is ToolGuardMode {
  return (
    typeof value === "string" &&
    (TOOL_GUARD_MODES as readonly string[]).includes(value)
  );
}

/**
 * @description Build the `tools/pre-execute` listener that enforces a guard mode
 * @summary Tools whose definition does not set `requiresApproval` pass through
 * untouched. Otherwise `auto` allows, `never` denies with
 * `APPROVAL_REJECTED`, and `ask` calls the handler. In `ask` mode a missing
 * handler denies with `APPROVAL_UNAVAILABLE`; a throwing handler is converted to
 * the same fail-closed denial instead of propagating.
 * @param {ToolGuardMode} mode - the approval policy to enforce.
 * @param {ToolApprovalHandler} [approvalHandler] - required for `ask` mode.
 * @returns {EventHandler<ToolPipelineContext>} an async bail handler.
 * @function createGuardListener
 * @category Tools
 */
export function createGuardListener(
  mode: ToolGuardMode,
  approvalHandler?: ToolApprovalHandler
): EventHandler<ToolPipelineContext> {
  return async (payload) => {
    if (!payload.tool.requiresApproval) return;

    if (mode === "auto") {
      return {
        ...payload,
        decision: { kind: "allow", reason: "guard mode auto" },
      };
    }

    if (mode === "never") {
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason: "approval prompts are disabled (guard mode never)",
          code: "APPROVAL_REJECTED",
        },
      };
    }

    if (!approvalHandler) {
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason: "no approval handler is configured",
          code: "APPROVAL_UNAVAILABLE",
        },
      };
    }

    try {
      const answer = await approvalHandler({
        call: payload.call,
        tool: payload.tool,
        sessionId: payload.sessionId,
      });
      const approved =
        typeof answer === "boolean" ? answer : answer.approved;
      if (approved) {
        return {
          ...payload,
          decision: { kind: "allow", reason: "approved" },
        };
      }
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason:
            typeof answer === "boolean"
              ? "approval rejected"
              : answer.reason ?? "approval rejected",
          code: "APPROVAL_REJECTED",
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason: `approval unavailable: ${message}`,
          code: "APPROVAL_UNAVAILABLE",
        },
      };
    }
  };
}

/**
 * @description Build the failed result for a denied tool call
 * @summary Produces `isError: true` with an `ApprovalError`, the decision code
 * (default `APPROVAL_REJECTED`), the denial reason, and a zero duration because
 * the tool body never ran.
 * @param {ToolCall} call - the denied call.
 * @param {ToolGuardDecision} decision - the denial returned by the guard.
 * @returns {ToolResult} the normalized denial result.
 * @function deniedToolResult
 * @category Tools
 */
export function deniedToolResult(
  call: ToolCall,
  decision: ToolGuardDecision
): ToolResult {
  const error: ToolErrorInfo = {
    name: "ApprovalError",
    code: decision.code ?? "APPROVAL_REJECTED",
    message: decision.reason ?? "tool execution was denied",
  };
  return {
    callId: call.id,
    name: call.name,
    content: `Tool "${call.name}" was denied: ${error.message}`,
    isError: true,
    error,
    durationMs: 0,
  };
}
