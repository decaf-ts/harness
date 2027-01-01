import type { MaybeContextualArg } from "@decaf-ts/core";

/**
 * @description JSON Schema object describing a tool's parameters
 * @summary Passed to the model and to guard listeners verbatim. The registry
 * only requires it to be a non-array object; the key vocabulary follows the JSON
 * Schema subset understood by the provider.
 * @typedef JsonSchema
 * @category Tools
 */
export type JsonSchema = Record<string, any>;

/**
 * @description Model-facing description of a registered tool
 * @summary Produced by {@link Tool.definition} and embedded in LLM request tool
 * schemas. `requiresApproval` mirrors the tool and defaults to `false` by
 * convention when omitted.
 * @interface ToolDefinition
 * @category Tools
 */
export interface ToolApprovalBindingContext {
  sessionId?: string;
  workspaceRoot?: string;
  signal?: AbortSignal;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: JsonSchema;
  /** Hidden names that resolve to this tool; omitted when the tool has none. */
  aliases?: readonly string[];
  requiresApproval?: boolean;
  requiresApprovalFor?: (
    args: Record<string, any>,
    context?: ToolExecutionContext
  ) => boolean;
  approvalBinding?: (
    args: Record<string, any>,
    context?: ToolApprovalBindingContext
  ) => Record<string, unknown> | undefined;
}

/**
 * @description One tool invocation requested by the model
 * @summary `id` is the provider-assigned call identity and is reused as the
 * durable `tool/result` message id. `args` holds the decoded JSON arguments
 * object and may be empty.
 * @interface ToolCall
 * @category Tools
 */
export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, any>;
}

/**
 * @description Serializable description of a tool failure
 * @summary `code` is the error's string code when it declares one; `name` is the
 * error class name (or a declared bracketed prefix). This object is stored inside
 * {@link ToolResult} and must remain JSON-serializable.
 * @interface ToolErrorInfo
 * @category Tools
 */
export interface ToolErrorInfo {
  name: string;
  code?: string;
  message: string;
}

/**
 * @description Normalized outcome of one tool call
 * @summary Created by the registry, not by tools. `content` is the model-facing
 * text (the failure message when `isError` is true), `error` is populated only
 * for failures, and `durationMs` is the wall-clock execution time in
 * milliseconds. Results are returned in batch order and appended to the session
 * log as `tool/result` events.
 * @interface ToolResult
 * @category Tools
 */
export interface ToolResult {
  callId: string;
  name: string;
  content: string;
  isError: boolean;
  error?: ToolErrorInfo;
  meta?: Record<string, any>;
  durationMs: number;
}

/**
 * @description Value a tool body may return
 * @summary A plain string is shorthand for `{ content }`. Returning
 * `isError: true` marks the call failed without throwing; `error` and `meta` are
 * propagated into the normalized {@link ToolResult}.
 * @interface ToolOutput
 * @category Tools
 */
export interface ToolOutput {
  content: string;
  isError?: boolean;
  error?: ToolErrorInfo;
  meta?: Record<string, any>;
}

/**
 * @description Per-batch execution limits passed to
 * {@link ToolRegistry.execute}
 * @summary `maxConcurrent` caps how many calls of one batch run at once and is
 * clamped to at least 1 and at most the batch length. `timeoutMs` is the
 * per-call timeout in milliseconds; zero, negative, or omitted values disable
 * the timeout. `signal` is the turn/batch cancellation signal: calls that have
 * not started once it aborts return a cancelled failed result without invoking
 * the tool body, and in-flight tools see it through
 * {@link ToolExecutionContext.signal}.
 * @interface ConcurrencyLimits
 * @category Tools
 */
export interface ConcurrencyLimits {
  maxConcurrent?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /**
   * Names of the tools offered to this turn, by canonical name; a call to any
   * other tool is refused after alias resolution and before the guards.
   */
  toolNames?: readonly string[];
}

/**
 * @description Runtime information handed to a tool body
 * @summary `workspaceRoot` is the configured containment root, while
 * `workingDirectory` is the per-session directory the registry derives under
 * `<workspaceRoot>/.harness/sessions/<sessionId>`. `signal` is aborted when the
 * per-call timeout fires or when the turn/batch cancellation signal fires, so
 * long-running tools should observe it.
 * @interface ToolExecutionContext
 * @category Tools
 */
export interface ToolExecutionContext {
  sessionId: string;
  /**
   * Conversation views whose attachments this call may read: its own session
   * and, for a delegated sub-agent, its ancestor conversations at every depth.
   */
  attachmentSessionIds?: readonly string[];
  workspaceRoot: string;
  workingDirectory: string;
  signal?: AbortSignal;
  /**
   * Wider sandbox mode the user approved for this call alone. Only the registry
   * sets it.
   */
  sandboxGrant?: "read-only" | "workspace-write" | "danger-full-access";
  /**
   * Real path outside the workspace, reached through a link, the user allowed
   * this call alone to write. Only the registry sets it.
   */
  writeGrant?: string;
  approvalId?: string;
}

/**
 * @description Base contract for a harness tool
 * @summary A tool declares its identity and JSON parameter schema, then performs
 * the work in {@link Tool.execute}. Tools only return model-facing content; the
 * {@link ToolRegistry} owns call identity, timing, guard decisions, and session
 * persistence. Implementations must not throw for expected non-zero outcomes
 * that can be reported through {@link ToolOutput}.
 * @class Tool
 * @abstract
 * @category Tools
 * @example
 * ```typescript
 * class EchoTool extends Tool {
 *   readonly name = "echo";
 *   readonly description = "Echo text back";
 *   readonly parameters = { type: "object" };
 *   async execute(args: Record<string, any>) {
 *     return { content: String(args.text ?? "") };
 *   }
 * }
 * ```
 */
export abstract class Tool {
  /**
   * @description Unique tool name used by tool calls and registry lookups
   * @summary Must be non-empty and unique among registered tools.
   */
  abstract readonly name: string;

  /**
   * @description Model-facing description of what the tool does
   * @summary Included verbatim in the LLM tool schema.
   */
  abstract readonly description: string;

  /**
   * @description Other names that resolve to this tool
   * @summary An alias accepts a call under an older or external name without
   * listing the tool again to the model. The canonical name is the only one in
   * {@link ToolDefinition} and in the registry listing; the registry rewrites a
   * call that arrives under an alias to the canonical name before the pre-execute
   * guards run.
   */
  readonly aliases: readonly string[] = [];

  /**
   * @description JSON Schema object describing the accepted arguments
   * @summary Must be a non-array object; the registry rejects tools that omit it.
   */
  abstract readonly parameters: JsonSchema;

  /**
   * @description Whether the guard pipeline must approve each call
   * @summary Defaults to `false`. When `true`, the `tools/pre-execute` guard
   * listener applies the configured mode (`auto`, `ask`, `never`) before the
   * tool body runs.
   */
  readonly requiresApproval: boolean = false;

  /**
   * @description Whether calls of this tool may run beside consecutive calls of it in one batch
   * @summary Defaults to `false`: a call waits for every earlier call and every later call waits
   * for it. When `true`, consecutive calls of the same tool run together, up to the small limit
   * of the registry; any other call still waits for what came before it.
   */
  readonly runsAlongside: boolean = false;

  requiresApprovalFor?: (
    args: Record<string, any>,
    context?: ToolExecutionContext
  ) => boolean;

  approvalBinding?: (
    args: Record<string, any>,
    context?: ToolApprovalBindingContext
  ) => Record<string, unknown> | undefined;

  /**
   * @description Describe this tool for registration and LLM request schemas
   * @summary Returns a fresh {@link ToolDefinition} carrying the tool's name,
   * description, parameter schema, and approval flag.
   * @returns {ToolDefinition} the tool definition.
   */
  definition(): ToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      ...(this.aliases.length > 0 ? { aliases: [...this.aliases] } : {}),
      requiresApproval: this.requiresApproval,
      ...(this.requiresApprovalFor
        ? { requiresApprovalFor: this.requiresApprovalFor }
        : {}),
      ...(this.approvalBinding
        ? { approvalBinding: this.approvalBinding }
        : {}),
    };
  }

  /**
   * @description Execute the tool body
   * @summary Receives the decoded arguments and execution context. Return either
   * a {@link ToolOutput} or a plain string content. Throwing signals a harness
   * failure and is normalized into an error {@link ToolResult} by the registry.
   * @param {Record<string, any>} args - decoded tool arguments.
   * @param {ToolExecutionContext} context - session, workspace, and abort data.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput | string>} the tool output or plain content.
   */
  abstract execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<ToolOutput | string>;
}
