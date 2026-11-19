/**
 * @description A JSON Schema document describing tool parameters
 * @typedef {Record<string, any>} JsonSchema
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export type JsonSchema = Record<string, any>;

/**
 * @description Execution context handed to the `ask_user_question` tool
 * @summary Mirrors the subset of the harness tool execution context the terminal
 * tool reads. `sessionId` is the durable session the question belongs to and
 * `signal` carries cancellation from the agent loop.
 * @interface TerminalExecution
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalExecution {
  /** Durable session id. */
  sessionId: string;
  /** Workspace containment root. */
  workspaceRoot: string;
  /** Working directory of the current turn. */
  workingDirectory: string;
  /** Abort signal for the current turn. */
  signal?: AbortSignal;
}
