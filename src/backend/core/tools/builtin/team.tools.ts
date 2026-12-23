import type { MaybeContextualArg } from "@decaf-ts/core";
import type { ToolRegistry } from "../ToolRegistry";
import {
  TeamTaskCreateTool,
  TeamTaskGetTool,
  TeamTaskListTool,
  TeamTaskUpdateTool,
} from "./team.tasks.tool";
import { TeamRunTool } from "./team.run.tool";
import type { TeamToolDependencies } from "./team.shared";

export * from "./team.shared";
export * from "./team.tasks.tool";
export * from "./team.run.tool";

export function registerTeamTools(
  registry: ToolRegistry,
  deps: TeamToolDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const tools = [
    new TeamTaskCreateTool(deps.teams),
    new TeamTaskListTool(deps.teams),
    new TeamTaskGetTool(deps.teams),
    new TeamTaskUpdateTool(deps.teams),
    new TeamRunTool(deps),
  ];
  const disposers = tools.map((tool) => registry.register(tool, ...args));
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
