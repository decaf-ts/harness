import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../../shared/errors";
import type { DeliverableService } from "../../deliverables/DeliverableService";
import type { DeliverableKind } from "../../deliverables/types";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import type { ToolRegistry } from "../ToolRegistry";

/**
 * @description Tool name for the present flow
 * @const PRESENT_TOOL_NAME
 * @category Tools
 */
export const PRESENT_TOOL_NAME = "present";

const PRESENT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path"],
  properties: {
    path: {
      type: "string",
      description:
        "Workspace-relative path of the delivered file to record and reference.",
    },
    title: {
      type: "string",
      description: "Human-friendly title; defaults to the file name.",
    },
    kind: {
      type: "string",
      enum: ["file"],
      description: "Artifact kind. Only files are supported.",
    },
    mimeType: {
      type: "string",
      description: "Optional MIME type of the delivered file.",
    },
    description: {
      type: "string",
      description: "Optional short description of the deliverable.",
    },
  },
};

/**
 * @description Built-in `present` tool that records and references a deliverable
 * @summary Delegates to {@link DeliverableService.present}, which validates the
 * path inside the workspace, persists a durable record and reference, and starts
 * observing the file for create/change/delete. A missing path surfaces as the
 * structured missing-reference error.
 * @class PresentTool
 * @extends Tool
 * @category Tools
 */
export class PresentTool extends Tool {
  /**
   * @description Tool name, `present`
   */
  readonly name = PRESENT_TOOL_NAME;

  /**
   * @description Model-facing description of the present tool
   */
  readonly description =
    "Present a delivered file to the user and record a durable, stable reference to it. Use after writing a file the user asked for. Fails with a structured error when the path does not exist.";

  /**
   * @description JSON schema requiring a workspace-relative `path`
   */
  readonly parameters = PRESENT_PARAMETERS;

  /**
   * @description Create the present tool over a deliverable service
   * @param {DeliverableService} deliverables - the deliverables service.
   */
  constructor(private readonly deliverables: DeliverableService) {
    super();
  }

  /**
   * @description Record and reference a delivered file
   * @param {Record<string, any>} args - `path` plus optional metadata.
   * @param {ToolExecutionContext} context - supplies session and workspace root.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the projected deliverable as JSON plus a
   * `deliverable` metadata field.
   * @throws {DeliverableMissingReferenceError} when the path does not exist.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>
  ): Promise<ToolOutput> {
    const deliverable = await this.deliverables.present(
      {
        path: args?.path,
        ...(typeof args?.title === "string" ? { title: args.title } : {}),
        ...(typeof args?.kind === "string"
          ? { kind: args.kind as DeliverableKind }
          : {}),
        ...(typeof args?.mimeType === "string"
          ? { mimeType: args.mimeType }
          : {}),
        ...(typeof args?.description === "string"
          ? { description: args.description }
          : {}),
      },
      {
        sessionId: context.sessionId,
        workspaceRoot: context.workspaceRoot,
      },
      ...ctxArgs
    );
    return {
      content: JSON.stringify(deliverable, null, 2),
      meta: { deliverable },
    };
  }
}

/**
 * @description Dependencies for {@link registerPresentTool}
 * @interface PresentToolDependencies
 * @category Tools
 */
export interface PresentToolDependencies {
  deliverables: DeliverableService;
}

/**
 * @description Register the `present` tool on a tool registry
 * @param {ToolRegistry} registry - the target registry.
 * @param {PresentToolDependencies} dependencies - the deliverable service.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @returns {function(): void} an idempotent disposer.
 * @function registerPresentTool
 * @category Tools
 */
export function registerPresentTool(
  registry: ToolRegistry,
  dependencies: PresentToolDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  if (!dependencies?.deliverables) {
    throw new HarnessError(
      "registerPresentTool requires the deliverable service",
      "DeliverableConfigError",
      400
    );
  }
  const dispose = registry.register(
    new PresentTool(dependencies.deliverables),
    ...args
  );
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    dispose();
  };
}
