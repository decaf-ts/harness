import type { EventHandler } from "../events/EventBus";
import { shownPath } from "./shownPath";
import type {
  ToolCall,
  ToolDefinition,
  ToolErrorInfo,
  ToolExecutionContext,
  ToolResult,
} from "./Tool";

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
 * @description Bail channel that may say why a call was not offered to its turn
 * @summary Dispatched with a {@link ToolPipelineContext} for a call outside the
 * list of the turn, which is refused whatever a listener answers: a `deny`
 * decision only replaces the reason the model reads. No guard, approval or hook
 * runs for such a call.
 * @const TOOL_NOT_OFFERED_EVENT
 * @category Tools
 */
export const TOOL_NOT_OFFERED_EVENT = "tools/not-offered";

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
  approvalId?: string;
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
  /** Workspace root the call will run in. */
  workspaceRoot?: string;
  context?: ToolExecutionContext;
  decision?: ToolGuardDecision;
  deadline?: ToolDeadline;
  /** Aborted when the turn of the call is stopped; an approval still waiting then ends. */
  signal?: AbortSignal;
  /**
   * Approval a listener wants before the call runs. The listener sets it on the
   * payload and returns nothing, so a later listener can still deny; the
   * registry asks once the channel settled, see {@link resolvePendingAsk}.
   */
  ask?: { reason?: string };
  /**
   * Wider sandbox mode, or place outside the workspace a link leads to
   * (`writeTarget`), the pending ask is for. It reaches the tool only when that
   * ask is approved. Its reason is always part of the prompt, also when a later
   * listener replaces `ask`.
   */
  escalation?: {
    mode?: "read-only" | "workspace-write" | "danger-full-access";
    writeTarget?: string;
    reason: string;
  };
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
  /** Wider sandbox mode approved for this call, when it ran with one. */
  sandboxGrant?: "read-only" | "workspace-write" | "danger-full-access";
  /**
   * Owning session, when the caller supplies it. The registry does not set this
   * today, so a listener must be able to attribute the call another way.
   */
  sessionId?: string;
}

/**
 * @description Structural contract for a tool-result pruner used by the post-execute hook
 * @summary Kept structural so `pipeline.ts` never imports the pruner service and
 * stays free of a runtime cycle. A pruner decides internally whether the owning
 * session currently qualifies for pruning.
 * @interface ToolResultPrunerHook
 * @category Tools
 */
export interface ToolResultPrunerHook {
  pruneOnPostExecute(
    payload: ToolPostExecutionContext,
    ...args: any[]
  ): Promise<ToolPostExecutionContext>;
}

/**
 * @description Build the `tools/post-execute` listener that prunes oversized results
 * @summary Delegates the trigger decision and any content rewrite to the pruner.
 * The listener is synchronous with respect to ordering: the serial channel
 * awaits it before the registry persists the result, so the durable
 * `tool/result` event carries the pruned text and the retained original meta.
 * @param {ToolResultPrunerHook} pruner - the pruner service.
 * @returns {EventHandler<ToolPostExecutionContext>} an async serial handler.
 * @function createToolResultPrunerListener
 * @category Tools
 */
export function createToolResultPrunerListener(
  pruner: ToolResultPrunerHook
): EventHandler<ToolPostExecutionContext> {
  return async (payload) => pruner.pruneOnPostExecute(payload);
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
  /** Reason to show with the prompt, for example the one a hook returned with `ask`. */
  reason?: string;
  /** Aborted when nobody waits for the answer any more: the handler ends its request and rejects. */
  signal?: AbortSignal;
  /** Bound request fields the approval is for, computed by the tool definition. */
  binding?: Record<string, unknown>;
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
  | { approved: boolean; reason?: string; approvalId?: string };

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
 * @description Per-session verdict consulted before the guard mode
 * @typedef ToolApprovalPolicy
 * @category Tools
 */
export type ToolApprovalPolicy = (
  payload: ToolPipelineContext
) => Promise<"allow" | "ask" | { deny: string } | undefined>;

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
 * the same fail-closed denial instead of propagating. In `ask` mode a call that
 * already carries a pending {@link ToolPipelineContext.ask} is left to the
 * registry, so the user is prompted once.
 * @param {ToolGuardMode} mode - the approval policy to enforce.
 * @param {ToolApprovalHandler} [approvalHandler] - required for `ask` mode.
 * @param {ToolApprovalPolicy} [approvalPolicy] - per-session verdict, asked for
 * every call: `ask` forces a prompt even under `auto`, `allow` skips the prompt
 * under `ask` and leaves the call to the later listeners, `{ deny }` refuses it
 * without a prompt. A throwing policy denies the call.
 * @returns {EventHandler<ToolPipelineContext>} an async bail handler.
 * @function createGuardListener
 * @category Tools
 */
export function createGuardListener(
  mode: ToolGuardMode,
  approvalHandler?: ToolApprovalHandler,
  approvalPolicy?: ToolApprovalPolicy
): EventHandler<ToolPipelineContext> {
  return async (payload) => {
    let verdict: Awaited<ReturnType<ToolApprovalPolicy>>;
    try {
      verdict = await approvalPolicy?.(payload);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason: `approval unavailable: ${reason}`,
          code: "APPROVAL_UNAVAILABLE",
        },
      };
    }
    if (typeof verdict === "object") {
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason: verdict.deny,
          code: "SANDBOX_ESCALATION_REFUSED",
        },
      };
    }
    const needsApproval =
      verdict === "ask"
        ? true
        : typeof payload.tool.requiresApprovalFor === "function"
        ? payload.tool.requiresApprovalFor(
            payload.call.args ?? {},
            payload.context
          )
        : payload.tool.requiresApproval === true;
    if (!needsApproval) return;
    // No decision: a later listener (read-only, hooks) may still deny.
    if (verdict === "allow" && mode === "ask") return;

    if (mode === "auto" && verdict !== "ask") {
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

    if (payload.ask) return;

    if (!approvalHandler) {
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason:
            "no approval handler is configured; enable an approval-capable surface (the terminal plugin with interactive approvals, or the web approval broker via HARNESS__APPROVAL__BROKER=true) and keep guard mode ask",
          code: "APPROVAL_UNAVAILABLE",
        },
      };
    }

    let binding: Record<string, unknown> | undefined;
    if (typeof payload.tool.approvalBinding === "function") {
      try {
        binding = payload.tool.approvalBinding(payload.call.args ?? {}, {
          ...(payload.sessionId ? { sessionId: payload.sessionId } : {}),
          ...(payload.workspaceRoot ? { workspaceRoot: payload.workspaceRoot } : {}),
          ...(payload.signal ? { signal: payload.signal } : {}),
        });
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
      if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
        return {
          ...payload,
          decision: {
            kind: "deny",
            reason: "approval request has no bound request",
            code: "APPROVAL_DENIED",
          },
        };
      }
    }

    try {
      const answer = await approvalHandler({
        call: payload.call,
        tool: payload.tool,
        sessionId: payload.sessionId,
        signal: payload.signal,
        ...(binding ? { binding } : {}),
      });
      const approved =
        typeof answer === "boolean" ? answer : answer.approved;
      if (approved) {
        const approvalId =
          typeof answer === "boolean" ? undefined : answer.approvalId;
        return {
          ...payload,
          decision: {
            kind: "allow",
            reason: "approved",
            ...(typeof approvalId === "string" && approvalId.trim()
              ? { approvalId }
              : {}),
          },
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
          reason: `approval unavailable: ${message}; enable an approval-capable surface (the terminal plugin with interactive approvals, or the web approval broker via HARNESS__APPROVAL__BROKER=true)`,
          code: "APPROVAL_UNAVAILABLE",
        },
      };
    }
  };
}

/**
 * @description Ask the approval a pre-execute listener left pending
 * @summary Runs after the channel settled without a denial, so `deny` beats
 * `ask`. Fails closed: a missing or throwing handler denies.
 * @param {ToolPipelineContext} payload - the settled payload carrying `ask`.
 * @param {ToolApprovalHandler} [approvalHandler] - the configured handler.
 * @returns {Promise<ToolGuardDecision | undefined>} a denial, or undefined when
 * the call was approved.
 * @function resolvePendingAsk
 * @category Tools
 */
export async function resolvePendingAsk(
  payload: ToolPipelineContext,
  approvalHandler?: ToolApprovalHandler
): Promise<ToolGuardDecision | undefined> {
  const asked = payload.ask?.reason;
  const widening = payload.escalation?.reason;
  const reason =
    widening && asked !== widening
      ? [widening, asked].filter(Boolean).join(" ")
      : asked;
  if (!approvalHandler) {
    return {
      kind: "deny",
      reason:
        reason ?? "no approval handler is configured for this ask decision",
      code: "APPROVAL_UNAVAILABLE",
    };
  }
  try {
    const answer = await approvalHandler({
      call: payload.call,
      tool: payload.tool,
      sessionId: payload.sessionId,
      signal: payload.signal,
      ...(reason !== undefined ? { reason } : {}),
    });
    if (typeof answer === "boolean" ? answer : answer?.approved === true) {
      return undefined;
    }
    const said = typeof answer === "boolean" ? undefined : answer?.reason;
    const target = payload.escalation?.writeTarget;
    if (target !== undefined) {
      // The terminal approval answers the reason of the prompt when there is no note.
      const note = said && said !== reason ? ` Note from the user: ${said}` : "";
      return {
        kind: "deny",
        reason: `The user did not allow writing to ${shownPath(target)}, outside the workspace. Nothing was written.${note}`,
        code: "APPROVAL_REJECTED",
      };
    }
    return {
      kind: "deny",
      reason:
        typeof answer === "boolean"
          ? "approval rejected"
          : said ?? reason ?? "approval rejected",
      code: "APPROVAL_REJECTED",
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      kind: "deny",
      reason: `approval unavailable: ${message}`,
      code: "APPROVAL_UNAVAILABLE",
    };
  }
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

/**
 * @description Structured error code attached when a tool deadline expires
 * @const TOOL_TIMEOUT_CODE
 * @category Tools
 */
export const TOOL_TIMEOUT_CODE = "TOOL_TIMEOUT";

/**
 * @description Structural view of the integrations timeout primitive
 * @summary Kept structural so the harness does not link the package at module
 * load time and tests can inject the local source build.
 * @interface ToolTimeoutPrimitive
 * @category Tools
 */
export interface ToolTimeoutPrimitive {
  readonly MAX_TIMER_DELAY_MS: number;
  clampTimeout(
    requested: number | undefined,
    def: number,
    max: number,
    name?: string
  ): number;
  deadline(
    upstream: AbortSignal | undefined,
    timeoutMs: number,
    code: string
  ): { signal: AbortSignal; dispose(): void };
  timeoutOf(
    x: AbortSignal | { reason?: unknown },
    code?: string
  ): { code: string; timeoutMs: number } | undefined;
}

/**
 * @description Loader for the integrations timeout primitive
 * @typedef ToolTimeoutPrimitiveLoader
 * @category Tools
 */
export type ToolTimeoutPrimitiveLoader = () => Promise<
  ToolTimeoutPrimitive | undefined
>;

/**
 * @description Armed deadline attached to one tool call
 * @interface ToolDeadline
 * @category Tools
 */
export interface ToolDeadline {
  readonly timeoutMs: number;
  readonly code: string;
  readonly signal: AbortSignal;
  timedOut(): boolean;
  dispose(): void;
}

/**
 * @description Request resolved by a {@link ToolDeadlineResolver}
 * @interface ToolDeadlineRequest
 * @category Tools
 */
export interface ToolDeadlineRequest {
  tool: ToolDefinition;
  call: ToolCall;
  sessionId?: string;
}

/**
 * @description Resolve the timeout budget for one pending tool call
 * @summary Returning `undefined` or a non-positive number leaves the call
 * without a deadline. Values are clamped to the policy maximum by the pipeline.
 * @typedef ToolDeadlineResolver
 * @category Tools
 */
export type ToolDeadlineResolver = (
  request: ToolDeadlineRequest
) => number | undefined;

/**
 * @description Configuration for the pre-execute deadline hook
 * @interface ToolDeadlinePolicy
 * @category Tools
 */
export interface ToolDeadlinePolicy {
  resolve: ToolDeadlineResolver;
  code?: string;
  maxTimeoutMs?: number;
  timeoutPrimitive?: ToolTimeoutPrimitive;
  onTimeout?: (deadline: ToolDeadline, payload: ToolPipelineContext) => void;
}

/**
 * @description Pre-execute and post-execute handlers that enforce tool deadlines
 * @interface ToolDeadlineHooks
 * @category Tools
 */
export interface ToolDeadlineHooks {
  preExecute: EventHandler<ToolPipelineContext>;
  postExecute: EventHandler<ToolPostExecutionContext>;
}

let primitiveLoader: ToolTimeoutPrimitiveLoader | undefined;
let loadedPrimitive: Promise<ToolTimeoutPrimitive | undefined> | undefined;

/**
 * @description Replace the loader used to resolve the timeout primitive
 * @summary Tests inject the local `@decaf-ts/integrations` source build here so
 * the harness does not require a released package to exercise deadlines.
 * @param {ToolTimeoutPrimitiveLoader} [loader] - the loader, or undefined to reset.
 * @returns {void}
 * @function setToolTimeoutPrimitiveLoader
 * @category Tools
 */
export function setToolTimeoutPrimitiveLoader(
  loader?: ToolTimeoutPrimitiveLoader
): void {
  primitiveLoader = loader;
  loadedPrimitive = undefined;
}

async function defaultToolTimeoutPrimitiveLoader(): Promise<
  ToolTimeoutPrimitive | undefined
> {
  const specifier: string = "@decaf-ts/integrations";
  const module = (await import(specifier)) as Record<string, unknown>;
  if (
    typeof module.deadline !== "function" ||
    typeof module.clampTimeout !== "function" ||
    typeof module.timeoutOf !== "function"
  ) {
    return undefined;
  }
  return module as unknown as ToolTimeoutPrimitive;
}

async function loadToolTimeoutPrimitive(): Promise<
  ToolTimeoutPrimitive | undefined
> {
  if (!loadedPrimitive) {
    const loader = primitiveLoader ?? defaultToolTimeoutPrimitiveLoader;
    loadedPrimitive = loader().catch(() => undefined);
  }
  return loadedPrimitive;
}

/**
 * @description Build the pre-execute deadline and post-execute mapping handlers
 * @summary The pre-execute handler arms the integrations deadline primitive and
 * mutates the pipeline payload in place, returning `undefined` so the bail
 * channel keeps processing guards. The registry fuses the deadline signal into
 * the tool execution context, so expiry aborts the tool's process through the
 * managed subprocess seam. The post-execute handler replaces the outcome with a
 * structured `TOOL_TIMEOUT` error and disposes the timer.
 * @param {ToolDeadlinePolicy} policy - the per-tool deadline policy.
 * @returns {ToolDeadlineHooks} the pre- and post-execute handlers.
 * @function createToolDeadlineHooks
 * @category Tools
 */
export function createToolDeadlineHooks(
  policy: ToolDeadlinePolicy
): ToolDeadlineHooks {
  const code = policy.code ?? TOOL_TIMEOUT_CODE;
  const armed = new Map<string, ToolDeadline>();

  const preExecute: EventHandler<ToolPipelineContext> = async (payload) => {
    const callId = payload?.call?.id;
    if (!callId) return;
    const requested = policy.resolve({
      tool: payload.tool,
      call: payload.call,
      sessionId: payload.sessionId,
    });
    if (
      requested === undefined ||
      !Number.isFinite(requested) ||
      requested <= 0
    ) {
      return;
    }
    const primitive =
      policy.timeoutPrimitive ?? (await loadToolTimeoutPrimitive());
    if (!primitive) return;
    const max = policy.maxTimeoutMs ?? primitive.MAX_TIMER_DELAY_MS;
    const timeoutMs = primitive.clampTimeout(requested, requested, max);
    const timer = primitive.deadline(undefined, timeoutMs, code);
    const deadline: ToolDeadline = {
      timeoutMs,
      code,
      signal: timer.signal,
      timedOut: () => primitive.timeoutOf(timer.signal, code) !== undefined,
      dispose: () => timer.dispose(),
    };
    armed.set(callId, deadline);
    if (policy.onTimeout) {
      timer.signal.addEventListener(
        "abort",
        () => {
          if (primitive.timeoutOf(timer.signal, code) !== undefined) {
            policy.onTimeout?.(deadline, payload);
          }
        },
        { once: true }
      );
    }
    payload.deadline = deadline;
    return;
  };

  const postExecute: EventHandler<ToolPostExecutionContext> = async (
    payload
  ) => {
    const callId = payload?.call?.id;
    const deadline = callId ? armed.get(callId) : undefined;
    if (!deadline) return payload;
    if (callId) armed.delete(callId);
    try {
      if (!deadline.timedOut()) return payload;
      const message = `tool call timed out after ${deadline.timeoutMs}ms`;
      return {
        ...payload,
        result: {
          callId: payload.result.callId,
          name: payload.result.name,
          content: `Error: ${message}`,
          isError: true,
          error: {
            name: "ToolTimeoutError",
            code: deadline.code,
            message,
          },
          meta: {
            ...(payload.result.meta ?? {}),
            timeoutMs: deadline.timeoutMs,
            timedOut: true,
          },
          durationMs: payload.result.durationMs,
        },
      };
    } finally {
      deadline.dispose();
    }
  };

  return { preExecute, postExecute };
}
