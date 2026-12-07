import type { MaybeContextualArg } from "@decaf-ts/core";
import {
  SubagentTeamNodeExecutor,
  TeamRunner,
} from "../../team/TeamRunner";
import type { TeamNode, TeamRunResult } from "../../team/types";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  TeamToolError,
  requireObjectArray,
  requireTeamString,
  requireStringArray,
  teamIdOfArgs,
  type TeamToolDependencies,
} from "./team.shared";

export const TEAM_RUN_TOOL_NAME = "team_run";

const RUN_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["nodes"],
  properties: {
    teamId: {
      type: "string",
      description:
        "Team identity; defaults to the calling session id (the implicit team root).",
    },
    actorId: {
      type: "string",
      description:
        "Identity that claims each node; defaults to the team id.",
    },
    isLead: {
      type: "boolean",
      description: "Whether the caller is the Team Lead.",
    },
    nodes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "subject", "description"],
        properties: {
          id: { type: "string", description: "Stable node/task id." },
          subject: { type: "string", description: "Concise node title." },
          description: {
            type: "string",
            description: "Complete node brief and acceptance criteria.",
          },
          blockedBy: {
            type: "array",
            items: { type: "string" },
            description: "Node ids that must complete first.",
          },
          writeScopes: {
            type: "array",
            items: { type: "string" },
            description: "Advisory workspace-relative write prefixes.",
          },
        },
      },
      description:
        "The task DAG. Dependencies must reference other node ids; a cycle is rejected before any node runs.",
    },
  },
};

export class TeamRunTool extends Tool {
  readonly name = TEAM_RUN_TOOL_NAME;
  readonly description =
    "Execute a two-or-more-node task DAG to completion. Nodes run after their blockedBy nodes complete, each node is claimed via compare-and-set, and a failed node surfaces a structured error while unreachable nodes never start.";
  readonly parameters = RUN_PARAMETERS;

  constructor(private readonly deps: TeamToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const runner =
      this.deps.runner ?? new TeamRunner(this.deps.teams);
    const executor =
      this.deps.executor ?? this.subagentExecutor(context?.sessionId);
    const teamId = teamIdOfArgs(args ?? {}, context?.sessionId);
    const nodes = requireObjectArray(args?.nodes, "nodes").map(
      (node): TeamNode => ({
        id: requireTeamString(node.id, "node id"),
        subject: requireTeamString(node.subject, "node subject"),
        description: requireTeamString(node.description, "node description"),
        blockedBy: requireStringArray(node.blockedBy, "node blockedBy"),
        writeScopes: requireStringArray(node.writeScopes, "node writeScopes"),
      })
    );
    const result = await runner.run(
      {
        teamId,
        nodes,
        actorId: requireTeamString(args?.actorId ?? teamId, "actorId"),
        isLead: args?.isLead === true,
        executor,
        ...(context?.signal === undefined ? {} : { signal: context.signal }),
      },
      ...ctxArgs
    );
    return {
      content: renderRunResult(result),
      meta: {
        teamId: result.teamId,
        completed: Object.keys(result.results),
      },
    };
  }

  private subagentExecutor(
    sessionId: string | undefined
  ): SubagentTeamNodeExecutor {
    if (!this.deps.subagents) {
      throw new TeamToolError(
        "team_run requires a subagent service or an explicit executor",
        "UNAVAILABLE"
      );
    }
    if (!sessionId) {
      throw new TeamToolError(
        "team_run requires a calling session id for subagent delegation"
      );
    }
    return new SubagentTeamNodeExecutor({
      subagents: this.deps.subagents,
      parentSessionId: sessionId,
      ...(this.deps.provider === undefined
        ? {}
        : { provider: this.deps.provider }),
      ...(this.deps.systemPrompt === undefined
        ? {}
        : { systemPrompt: this.deps.systemPrompt }),
      ...(this.deps.maxSteps === undefined
        ? {}
        : { maxSteps: this.deps.maxSteps }),
    });
  }
}

function renderRunResult(result: TeamRunResult): string {
  const nodes = Object.entries(result.results).map(
    ([id, value]) => `${id}: ${value.content}`
  );
  return [
    `team ${result.teamId} completed ${nodes.length} node(s)`,
    ...nodes,
  ].join("\n");
}
