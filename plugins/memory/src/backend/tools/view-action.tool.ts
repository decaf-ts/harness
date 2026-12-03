import type {
  MemoryTool,
  MemoryToolDefinition,
  MemoryToolExecutionContext,
} from "../../shared/contracts.js";
import { MemoryValidationError } from "../../shared/errors.js";
import { MemoryViewService } from "../services/MemoryViewService.js";

/**
 * @description Coerce a tool `input` argument into a plain object
 * @param {unknown} value - candidate input.
 * @returns {Record<string, unknown>} the input object, or `{}` when absent.
 * @throws {MemoryValidationError} when the value is not an object.
 */
function inputOf(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new MemoryValidationError("input must be an object");
  }
  return value as Record<string, unknown>;
}

/**
 * @description Model tool that writes memory through an exact View action
 * @summary Implements `mnemon_view_action`. It is mutation-capable and therefore
 * declares `requiresApproval: true` (binding invariant R1): the harness tool
 * guard decides before any memory write happens. It forwards the exact
 * `actionId` (and optional `viewId`) to
 * {@link MemoryViewService.executeAction} and reports the returned receipt,
 * which only exists when the write actually committed. An offer is not
 * authorization. Failures come back as a structured `isError` result.
 * @param {MemoryViewService} views - View service that owns exact-id execution.
 * @class MemoryViewActionTool
 * @implements MemoryTool
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import {
 *   MemoryViewActionTool,
 *   type MemoryViewService,
 * } from "@decaf-ts/harness-memory";
 *
 * const views = Service.get<MemoryViewService>("harness-memory-views");
 * const tool = new MemoryViewActionTool(views);
 * const result = await tool.execute(
 *   {
 *     actionId: "source:mnemon-native:project/mutate",
 *     input: { action: "add", content: "Deploy from main." },
 *   },
 *   { sessionId: "s-1", workspaceRoot: "/repo", workingDirectory: "/repo" }
 * );
 * ```
 */
export class MemoryViewActionTool implements MemoryTool {
  /** Model-facing tool name. */
  readonly name = "mnemon_view_action";
  /** Model-facing description. */
  readonly description =
    "Write memory through an action offered by the current Mnemon View. Use only an exact action id shown in the View and its exact input schema. An offer is not authorization; a write exists only after its receipt.";
  /** JSON Schema for accepted arguments. */
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    required: ["actionId"],
    properties: {
      actionId: { type: "string" },
      input: { type: "object" },
      viewId: { type: "string" },
    },
  };
  /** Mutation-capable tool; the harness tool guard must approve each call. */
  readonly requiresApproval = true;

  constructor(private readonly views: MemoryViewService) {}

  /**
   * @description Describe this tool for registration
   * @returns {MemoryToolDefinition} the tool definition, including `requiresApproval: true`.
   */
  definition(): MemoryToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Execute the action write
   * @summary Validates `actionId`, resolves the View, executes the exact offer,
   * and renders the committed receipt.
   * @param {Record<string, any>} args - decoded tool arguments (`actionId`, optional `viewId` and `input`).
   * @param {MemoryToolExecutionContext} context - execution context carrying the session id.
   * @returns {Promise<{ content: string, isError?: boolean, error?: { name: string, code?: string, message: string }, meta?: Record<string, any> }>} the model-facing result.
   */
  async execute(
    args: Record<string, any>,
    context: MemoryToolExecutionContext
  ): Promise<{
    content: string;
    isError?: boolean;
    error?: { name: string; code?: string; message: string };
    meta?: Record<string, any>;
  }> {
    try {
      if (typeof args.actionId !== "string" || args.actionId.trim() === "") {
        throw new MemoryValidationError("actionId must be a non-empty string");
      }
      const viewId =
        typeof args.viewId === "string" && args.viewId !== ""
          ? args.viewId
          : undefined;
      const receipt = await this.views.executeAction({
        sessionId: context.sessionId,
        ...(viewId === undefined ? {} : { viewId }),
        offerId: args.actionId,
        input: inputOf(args.input),
      });
      return {
        content: [
          "MNEMON MUTATION RECEIPT",
          `Receipt: ${receipt.id}`,
          `Status: ${receipt.status}`,
          `Completion: ${receipt.completion}`,
          `Committed: ${receipt.committedAt ?? "not committed"}`,
          `Revision: ${receipt.revision ?? "unknown"}`,
        ].join("\n"),
        meta: {
          receiptId: receipt.id,
          status: receipt.status,
          completion: receipt.completion,
          committedAt: receipt.committedAt,
          revision: receipt.revision,
          details: receipt.details,
        },
      };
    } catch (error: unknown) {
      return {
        content: `Memory action failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        isError: true,
        error: {
          name: error instanceof Error ? error.name : "MemoryActionError",
          code: "MEMORY_ACTION_FAILED",
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }
}
