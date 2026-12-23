import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "../console/CreatorPipelineService.js";
import type {
  CreateCreatorRequestInput,
  PlanCreatorRequestInput,
} from "../console/types.js";

/**
 * @description Registered name of the creator pipeline model tool
 * @const HARNESS_IMPROVE_TOOL_NAME
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const HARNESS_IMPROVE_TOOL_NAME = "harness_improve";

const ACTIONS = [
  "create",
  "plan",
  "build",
  "preview",
  "diff",
  "get",
  "list",
  "audit",
  "cancel",
] as const;

type HarnessImproveAction = (typeof ACTIONS)[number];

const PARAMETERS: Record<string, any> = {
  type: "object",
  additionalProperties: false,
  required: ["action"],
  properties: {
    action: {
      type: "string",
      enum: [...ACTIONS],
      description: "Creator pipeline authoring or preview action.",
    },
    id: {
      type: "string",
      description:
        "Creator request id for plan/build/preview/diff/get/audit/cancel.",
    },
    prompt: {
      type: "string",
      description: "User's explicit improvement request (redacted before storage).",
    },
    target: {
      type: "string",
      description: "Target npm package name.",
    },
    source: {
      type: "string",
      description:
        "Optional confined local source directory (requires configured source roots).",
    },
    parts: {
      type: "object",
      description:
        "Parts of a new plugin (with `plan`); read from the prompt when omitted. The console writes no screen.",
      additionalProperties: false,
      properties: {
        screen: { type: "boolean" },
        settings: { type: "boolean" },
        tool: { type: "boolean" },
      },
    },
    files: {
      type: "array",
      description:
        "Optional authored proposal files; materialized into the per-request sandbox.",
      items: {
        type: "object",
        required: ["path", "content"],
        additionalProperties: false,
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
      },
    },
  },
};

/**
 * @description Execution context passed to the `harness_improve` tool
 * @interface HarnessImproveContext
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface HarnessImproveContext {
  sessionId: string;
  workspaceRoot: string;
  workingDirectory: string;
  signal?: AbortSignal;
}

/**
 * @description Model-facing output returned by the `harness_improve` tool
 * @interface HarnessImproveOutput
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface HarnessImproveOutput {
  content: string;
  isError?: boolean;
  meta?: Record<string, any>;
}

function approvalChannel(): "interactive" | "unavailable" {
  try {
    const tools = Service.get<any>("harness-tools");
    if (tools && typeof tools.approvalChannel === "function") {
      return tools.approvalChannel();
    }
    const settings =
      tools && typeof tools.settings === "function" ? tools.settings() : {};
    return settings?.guardMode === "ask" &&
      typeof settings?.approvalHandler === "function"
      ? "interactive"
      : "unavailable";
  } catch {
    return "unavailable";
  }
}

/**
 * @description Model tool exposing confined creator pipeline actions
 * @summary Never approves or applies a proposal; a human reviews preview/diff
 * in the creator console and decides there.
 * @class HarnessImproveTool
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class HarnessImproveTool {
  readonly name = HARNESS_IMPROVE_TOOL_NAME;
  readonly description =
    "Evaluate/improve the harness through the creator pipeline: create, plan, build, preview, diff, list, get, audit, or cancel a confined plugin proposal. " +
    "It never approves or applies; a human must review preview/diff on the creator console and approve/apply there.";
  readonly parameters = PARAMETERS;
  readonly requiresApproval = false;

  /**
   * @description Returns the tool definition exposed to the tool registry
   * @return {object} Name, description, parameters, and approval requirement.
   * @method definition
   */
  definition() {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Dispatches one creator pipeline action for the model
   * @param {Record<string, any>} args Action plus optional id/prompt/target/source/files.
   * @param {HarnessImproveContext} _context Execution context.
   * @param {...MaybeContextualArg<any>} ctxArgs Trailing decaf contextual arguments.
   * @return {Promise<HarnessImproveOutput>} Model-facing content, error flag, and metadata.
   * @method execute
   */
  async execute(
    args: Record<string, any>,
    _context: HarnessImproveContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<HarnessImproveOutput> {
    const action = String(args?.action ?? "") as HarnessImproveAction;
    if (!ACTIONS.includes(action)) {
      return {
        content: `Unsupported harness_improve action "${String(args?.action)}"; expected ${ACTIONS.join(", ")}`,
        isError: true,
      };
    }
    let pipeline: CreatorPipelineService;
    try {
      pipeline = Service.get<CreatorPipelineService>(
        CREATOR_PIPELINE_SERVICE_KEY
      );
    } catch {
      return {
        content:
          "The creator pipeline is not registered; enable the creator plugin/console.",
        isError: true,
      };
    }
    if (!pipeline.isConfigured()) {
      return {
        content:
          "The creator pipeline is not configured; enable the creator plugin/console.",
        isError: true,
      };
    }
    const id = typeof args?.id === "string" ? args.id.trim() : "";
    const requireId = (): string | undefined => {
      if (!id) {
        return `harness_improve action "${action}" requires a request id`;
      }
      return undefined;
    };
    let result: unknown;
    switch (action) {
      case "create": {
        const input: CreateCreatorRequestInput = {
          prompt: args.prompt,
          target: args.target,
          source: args.source,
          files: args.files,
        };
        result = await pipeline.create(input, ...ctxArgs);
        break;
      }
      case "plan": {
        const missing = requireId();
        if (missing) return { content: missing, isError: true };
        const input: PlanCreatorRequestInput = {
          parts: args.parts,
          target: args.target,
          source: args.source,
          files: args.files,
        };
        result = await pipeline.plan(id, input, ...ctxArgs);
        break;
      }
      case "build": {
        const missing = requireId();
        if (missing) return { content: missing, isError: true };
        result = await pipeline.build(id, ...ctxArgs);
        break;
      }
      case "preview":
      case "diff":
      case "get": {
        const missing = requireId();
        if (missing) return { content: missing, isError: true };
        const view = await pipeline.get(id, ...ctxArgs);
        if (action === "preview") {
          result = {
            requestId: view.id,
            status: view.status,
            preview: view.preview ?? null,
            diff: view.diff ?? null,
          };
        } else if (action === "diff") {
          result = { requestId: view.id, diff: view.diff ?? null };
        } else {
          result = view;
        }
        break;
      }
      case "list":
        result = await pipeline.list(...ctxArgs);
        break;
      case "audit": {
        const missing = requireId();
        if (missing) return { content: missing, isError: true };
        result = await pipeline.auditTrail(id, ...ctxArgs);
        break;
      }
      case "cancel": {
        const missing = requireId();
        if (missing) return { content: missing, isError: true };
        result = await pipeline.cancel(id, ...ctxArgs);
        break;
      }
    }
    const channel = approvalChannel();
    const warning =
      "Human approval is required on the creator console; this tool cannot approve, apply, or roll back.";
    const response =
      action === "create" || action === "preview"
        ? {
            ...(result && typeof result === "object" ? result : { result }),
            approvalRequired: true,
            canApply: false,
            approvalChannel: channel,
            warning,
          }
        : result;
    return {
      content: JSON.stringify(response, null, 2),
      meta: {
        action,
        result: response,
        ...(action === "create" || action === "preview"
          ? {
              approvalRequired: true,
              canApply: false,
              approvalChannel: channel,
              warning,
            }
          : {}),
      },
    };
  }
}

/**
 * @description Creates the `harness_improve` model tool instance
 * @return {HarnessImproveTool} a new tool instance.
 * @function createHarnessImproveTool
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function createHarnessImproveTool(): HarnessImproveTool {
  return new HarnessImproveTool();
}
