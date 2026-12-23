import type { MaybeContextualArg } from "@decaf-ts/core";
import type { SubagentService } from "../../subagent/SubagentService";
import type {
  SubagentRunResult,
  SubagentStartRequest,
} from "../../subagent/types";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  buildStartRequest,
  renderSubagentResult,
  requireString,
  subagentResultMeta,
} from "./subagent.shared";

/**
 * @description Registered name of the spawn delegation tool
 * @const SUBAGENT_SPAWN_TOOL_NAME
 * @category Tools
 */
export const SUBAGENT_SPAWN_TOOL_NAME = "subagent_spawn";

/**
 * @description Registered name of the fork delegation tool
 * @const SUBAGENT_FORK_TOOL_NAME
 * @category Tools
 */
export const SUBAGENT_FORK_TOOL_NAME = "subagent_fork";

const DELEGATE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["prompt"],
  properties: {
    prompt: {
      type: "string",
      description:
        "The full task brief for the child. The child receives it as the input of its first turn.",
    },
    label: {
      type: "string",
      description:
        "Short human-readable label for the child and its session title.",
    },
    model: {
      type: "string",
      description:
        "Optional model id for the child turn; omit to inherit the parent's model.",
    },
    maxDepth: {
      type: "integer",
      minimum: 1,
      description:
        "Optional delegation depth cap for this child; the seam rejects a value above its configured cap.",
    },
    systemPrompt: {
      type: "string",
      description: "Optional extra system prompt appended to the child turn.",
    },
    maxSteps: {
      type: "integer",
      minimum: 1,
      description: "Optional maximum number of LLM steps for the child turn.",
    },
  },
};

type StartRequest = Omit<SubagentStartRequest, "provider">;

async function runDelegation(
  subagents: SubagentService,
  mode: "spawn" | "fork",
  args: Record<string, any>,
  context: ToolExecutionContext,
  ctxArgs: MaybeContextualArg<any>[]
): Promise<ToolOutput> {
  const parentSessionId = requireString(
    context?.sessionId,
    "A subagent delegation requires a calling session id"
  );
  const prompt = requireString(args?.prompt, "subagent delegation prompt");
  const request: StartRequest = buildStartRequest(
    args,
    parentSessionId,
    prompt,
    context?.signal
  );
  if (request.maxDepth !== undefined) {
    request.maxDepth = Math.min(request.maxDepth, subagents.maxDepth);
  }
  const result: SubagentRunResult =
    mode === "spawn"
      ? await subagents.spawn(request, ...ctxArgs)
      : await subagents.fork(request, ...ctxArgs);
  return {
    content: renderSubagentResult(result),
    meta: subagentResultMeta(result),
  };
}

/**
 * @description Built-in `subagent_spawn` tool
 * @summary Starts one fresh child session with no inherited context and runs
 * its turn through the subagent seam. Every call is scoped to the calling
 * session; the seam enforces depth and persistence. The tool blocks until the
 * child settles so the caller receives the child's result in the same turn.
 * @class SubagentSpawnTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SubagentSpawnTool(subagents);
 * const output = await tool.execute({ prompt: "review the diff" }, context);
 * ```
 */
export class SubagentSpawnTool extends Tool {
  /**
   * @description Tool name, `subagent_spawn`
   */
  readonly name = SUBAGENT_SPAWN_TOOL_NAME;

  /**
   * @description Model-facing description of the spawn tool
   */
  readonly description =
    "Delegate one task to a fresh child agent that does not see this conversation. The call blocks until the child turn finishes and returns the child result, including the child session id for later message/interrupt calls.";

  /**
   * @description JSON schema for the delegation arguments
   */
  readonly parameters = DELEGATE_PARAMETERS;

  /**
   * @description Create a spawn tool bound to the subagent seam
   * @param {SubagentService} subagents - the seam that owns child sessions.
   */
  constructor(private readonly subagents: SubagentService) {
    super();
  }

  /**
   * @description Spawn and run one child
   * @param {Record<string, any>} args - the delegation arguments.
   * @param {ToolExecutionContext} context - the calling session context.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the child outcome and its metadata.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return runDelegation(
      this.subagents,
      "spawn",
      args ?? {},
      context,
      ctxArgs
    );
  }
}

/**
 * @description Built-in `subagent_fork` tool
 * @summary Starts one child session seeded with the parent's completed-turn
 * prefix and runs its turn through the subagent seam. Control events are
 * filtered by the fork provider, so the child cannot replay the parent's
 * subagent logs. Blocks until the child settles.
 * @class SubagentForkTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SubagentForkTool(subagents);
 * const output = await tool.execute({ prompt: "continue from here" }, context);
 * ```
 */
export class SubagentForkTool extends Tool {
  /**
   * @description Tool name, `subagent_fork`
   */
  readonly name = SUBAGENT_FORK_TOOL_NAME;

  /**
   * @description Model-facing description of the fork tool
   */
  readonly description =
    "Delegate one task to a child agent forked from this conversation's completed turns. The child does not see the current in-flight turn. The call blocks until the child turn finishes and returns the child result, including the child session id for later message/interrupt calls.";

  /**
   * @description JSON schema for the delegation arguments
   */
  readonly parameters = DELEGATE_PARAMETERS;

  /**
   * @description Create a fork tool bound to the subagent seam
   * @param {SubagentService} subagents - the seam that owns child sessions.
   */
  constructor(private readonly subagents: SubagentService) {
    super();
  }

  /**
   * @description Fork and run one child
   * @param {Record<string, any>} args - the delegation arguments.
   * @param {ToolExecutionContext} context - the calling session context.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the child outcome and its metadata.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return runDelegation(
      this.subagents,
      "fork",
      args ?? {},
      context,
      ctxArgs
    );
  }
}
