import type { MaybeContextualArg } from "@decaf-ts/core";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../tools/Tool";
import type { AgenticChildResolution } from "./types";

/**
 * @description Result returned to the orchestrator after a delegation.
 * @summary Identifies the spawned child session plus its depth, label, and final
 * text so the tool can render the result and stamp delegation metadata.
 * @interface AgenticDelegateOutcome
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticDelegateOutcome {
  childSessionId: string;
  agentId: string;
  label: string;
  depth: number;
  content: string;
}

/**
 * @description Callback the runtime supplies to run one child delegation.
 * @summary The {@link AgentDelegateTool} validates the arguments and delegates
 * the actual child spawn, turn loop, and persistence to this executor.
 * @typedef {Function} AgenticDelegateExecutor
 * @param {AgenticChildResolution} child - the selected child agent.
 * @param {string} prompt - the task brief for the child.
 * @param {string|undefined} label - optional human-readable delegation label.
 * @returns {Promise<AgenticDelegateOutcome>} the settled child result.
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export type AgenticDelegateExecutor = (
  child: AgenticChildResolution,
  prompt: string,
  label: string | undefined
) => Promise<AgenticDelegateOutcome>;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * @description Tool that lets the orchestrator delegate a task to a child agent.
 * @summary Exposes the resolved child roster as a JSON-schema enum, validates
 * the requested agent and prompt, and forwards the call to an
 * {@link AgenticDelegateExecutor}. Unknown agents, empty prompts, and executor
 * failures return an `isError` tool output instead of throwing.
 * @class AgentDelegateTool
 * @extends Tool
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export class AgentDelegateTool extends Tool {
  readonly name: string;
  readonly description: string;
  readonly parameters: JsonSchema;
  /** Several delegations in one message run at the same time. */
  override readonly runsAlongside = true;

  /**
   * @param {string} name - the tool name exposed to the orchestrator.
   * @param {AgenticChildResolution[]} children - child agents the orchestrator
   * may delegate to.
   * @param {AgenticDelegateExecutor} delegate - callback that runs a delegation.
   */
  constructor(
    name: string,
    private readonly children: readonly AgenticChildResolution[],
    private readonly delegate: AgenticDelegateExecutor
  ) {
    super();
    this.name = name;
    const roster = children
      .map(
        (child) =>
          `${child.agentId} (${child.name}${
            child.role ? `, ${child.role}` : ""
          }${child.description ? ` - ${child.description}` : ""})`
      )
      .join("; ");
    this.description =
      "Delegate one self-contained task to a named child agent. The child runs with its own instructions, tools and model, and returns its answer. " +
      "Several calls in one message run at the same time. " +
      `Available child agents: ${roster}.`;
    this.parameters = {
      type: "object",
      additionalProperties: false,
      required: ["agent", "prompt"],
      properties: {
        agent: {
          type: "string",
          enum: children.map((child) => child.agentId),
          description: "The id of the child agent from the available roster.",
        },
        prompt: {
          type: "string",
          description:
            "The complete task brief for the child. The child sees only this brief plus its own instructions.",
        },
        label: {
          type: "string",
          description: "Short human-readable label for the delegation.",
        },
      },
    };
  }

  /**
   * @description Validate the tool arguments and run the delegation.
   * @param {Record<string, any>} args - `agent`, `prompt`, and optional `label`.
   * @param {ToolExecutionContext} _context - tool execution context.
   * @param {...MaybeContextualArg<any>} _ctxArgs - contextual arguments.
   * @returns {Promise<ToolOutput>} the child result, or an `isError` output for
   * an unknown agent, an empty prompt, or a failed delegation.
   */
  async execute(
    args: Record<string, any>,
    _context: ToolExecutionContext,
    ..._ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const agentId = text(args?.agent);
    const child = this.children.find((entry) => entry.agentId === agentId);
    if (!child) {
      return {
        content: `Unknown child agent "${agentId}". Available: ${this.children
          .map((entry) => entry.agentId)
          .join(", ")}.`,
        isError: true,
      };
    }
    const prompt = text(args?.prompt);
    if (!prompt) {
      return {
        content: "A delegation requires a non-empty prompt.",
        isError: true,
      };
    }
    const label = text(args?.label) || undefined;
    try {
      const outcome = await this.delegate(child, prompt, label);
      return {
        content: [
          `delegated to: ${child.name} (${child.agentId})`,
          `child session: ${outcome.childSessionId}`,
          `depth: ${outcome.depth}; label: ${outcome.label}`,
          "",
          outcome.content || "(the child produced no text)",
        ].join("\n"),
        meta: {
          childSessionId: outcome.childSessionId,
          agentId: outcome.agentId,
          label: outcome.label,
          depth: outcome.depth,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: `Delegation to "${child.name}" failed: ${message}`,
        isError: true,
        meta: { agentId: child.agentId },
      };
    }
  }
}
