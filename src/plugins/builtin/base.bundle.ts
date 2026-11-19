import "reflect-metadata";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { SkillFsProvider } from "../../core/skills/SkillFsProvider.js";
import { SkillTool } from "../../core/tools/builtin/skill.tool.js";
import { registerBuiltinTools } from "../../core/tools/builtin/index.js";
import {
  HarnessToolsEnvironment,
  type ToolRegistry,
} from "../../core/tools/ToolRegistry.js";
import type { ToolGuardMode } from "../../core/tools/pipeline.js";
import { resolveToolGuardMode } from "../../server/env.js";
import type { HarnessBundle, BundleContext } from "../types.js";

/**
 * @description Workspace root the built-in tools are confined to
 * @param {BundleContext} ctx - the bundle context.
 * @return {string} the absolute workspace root.
 * @function workspaceRootOf
 * @category Plugins
 */
function workspaceRootOf(ctx: BundleContext): string {
  const configured = ctx.tools.settings(ctx.context).workspaceRoot;
  if (typeof configured === "string" && configured.length > 0) {
    return resolve(configured);
  }
  return resolve(HarnessToolsEnvironment.harness.tools.workspaceRoot);
}

/**
 * @description Base harness bundle
 * @summary Registers the built-in tool set, the skills provider and tool, the
 * prompt tool-schema provider, the workspace/guard prompt sections, and the
 * agent-loop step limit. Everything is a reversible effect so a profile can be
 * composed and unwound.
 * @const baseBundle
 * @category Plugins
 */
export const baseBundle: HarnessBundle = {
  name: "base",
  register(ctx: BundleContext): void {
    const settings = HarnessToolsEnvironment.harness;
    const workspaceRoot = workspaceRootOf(ctx);
    const guardMode: ToolGuardMode = resolveToolGuardMode();
    const tools: ToolRegistry = ctx.tools;

    tools.configure(
      {
        guardMode,
        workspaceRoot,
        maxConcurrent: settings.tools.maxConcurrent,
      },
      ctx.context
    );

    ctx.effect(registerBuiltinTools(tools, {}, ctx.context));
    ctx.effect(tools.register(new SkillTool(ctx.skills), ctx.context));

    ctx.effect(
      ctx.prompts.tools(
        () => {
          const definitions = tools.list(ctx.context);
          return {
            schemas: definitions.map((definition) => ({
              name: definition.name,
              description: definition.description,
              parameters: definition.parameters,
            })),
            knownNames: definitions.map((definition) => definition.name),
          };
        },
        ctx.context
      )
    );

    const provider = new SkillFsProvider({
      workspaceRoot,
      projectRoots: [join(workspaceRoot, ".harness", "skills")],
      userRoots: [join(homedir(), ".decaf-harness", "skills")],
      watch: true,
    });
    ctx.effect(ctx.skills.registerProvider(provider, ctx.context));

    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:workspace",
          order: -950,
          text: `Workspace root: ${workspaceRoot}`,
        },
        ctx.context
      )
    );
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:guard",
          order: -900,
          text: `Tool guard mode: ${guardMode}`,
        },
        ctx.context
      )
    );

    ctx.agents.configure({ maxSteps: 8 }, ctx.context);
  },
};
