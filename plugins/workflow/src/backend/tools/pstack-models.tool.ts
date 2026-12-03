import { WorkflowValidationError } from "../../shared/errors.js";
import type { WorkflowCatalogueService } from "../services/WorkflowCatalogueService.js";
import { WorkflowToolBase } from "./base.js";

const DESCRIPTION = [
  "List the exact model routes this deployment serves.",
  "",
  "Read-only. Use it only for setup-time discovery or to verify that a route exists. It reports the live harness provider and its configured model, so a role route names a route that exists instead of a guessed slug.",
  "",
  "`provider` limits discovery to one registered provider id; omit it to list the active provider.",
].join("\n");

/**
 * @description Model-facing `pstack_models` tool
 * @summary Reports the live harness model catalogue. The tool never invents a
 * provider, model, or reasoning-effort token; it reports what the active
 * provider serves.
 * @class PstackModelsTool
 * @extends WorkflowToolBase
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export class PstackModelsTool extends WorkflowToolBase {
  readonly name = "pstack_models";
  readonly description = DESCRIPTION;
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    properties: {
      provider: {
        type: "string",
        description:
          "A registered provider id; omit for the active provider.",
      },
    },
  };

  constructor(private readonly catalogue: WorkflowCatalogueService) {
    super();
  }

  /**
   * @description Collect and render the catalogue
   * @param {Record<string, any>} args - optional `provider` filter.
   * @return {Promise<Object>} the rendered catalogue.
   * @throws {WorkflowValidationError} when `provider` is not a string.
   * @category Plugins
   */
  async execute(
    args: Record<string, any>
  ): Promise<{ content: string; isError?: boolean }> {
    if (args.provider !== undefined && typeof args.provider !== "string") {
      throw new WorkflowValidationError(
        "pstack_models provider must be a string when present"
      );
    }
    const catalogue = await this.catalogue.catalogue(
      args.provider as string | undefined
    );
    return { content: this.catalogue.render(catalogue) };
  }
}
