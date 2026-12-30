import type { MaybeContextualArg } from "@decaf-ts/core";
import type { ToolRegistry } from "../ToolRegistry";
import {
  SubagentForkTool,
  SubagentSpawnTool,
} from "./subagent.delegate.tool";
import {
  SubagentInterruptTool,
  SubagentListTool,
  SubagentMessageTool,
} from "./subagent.control.tool";
import type { SubagentToolDependencies } from "./subagent.shared";

export * from "./subagent.shared";
export * from "./subagent.delegate.tool";
export * from "./subagent.control.tool";

/**
 * @description Register the built-in subagent tools on a registry
 * @summary Installs `subagent_spawn`, `subagent_fork`, `subagent_message`,
 * `subagent_interrupt`, and `subagent_list`, sharing one subagent seam and one
 * agent loop. The tools only wire the seam's own authority model, so their
 * registration is reversible and owns no lifecycle of its own.
 * @param {ToolRegistry} registry - the target registry.
 * @param {SubagentToolDependencies} deps - the seam and agent loop to use.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @returns {function(): void} an idempotent disposer that unwinds every
 * registration in reverse order.
 * @throws {HarnessError} when a subagent tool name is already registered
 * (propagated from {@link ToolRegistry.register}).
 * @function registerSubagentTools
 * @category Tools
 */
export function registerSubagentTools(
  registry: ToolRegistry,
  deps: SubagentToolDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const tools = [
    new SubagentSpawnTool(deps.subagents, deps.agentCalls, deps.consults),
    new SubagentForkTool(deps.subagents),
    new SubagentMessageTool(deps),
    new SubagentInterruptTool(deps.subagents),
    new SubagentListTool(deps.subagents),
  ];
  const disposers = tools.map((tool) => registry.register(tool, ...args));
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
