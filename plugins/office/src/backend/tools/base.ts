/**
 * @module harness-office/backend/tools/base
 * @summary Shared base for the three model-facing office tools.
 */
import { BaseError } from "@decaf-ts/db-decorators";
import type { OfficeFailureReason } from "../../shared/contracts";
import { OfficeError, asOfficeError } from "../../shared/errors";
import type { OfficeKitService } from "../services/OfficeKitService";
import type { OfficeOutputStore } from "../services/OfficeOutputStore";
import { OfficeWorkspace } from "../services/OfficeWorkspace";

/**
 * @description Runtime surface one office tool needs.
 * @interface OfficeToolExecutionContext
 */
export interface OfficeToolExecutionContext {
  readonly sessionId?: string;
  readonly workspaceRoot?: string;
  readonly workingDirectory?: string;
  readonly signal?: AbortSignal;
}

/**
 * @description Dependencies shared by the office tools.
 * @interface OfficeToolDeps
 */
export interface OfficeToolDeps {
  readonly kit: OfficeKitService;
  readonly workspace: OfficeWorkspace;
  readonly outputStore: OfficeOutputStore;
  readonly maxInputBytes: number;
  readonly defaultDpi: number;
}

/**
 * @description Model-facing tool definition returned by {@link OfficeToolBase.definition}.
 * @interface OfficeToolDefinition
 */
export interface OfficeToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, any>;
  readonly requiresApproval: boolean;
}

/**
 * @description Output of one tool call.
 * @interface OfficeToolOutput
 */
export interface OfficeToolOutput {
  readonly content: string;
  readonly isError?: boolean;
}

/**
 * @description Shared base that supplies the model-facing definition and the
 * structured success/failure output helpers.
 * @class OfficeToolBase
 * @abstract
 */
export abstract class OfficeToolBase {
  /** Unique tool name used by model tool calls. */
  abstract readonly name: string;
  /** Model-facing description. */
  abstract readonly description: string;
  /** JSON Schema object describing the accepted arguments. */
  abstract readonly parameters: Record<string, any>;
  /** Office tools never require extra approval; the sandbox is always on. */
  readonly requiresApproval: boolean = false;

  constructor(protected readonly deps: OfficeToolDeps) {}

  /**
   * @description Describe the tool for registration and LLM request schemas.
   * @returns {OfficeToolDefinition} the tool definition.
   */
  definition(): OfficeToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Run the tool.
   * @param {Record<string, any>} args - decoded tool arguments.
   * @param {OfficeToolExecutionContext} [execution] - per-call execution context.
   * @returns {Promise<OfficeToolOutput>} the model-facing result.
   */
  abstract execute(
    args: Record<string, any>,
    execution?: OfficeToolExecutionContext
  ): Promise<OfficeToolOutput>;

  /**
   * @description Wrap a successful value in the canonical tool envelope.
   * @param {unknown} value - JSON-serializable result.
   * @returns {OfficeToolOutput} the success output.
   */
  protected ok(value: unknown): OfficeToolOutput {
    return { content: JSON.stringify({ ok: true, value }) };
  }

  /**
   * @description Wrap a classified failure in a structured error envelope.
   * @param {unknown} error - the caught failure.
   * @param {string} verb - operation verb used in the message.
   * @param {string} [input] - input path used in the message.
   * @returns {OfficeToolOutput} the error output.
   */
  protected fail(error: unknown, verb: string, input?: string): OfficeToolOutput {
    const wrapped = asOfficeError(
      error,
      `cannot ${verb}${input ? ` "${input}"` : ""}`,
      this.reasonOf(error)
    );
    const reason = wrapped instanceof OfficeError ? wrapped.reason : this.reasonOf(error);
    const name = wrapped instanceof BaseError ? wrapped.name : "OfficeError";
    const code =
      wrapped instanceof BaseError && typeof wrapped.code === "number"
        ? wrapped.code
        : 500;
    return {
      content: JSON.stringify({
        ok: false,
        error: {
          name,
          code,
          reason,
          message: wrapped.message,
        },
      }),
      isError: true,
    };
  }

  /**
   * @description Resolve the workspace reader for this call.
   * @param {OfficeToolExecutionContext} [execution] - per-call context.
   * @returns {OfficeWorkspace} a workspace constrained to the execution root.
   */
  protected workspaceFor(execution?: OfficeToolExecutionContext): OfficeWorkspace {
    return typeof execution?.workspaceRoot === "string" &&
      execution.workspaceRoot.length > 0
      ? new OfficeWorkspace(execution.workspaceRoot)
      : this.deps.workspace;
  }

  /**
   * @description Output-store owner for this call.
   * @param {OfficeToolExecutionContext} [execution] - per-call context.
   * @returns {string} an owner-safe segment.
   */
  protected ownerFor(execution?: OfficeToolExecutionContext): string {
    const sessionId = execution?.sessionId;
    return typeof sessionId === "string" && sessionId.length > 0
      ? sessionId
      : "office";
  }

  private reasonOf(error: unknown): OfficeFailureReason {
    const reason =
      typeof error === "object" && error !== null && "reason" in error
        ? (error as { reason?: unknown }).reason
        : undefined;
    const known: readonly OfficeFailureReason[] = [
      "unavailable",
      "busy",
      "input-too-large",
      "output-too-large",
      "invalid-document",
      "unsupported-format",
      "invalid-request",
      "invalid-output",
      "timeout",
      "cancelled",
      "source-changed",
      "sandbox-denied",
      "failed",
    ];
    return typeof reason === "string" &&
      (known as readonly string[]).includes(reason)
      ? (reason as OfficeFailureReason)
      : "failed";
  }
}
