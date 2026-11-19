/**
 * @description Shared base for workflow tools
 * @summary The harness registry accepts any object exposing a name, a
 * description, an object parameter schema, and an `execute` function. This base
 * supplies the model-facing `definition()` so each tool only declares its
 * identity and body.
 * @class WorkflowToolBase
 * @abstract
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export abstract class WorkflowToolBase {
  /**
   * @description Unique tool name used by model tool calls
   * @type {string}
   * @readonly
   */
  abstract readonly name: string;
  /**
   * @description Model-facing description of the tool
   * @type {string}
   * @readonly
   */
  abstract readonly description: string;
  /**
   * @description JSON Schema object describing the accepted arguments
   * @type {Record<string, any>}
   * @readonly
   */
  abstract readonly parameters: Record<string, any>;

  /**
   * @description Whether the guard pipeline must approve each call
   * @type {boolean}
   * @readonly
   */
  readonly requiresApproval: boolean = false;

  /**
   * @description Describe the tool for registration and LLM request schemas
   * @return {Object} the tool definition.
   * @category Plugins
   */
  definition(): {
    name: string;
    description: string;
    parameters: Record<string, any>;
    requiresApproval: boolean;
  } {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Run the tool
   * @param {Record<string, any>} args - decoded tool arguments.
   * @param {Object} [execution] - per-call execution context.
   * @return {Promise<any>} the model-facing tool output.
   * @category Plugins
   */
  abstract execute(
    args: Record<string, any>,
    execution?: Record<string, any>
  ): Promise<{ content: string; isError?: boolean }>;
}
