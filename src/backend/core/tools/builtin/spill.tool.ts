import { SpillStore } from "../SpillStore";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";

/**
 * @description Tool name for retrieving a spilled artifact
 * @const SPILL_TOOL_NAME
 * @category Tools
 */
export const SPILL_TOOL_NAME = "spill";

const SPILL_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["locator"],
  properties: {
    locator: {
      type: "string",
      description:
        "The locator from a spill notice. Must point inside the spill store root.",
    },
    offset: {
      type: "number",
      description: "Zero-based first line to return (text artifacts).",
    },
    limit: {
      type: "number",
      description: "Maximum number of lines to return (text artifacts).",
    },
  },
};

/**
 * @description Built-in `spill` tool for retrieving spilled tool output
 * @summary Reads a previously spilled artifact by its opaque locator. Text
 * artifacts are returned as numbered lines with an optional line window; image
 * artifacts are returned as the full base64 payload with a descriptor header.
 * The {@link SpillStore} enforces the path guard, so a locator that escapes the
 * spill root or points at a non-file is rejected.
 * @class SpillTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SpillTool(store);
 * const output = await tool.execute({ locator: ref.locator }, context);
 * ```
 */
export class SpillTool extends Tool {
  /**
   * @description Tool name, `spill`
   */
  readonly name = SPILL_TOOL_NAME;

  /**
   * @description Model-facing description of the retrieval tool
   */
  readonly description =
    "Retrieve the full content of an oversized tool result that was spilled to durable storage. Provide the locator from the spill notice; optional offset/limit select text lines.";

  /**
   * @description JSON schema accepting a required `locator` and optional
   * `offset`/`limit`
   */
  readonly parameters = SPILL_PARAMETERS;

  /**
   * @description Create a retrieval tool bound to a spill store
   * @param {SpillStore} store - the store that produced the locator.
   */
  constructor(private readonly store: SpillStore) {
    super();
  }

  /**
   * @description Read a spilled artifact by locator
   * @summary Resolves the locator through the store's path guard, then formats
   * text as numbered lines or an image as a descriptor plus base64 payload.
   * @param {Record<string, any>} args - `locator` (required), `offset`, `limit`.
   * @param {ToolExecutionContext} context - the execution context.
   * @param {...any[]} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the retrieved content plus artifact metadata.
   * @throws {HarnessError} when the locator is unsafe or missing.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: any[]
  ): Promise<ToolOutput> {
    const locator = String(args.locator ?? "");
    const offset =
      Number.isInteger(args.offset) && args.offset > 0 ? args.offset : 0;
    const limit =
      Number.isInteger(args.limit) && args.limit > 0
        ? args.limit
        : undefined;
    const read = await this.store.read(
      locator,
      { offset, limit },
      ...ctxArgs
    );
    const meta: Record<string, any> = {
      locator: read.locator,
      kind: read.kind,
      bytes: read.bytes,
      offset: read.offset,
      limit: read.limit,
      totalLines: read.totalLines,
      truncated: read.truncated,
      sessionId: context.sessionId,
    };
    if (read.kind === "image") {
      meta.mimeType = read.mimeType;
      return {
        content: `[image ${read.mimeType ?? "application/octet-stream"}, ${
          read.bytes
        } bytes]\n${read.content}`,
        meta,
      };
    }
    const numbered = read.content
      .split("\n")
      .map((line, index) => `${read.offset + index + 1}|${line}`)
      .join("\n");
    return { content: numbered, meta };
  }
}
