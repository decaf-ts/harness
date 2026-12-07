import type { MaybeContextualArg } from "@decaf-ts/core";
import type { SubagentService } from "../../subagent/SubagentService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  SubagentToolError,
  assertDescendant,
  collectDescendants,
  requireString,
  responseText,
  type SubagentToolDependencies,
} from "./subagent.shared";

/**
 * @description Registered name of the child listing tool
 * @const SUBAGENT_LIST_TOOL_NAME
 * @category Tools
 */
export const SUBAGENT_LIST_TOOL_NAME = "subagent_list";

/**
 * @description Registered name of the child messaging tool
 * @const SUBAGENT_MESSAGE_TOOL_NAME
 * @category Tools
 */
export const SUBAGENT_MESSAGE_TOOL_NAME = "subagent_message";

/**
 * @description Registered name of the child interrupt tool
 * @const SUBAGENT_INTERRUPT_TOOL_NAME
 * @category Tools
 */
export const SUBAGENT_INTERRUPT_TOOL_NAME = "subagent_interrupt";

const LIST_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    sessionId: {
      type: "string",
      description:
        "Optional; when supplied it must be the calling session id. The tool always lists the caller's own subtree.",
    },
  },
};

const MESSAGE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sessionId", "message"],
  properties: {
    sessionId: {
      type: "string",
      description:
        "The child session id to message, as returned by subagent_spawn, subagent_fork, or subagent_list.",
    },
    message: {
      type: "string",
      description:
        "The follow-up message to deliver as the child's next turn input.",
    },
  },
};

const INTERRUPT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sessionId"],
  properties: {
    sessionId: {
      type: "string",
      description: "The child session id to interrupt, from subagent_list.",
    },
    reason: {
      type: "string",
      description: "Optional reason recorded on the child session.",
    },
  },
};

/**
 * @description Built-in `subagent_list` tool
 * @summary Lists the calling session's whole subagent subtree from the durable
 * parent links. It cannot see a sibling or an unrelated tree; a supplied
 * `sessionId` other than the caller is rejected. `running` only means a turn is
 * executing, not that the child succeeded.
 * @class SubagentListTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SubagentListTool(subagents);
 * const output = await tool.execute({}, context);
 * ```
 */
export class SubagentListTool extends Tool {
  /**
   * @description Tool name, `subagent_list`
   */
  readonly name = SUBAGENT_LIST_TOOL_NAME;

  /**
   * @description Model-facing description of the listing tool
   */
  readonly description =
    "List the calling session's subagent subtree: every child session created through delegation, with its label, provider, depth, and whether a turn is currently running. Siblings and unrelated trees are never visible.";

  /**
   * @description JSON schema for the listing arguments
   */
  readonly parameters = LIST_PARAMETERS;

  /**
   * @description Create a listing tool bound to the subagent seam
   * @param {SubagentService} subagents - the seam that owns child sessions.
   */
  constructor(private readonly subagents: SubagentService) {
    super();
  }

  /**
   * @description Read the caller's subtree
   * @param {Record<string, any>} args - optional `sessionId` guard.
   * @param {ToolExecutionContext} context - the calling session context.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the subtree rows and metadata.
   * @throws {SubagentToolError} `UNAUTHORIZED` when `sessionId` names another session.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const callerSessionId = requireString(
      context?.sessionId,
      "A subagent listing requires a calling session id"
    );
    const requested =
      typeof args?.sessionId === "string" ? args.sessionId.trim() : "";
    if (requested.length > 0 && requested !== callerSessionId) {
      throw new SubagentToolError(
        "subagent_list can only list the calling session's subtree",
        "UNAUTHORIZED"
      );
    }

    const children = await collectDescendants(
      this.subagents,
      callerSessionId,
      ...ctxArgs
    );
    const lines = [`subagents: ${children.length}`];
    if (children.length === 0) {
      lines.push("(no subagent descendants)");
    }
    for (const child of children) {
      lines.push(
        `${child.childSessionId} [${
          child.active ? "running" : "inactive"
        }] provider=${child.provider} depth=${child.depth} label=${JSON.stringify(
          child.label
        )}`
      );
    }
    return {
      content: lines.join("\n"),
      meta: {
        parentSessionId: callerSessionId,
        count: children.length,
        children: children.map((child) => ({
          childSessionId: child.childSessionId,
          parentSessionId: child.parentSessionId,
          provider: child.provider,
          depth: child.depth,
          label: child.label,
          context: child.context,
          active: child.active,
        })),
      },
    };
  }
}

/**
 * @description Built-in `subagent_message` tool
 * @summary Delivers a follow-up message to one descendant by resuming its
 * session with a new agent turn. Authority is proved from the durable parent
 * links, so a caller cannot message a sibling or an unrelated child. The call
 * blocks until the child's next turn settles and returns its text.
 * @class SubagentMessageTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SubagentMessageTool({ subagents, agents });
 * const output = await tool.execute(
 *   { sessionId: childId, message: "also check the tests" },
 *   context
 * );
 * ```
 */
export class SubagentMessageTool extends Tool {
  /**
   * @description Tool name, `subagent_message`
   */
  readonly name = SUBAGENT_MESSAGE_TOOL_NAME;

  /**
   * @description Model-facing description of the messaging tool
   */
  readonly description =
    "Send a follow-up message to one of your child sessions and receive its reply. The child must be an existing descendant of the calling session and must not have a turn in progress. The call blocks until the child's next turn settles.";

  /**
   * @description JSON schema for the messaging arguments
   */
  readonly parameters = MESSAGE_PARAMETERS;

  /**
   * @description Create a messaging tool bound to the seam and agent loop
   * @param {SubagentToolDependencies} deps - the services the tool may use.
   */
  constructor(private readonly deps: SubagentToolDependencies) {
    super();
  }

  /**
   * @description Resume one descendant session with a message
   * @param {Record<string, any>} args - `sessionId` and `message`.
   * @param {ToolExecutionContext} context - the calling session context.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the child reply and turn metadata.
   * @throws {SubagentToolError} `INVALID_REQUEST` for missing args,
   * `UNAUTHORIZED` for a non-descendant target, `UNAVAILABLE` when the child is
   * still running or the agent loop is unavailable.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const callerSessionId = requireString(
      context?.sessionId,
      "subagent_message requires a calling session id"
    );
    const targetSessionId = requireString(
      args?.sessionId,
      "subagent_message sessionId"
    );
    const message = requireString(
      args?.message,
      "subagent_message message"
    );
    const { subagents, agents, llm } = this.deps;
    if (!agents) {
      throw new SubagentToolError(
        "subagent_message requires an agent loop",
        "UNAVAILABLE"
      );
    }
    await assertDescendant(
      subagents,
      callerSessionId,
      targetSessionId,
      ...ctxArgs
    );
    if (subagents.isActive(targetSessionId)) {
      throw new SubagentToolError(
        `Subagent "${targetSessionId}" is still running; wait for its turn to finish before messaging it`,
        "UNAVAILABLE"
      );
    }

    const turn = await agents.runTurn(
      targetSessionId,
      message,
      {
        ...(context?.signal ? { signal: context.signal } : {}),
        ...(llm ? { llm } : {}),
      },
      ...ctxArgs
    );
    const content = responseText(turn.response);
    return {
      content: content || "(the child produced no text)",
      meta: {
        childSessionId: targetSessionId,
        finishReason: turn.finishReason,
        steps: turn.steps,
        cancelled: turn.cancelled,
      },
    };
  }
}

/**
 * @description Built-in `subagent_interrupt` tool
 * @summary Cancels the active turn of one descendant through the subagent
 * seam. Authority is proved from the durable parent links. Interrupting a child
 * that is not running is a safe no-op reported as `accepted: false`.
 * @class SubagentInterruptTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SubagentInterruptTool(subagents);
 * const output = await tool.execute({ sessionId: childId }, context);
 * ```
 */
export class SubagentInterruptTool extends Tool {
  /**
   * @description Tool name, `subagent_interrupt`
   */
  readonly name = SUBAGENT_INTERRUPT_TOOL_NAME;

  /**
   * @description Model-facing description of the interrupt tool
   */
  readonly description =
    "Ask one of your child sessions to stop its current turn. The call returns immediately after the stop is requested. Interrupting a child that is not running is a no-op; the child session remains available for a later subagent_message.";

  /**
   * @description JSON schema for the interrupt arguments
   */
  readonly parameters = INTERRUPT_PARAMETERS;

  /**
   * @description Create an interrupt tool bound to the subagent seam
   * @param {SubagentService} subagents - the seam that owns child sessions.
   */
  constructor(private readonly subagents: SubagentService) {
    super();
  }

  /**
   * @description Cancel one descendant's active turn
   * @param {Record<string, any>} args - `sessionId` and optional `reason`.
   * @param {ToolExecutionContext} context - the calling session context.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} whether an active child accepted the stop.
   * @throws {SubagentToolError} `INVALID_REQUEST` for missing args or
   * `UNAUTHORIZED` for a non-descendant target.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const callerSessionId = requireString(
      context?.sessionId,
      "subagent_interrupt requires a calling session id"
    );
    const targetSessionId = requireString(
      args?.sessionId,
      "subagent_interrupt sessionId"
    );
    const reason =
      typeof args?.reason === "string" && args.reason.trim().length > 0
        ? args.reason.trim()
        : undefined;
    await assertDescendant(
      this.subagents,
      callerSessionId,
      targetSessionId,
      ...ctxArgs
    );
    const accepted = await this.subagents.cancel(
      targetSessionId,
      reason,
      ...ctxArgs
    );
    return {
      content: accepted
        ? `interrupt requested for ${targetSessionId}`
        : `no active child "${targetSessionId}" to interrupt`,
      meta: { childSessionId: targetSessionId, accepted },
    };
  }
}
