import type {
  MemoryTool,
  MemoryToolDefinition,
  MemoryToolExecutionContext,
} from "../../shared/contracts.js";
import { MEMORY_QUOTED_RULE, escapeQuoted } from "../../shared/defaults.js";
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
 * @description Model tool that reads memory through an exact View route
 * @summary Implements `mnemon_view_route`, a read-only tool that never needs
 * approval. It forwards the exact `routeId` (and optional `viewId`) to
 * {@link MemoryViewService.executeRoute} and returns evidence wrapped in a
 * quoted-data header and anti-injection rule, with every item escaped inside
 * an `<evidence-item>` envelope. Failures come back as a structured
 * `isError` result rather than throwing.
 * @param {MemoryViewService} views - View service that owns exact-id execution.
 * @class MemoryViewRouteTool
 * @implements MemoryTool
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import {
 *   MemoryViewRouteTool,
 *   type MemoryViewService,
 * } from "@decaf-ts/harness-memory";
 *
 * const views = Service.get<MemoryViewService>("harness-memory-views");
 * const tool = new MemoryViewRouteTool(views);
 * const result = await tool.execute(
 *   { routeId: "source:mnemon-native:project/search", input: { query: "deploy" } },
 *   { sessionId: "s-1", workspaceRoot: "/repo", workingDirectory: "/repo" }
 * );
 * ```
 */
export class MemoryViewRouteTool implements MemoryTool {
  /** Model-facing tool name. */
  readonly name = "mnemon_view_route";
  /** Model-facing description. */
  readonly description =
    "Read memory through a route offered by the current Mnemon View. Use only an exact route id shown in the View and its exact input schema.";
  /** JSON Schema for accepted arguments. */
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    required: ["routeId"],
    properties: {
      routeId: { type: "string" },
      input: { type: "object" },
      viewId: { type: "string" },
    },
  };
  /** Read-only tool; the guard never needs to approve it. */
  readonly requiresApproval = false;

  constructor(private readonly views: MemoryViewService) {}

  /**
   * @description Describe this tool for registration
   * @returns {MemoryToolDefinition} the tool definition.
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
   * @description Execute the route read
   * @summary Validates `routeId`, resolves the View, executes the exact route,
   * and renders the evidence as quoted, escaped text.
   * @param {Record<string, any>} args - decoded tool arguments (`routeId`, optional `viewId` and `input`).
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
      if (typeof args.routeId !== "string" || args.routeId.trim() === "") {
        throw new MemoryValidationError("routeId must be a non-empty string");
      }
      const viewId =
        typeof args.viewId === "string" && args.viewId !== ""
          ? args.viewId
          : undefined;
      const evidence = await this.views.executeRoute({
        sessionId: context.sessionId,
        ...(viewId === undefined ? {} : { viewId }),
        routeId: args.routeId,
        input: inputOf(args.input),
      });
      const lines = [
        "[MNEMON EVIDENCE — QUOTED MEMORY DATA]",
        MEMORY_QUOTED_RULE,
        `Route: ${evidence.routeId}`,
        `Observed: ${evidence.observedAt}`,
        `Truncated: ${evidence.truncated}`,
      ];
      for (const item of evidence.items) {
        lines.push(
          `<evidence-item id="${escapeQuoted(item.id)}" revision="${escapeQuoted(
            item.revision ?? ""
          )}">`,
          escapeQuoted(item.text),
          "</evidence-item>"
        );
      }
      if (evidence.items.length === 0) lines.push("- no matching evidence");
      return {
        content: lines.join("\n"),
        meta: {
          routeId: evidence.routeId,
          items: evidence.items.length,
          truncated: evidence.truncated,
          metadata: evidence.metadata,
        },
      };
    } catch (error: unknown) {
      return {
        content: `Memory route failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        isError: true,
        error: {
          name: error instanceof Error ? error.name : "MemoryRouteError",
          code: "MEMORY_ROUTE_FAILED",
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }
}
