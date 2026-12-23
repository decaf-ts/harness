import "reflect-metadata";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";

/**
 * Minimal tool execution context for the subagent tool suites. The tools only
 * read `sessionId` (and optionally `signal`); the workspace fields mirror what
 * the real registry supplies.
 */
export function toolContext(
  sessionId: string,
  signal?: AbortSignal
): ToolExecutionContext {
  const root = process.cwd();
  return {
    sessionId,
    workspaceRoot: root,
    workingDirectory: root,
    ...(signal ? { signal } : {}),
  };
}
