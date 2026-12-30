import type { MaybeContextualArg } from "@decaf-ts/core";
import type { SubagentService } from "../../subagent/SubagentService";
import type {
  SubagentRunResult,
  SubagentStartRequest,
} from "../../subagent/types";
import type {
  AgentCallEntry,
  AgentCallService,
} from "../../studio/AgentCallService";
import { AGENT_PROFILE_LIMITS } from "../../../../shared/agents";
import {
  Tool,
  type JsonSchema,
  type ToolDefinition,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  SubagentToolError,
  buildStartRequest,
  renderSubagentResult,
  requireString,
  subagentResultMeta,
  type SubagentToolDependencies,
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

const AGENT_DELEGATION_REFUSED_ARGS = ["model", "systemPrompt", "maxDepth"];

function oneLineDescription(description: string | undefined): string {
  return String(description ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\{\{/g, "")
    .replace(/\}\}/g, "")
    .slice(0, AGENT_PROFILE_LIMITS.description.max);
}

function rosterLine(entry: AgentCallEntry): string | undefined {
  const text = oneLineDescription(entry.description);
  return text.length > 0 ? `- ${entry.callName}: ${text}` : undefined;
}

async function resolveAgentCall(
  agentCalls: AgentCallService | undefined,
  raw: unknown,
  args: Record<string, any>,
  ctxArgs: MaybeContextualArg<any>[]
): Promise<AgentCallEntry | undefined> {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new SubagentToolError(
      "subagent_spawn agent must be a non-empty call name",
      "INVALID_REQUEST"
    );
  }
  const callName = raw.trim();
  const refused = AGENT_DELEGATION_REFUSED_ARGS.filter(
    (field) => args?.[field] !== undefined
  );
  if (refused.length > 0) {
    throw new SubagentToolError(
      `subagent_spawn with agent cannot set ${refused.join(", ")}; the agent record supplies them`,
      "INVALID_REQUEST"
    );
  }
  const entry = agentCalls
    ? await agentCalls.resolve(callName, ...ctxArgs)
    : undefined;
  if (!entry) {
    const known = (agentCalls?.list() ?? [])
      .map((candidate) => candidate.callName)
      .sort();
    throw new SubagentToolError(
      `No agent named "${callName}". Known agents: ${
        known.length > 0 ? known.join(", ") : "none"
      }`,
      "INVALID_REQUEST"
    );
  }
  return entry;
}

async function runDelegation(
  subagents: SubagentService,
  mode: "spawn" | "fork",
  args: Record<string, any>,
  context: ToolExecutionContext,
  ctxArgs: MaybeContextualArg<any>[],
  agentCalls?: AgentCallService,
  consults?: SubagentToolDependencies["consults"]
): Promise<ToolOutput> {
  const parentSessionId = requireString(
    context?.sessionId,
    "A subagent delegation requires a calling session id"
  );
  const prompt = requireString(args?.prompt, "subagent delegation prompt");
  if (mode === "fork" && args?.agent !== undefined) {
    throw new SubagentToolError(
      "subagent_fork does not take an agent",
      "INVALID_REQUEST"
    );
  }
  const agent =
    mode === "spawn"
      ? await resolveAgentCall(agentCalls, args?.agent, args ?? {}, ctxArgs)
      : undefined;
  if (mode === "spawn" && agent) {
    const flow = consults?.();
    if (flow?.canConsult()) {
      const consultRequest = buildStartRequest(
        args,
        parentSessionId,
        prompt,
        undefined,
        agent.agentProfileId
      );
      const answered = await flow.consult(consultRequest, ...ctxArgs);
      return {
        content: JSON.stringify({
          asked: answered.label,
          taskId: answered.taskId,
          note: "The answer arrives by itself. End your turn, or go on with other work.",
        }),
        meta: {
          childSessionId: answered.childSessionId,
          parentSessionId,
          provider: "spawn",
          depth: answered.depth,
          label: answered.label,
        },
      };
    }
  }
  const request: StartRequest = buildStartRequest(
    args,
    parentSessionId,
    prompt,
    context?.signal,
    agent?.agentProfileId
  );
  if (request.maxDepth !== undefined && agent === undefined) {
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
 * child settles so the caller receives the child's result in the same turn;
 * with an agent and a flow that can consult, it answers at once with `asked`
 * and the answer arrives later as a wake of the conversation.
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

  /** Consecutive spawns of one message may run together. */
  override readonly runsAlongside = true;

  /**
   * @description Create a spawn tool bound to the subagent seam
   * @param {SubagentService} subagents - the seam that owns child sessions.
   * @param {AgentCallService} [agentCalls] - callable agents for the optional `agent` argument.
   * @param {SubagentToolDependencies["consults"]} [consults] - resolves the task flow, read at each call.
   */
  constructor(
    private readonly subagents: SubagentService,
    private readonly agentCalls?: AgentCallService,
    private readonly consults?: SubagentToolDependencies["consults"]
  ) {
    super();
  }

  /** Whether the flow answers a called agent at once; read at each call. */
  private canConsult(): boolean {
    try {
      return Boolean(this.consults?.()?.canConsult());
    } catch {
      return false;
    }
  }

  /**
   * @description Describe the spawn tool, adding the callable agents when any exist
   * @summary Reads the roster the agent-call service keeps in memory, so the
   * definition is ready synchronously at every prompt assembly. Only agents
   * with a description are listed, alphabetically, at most fifty, each on one
   * line and cut at the description limit. When the flow can consult, the
   * description also says that the call answers at once and the answer arrives
   * by itself.
   * @return {ToolDefinition} the current tool definition.
   */
  override definition(): ToolDefinition {
    const base = super.definition();
    const calls = this.agentCalls?.list() ?? [];
    if (calls.length === 0) return base;
    const described = calls
      .filter(
        (entry) =>
          typeof entry.description === "string" &&
          entry.description.trim().length > 0
      )
      .sort((left, right) => left.callName.localeCompare(right.callName))
      .slice(0, 50);
    const lines = described
      .map((entry) => rosterLine(entry))
      .filter((line): line is string => line !== undefined);
    const roster =
      lines.length > 0
        ? `You may call a registered agent by passing agent with one of these call names:\n${lines.join(
            "\n"
          )}`
        : "You may call a registered agent by passing agent with its call name.";
    const consulting = this.canConsult();
    const baseDescription = consulting
      ? base.description.replace(
          "The call blocks until the child turn finishes and returns the child result, including the child session id for later message/interrupt calls.",
          "Without an agent the call blocks until the child turn finishes and returns the child result; the child session id returns for later message/interrupt calls either way."
        )
      : base.description;
    const consult = consulting
      ? "With agent the call answers at once, and the answer of the agent arrives by itself later: end your turn, or go on with other work."
      : "";
    return {
      ...base,
      description: `${baseDescription}\n\n${roster}${consult ? `\n\n${consult}` : ""}`,
      parameters: {
        ...base.parameters,
        properties: {
          ...(base.parameters?.properties ?? {}),
          agent: {
            type: "string",
            description:
              "Optional call name of the registered agent to run; with it the agent's record supplies its text and settings.",
          },
        },
      },
    };
  }

  /**
   * @description Spawn and run one child
   * @summary With an agent and a flow that can consult, the call answers at
   * once with `asked`, `taskId` and a note, and the answer of the agent arrives
   * later as a wake of the conversation; without it the call blocks as before.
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
      ctxArgs,
      this.agentCalls,
      this.consults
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
