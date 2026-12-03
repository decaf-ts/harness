import { WorkflowValidationError } from "../../shared/errors.js";
import type { WorkflowSubagentService } from "../services/WorkflowSubagentService.js";
import { WorkflowToolBase } from "./base.js";

const DESCRIPTION =
  "Interrupt a running workflow child started by `pstack_subagent`. Pass the child session id and an optional reason; the child turn stops at the next cancellation point.";

/**
 * @description Model-facing `pstack_interrupt` tool
 * @summary Aborts one live child session through the delegation service.
 * @class PstackInterruptTool
 * @extends WorkflowToolBase
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export class PstackInterruptTool extends WorkflowToolBase {
  readonly name = "pstack_interrupt";
  readonly description = DESCRIPTION;
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    properties: {
      sessionId: {
        type: "string",
        description: "The child session id to interrupt.",
      },
      reason: {
        type: "string",
        description: "Optional reason recorded on the child session.",
      },
    },
    required: ["sessionId"],
  };

  constructor(private readonly subagents: WorkflowSubagentService) {
    super();
  }

  /**
   * @description Interrupt a child
   * @param {Record<string, any>} args - the child id and optional reason.
   * @return {Promise<Object>} the interrupt outcome.
   * @throws {WorkflowValidationError} when `sessionId` is missing.
   * @category Plugins
   */
  async execute(
    args: Record<string, any>,
    execution: Record<string, any> = {}
  ): Promise<{ content: string; isError?: boolean }> {
    if (typeof args.sessionId !== "string" || args.sessionId === "") {
      throw new WorkflowValidationError(
        "pstack_interrupt requires a sessionId"
      );
    }
    const callerSessionId = execution.sessionId;
    if (typeof callerSessionId !== "string" || callerSessionId === "") {
      throw new WorkflowValidationError(
        "pstack_interrupt requires the parent session id"
      );
    }
    const result = await this.subagents.interrupt(
      args.sessionId,
      typeof args.reason === "string" ? args.reason : undefined,
      callerSessionId
    );
    return {
      content: `interrupted child ${result.childSessionId}`,
    };
  }
}
