import { WorkflowValidationError } from "../../shared/errors.js";
import type { WorkflowSubagentService } from "../services/WorkflowSubagentService.js";
import { WorkflowToolBase } from "./base.js";

const DESCRIPTION = [
  "Start exactly one child agent for one task, with an optional explicit model route.",
  "",
  "The child runs as a durable harness session and reports back when its turn finishes. `agent_preset` selects a preset: `poteto-agent` (implementation discipline), `comment-sicko` (read-only comment review), `readonly` (read-only research), or `general`. `provider` and `model` must be supplied together and must name the active harness provider; omit both to inherit the parent route. `maxDepth` can only lower the configured delegation cap. Use `pstack_roles` to discover configured role routes and `pstack_models` to verify served routes.",
].join("\n");

/**
 * @description Model-facing `pstack_subagent` tool
 * @summary Starts one child per call through the delegation service. The tool
 * requires the parent session id from the execution context.
 * @class PstackSubagentTool
 * @extends WorkflowToolBase
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export class PstackSubagentTool extends WorkflowToolBase {
  readonly name = "pstack_subagent";
  readonly description = DESCRIPTION;
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    properties: {
      description: {
        type: "string",
        description: "Short label for the child and its session title.",
      },
      prompt: {
        type: "string",
        description: "The full task brief for the child.",
      },
      agent_preset: {
        type: "string",
        enum: ["poteto-agent", "comment-sicko", "readonly", "general"],
        description: "Child preset; defaults to general.",
      },
      name: {
        type: "string",
        description:
          "Optional 1-32 character lower-case child name; must not be 'lead'.",
      },
      provider: {
        type: "string",
        description: "Provider id for an explicit route; requires model.",
      },
      model: {
        type: "string",
        description: "Model id for an explicit route; requires provider.",
      },
      reasoning_effort: {
        type: "string",
        description: "Reasoning effort token for an explicit route.",
      },
      cwd: {
        type: "string",
        description: "Optional working directory for the child.",
      },
      maxDepth: {
        type: "integer",
        minimum: 1,
        description: "Optional depth cap; may only lower the configured cap.",
      },
    },
    required: ["description", "prompt"],
  };

  constructor(private readonly subagents: WorkflowSubagentService) {
    super();
  }

  /**
   * @description Delegate one child
   * @param {Record<string, any>} args - the delegation arguments.
   * @param {Object} execution - per-call context carrying the parent session.
   * @return {Promise<Object>} the rendered child outcome.
   * @throws {WorkflowValidationError} when the execution has no session id.
   * @category Plugins
   */
  async execute(
    args: Record<string, any>,
    execution: Record<string, any> = {}
  ): Promise<{ content: string; isError?: boolean }> {
    const sessionId = execution.sessionId;
    if (typeof sessionId !== "string" || sessionId === "") {
      throw new WorkflowValidationError(
        "pstack_subagent requires the parent session id"
      );
    }
    const result = await this.subagents.delegate(sessionId, {
      description: args.description,
      prompt: args.prompt,
      agent: args.agent_preset,
      ...(args.name === undefined ? {} : { name: args.name }),
      ...(args.provider === undefined ? {} : { provider: args.provider }),
      ...(args.model === undefined ? {} : { model: args.model }),
      ...(args.reasoning_effort === undefined
        ? {}
        : { reasoningEffort: args.reasoning_effort }),
      ...(args.cwd === undefined ? {} : { cwd: args.cwd }),
      ...(args.maxDepth === undefined ? {} : { maxDepth: args.maxDepth }),
    });
    return { content: this.subagents.render(result) };
  }
}
