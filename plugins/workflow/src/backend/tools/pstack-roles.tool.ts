import type { WorkflowRoleService } from "../services/WorkflowRoleService.js";
import { WorkflowToolBase } from "./base.js";

const DESCRIPTION = [
  "List every workflow role with its shape and configured routes as structured provider, model, and reasoningEffort values.",
  "",
  "Read-only. Use it to pick the provider, model, and reasoningEffort to pass to `pstack_subagent`. A role with no configured route inherits the parent route when provider and model are omitted.",
].join("\n");

/**
 * @description Model-facing `pstack_roles` tool
 * @summary Reports the role manifest and the routes configured through the
 * persisted role service, annotated with the live model catalogue.
 * @class PstackRolesTool
 * @extends WorkflowToolBase
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export class PstackRolesTool extends WorkflowToolBase {
  readonly name = "pstack_roles";
  readonly description = DESCRIPTION;
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    properties: {},
  };

  constructor(private readonly roles: WorkflowRoleService) {
    super();
  }

  /**
   * @description Read and render the role catalogue
   * @return {Promise<Object>} the rendered catalogue.
   * @category Plugins
   */
  async execute(): Promise<{ content: string; isError?: boolean }> {
    const catalogue = await this.roles.catalogue();
    return { content: this.roles.render(catalogue) };
  }
}
