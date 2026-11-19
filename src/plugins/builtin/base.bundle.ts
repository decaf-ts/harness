import "reflect-metadata";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { BundledSkillProvider } from "../../core/skills/BundledSkillProvider.js";
import { SkillFsProvider } from "../../core/skills/SkillFsProvider.js";
import { SkillTool } from "../../core/tools/builtin/skill.tool.js";
import { registerBuiltinTools } from "../../core/tools/builtin/index.js";
import {
  HarnessToolsEnvironment,
  type ToolRegistry,
} from "../../core/tools/ToolRegistry.js";
import {
  TOOL_POST_EXECUTE_EVENT,
  type ToolGuardMode,
  type ToolPostExecutionContext,
} from "../../core/tools/pipeline.js";
import { resolveToolGuardMode } from "../../server/env.js";
import { registerHarnessInspectTool } from "../tools/harness-inspect.tool.js";
import { registerHarnessPluginsTool } from "../tools/harness-plugins.tool.js";
import type { HarnessBundle, BundleContext } from "../types.js";
import { resolveHarnessSourceRoot } from "./source.js";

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
 * @description Locate the bundled skill directory shipped with the harness
 * @summary Checks the explicit environment override first, then the module
 * directory, and finally the source and package layouts. Bundled skills are
 * static read-only package data, so a missing directory simply skips the
 * provider instead of failing boot.
 * @return {string | undefined} the bundled skill root when it exists.
 * @function bundledSkillsRoot
 * @category Plugins
 */
function bundledSkillsRoot(): string | undefined {
  const override = process.env.HARNESS__BUNDLED_SKILLS_DIR;
  const moduleDir = typeof __dirname === "string" ? __dirname : undefined;
  const candidates = [
    ...(override ? [override] : []),
    ...(moduleDir
      ? [
          join(moduleDir, "skills"),
          join(moduleDir, "..", "..", "..", "skills"),
          join(moduleDir, "..", "..", "..", "..", "skills"),
        ]
      : []),
    join(process.cwd(), "skills"),
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

/**
 * @description Base harness bundle
 * @summary Registers the built-in tool set, the skills provider and tool, the
 * bundled creator skill, the skill-catalog republisher, the plugin management
 * and runtime inspection tools, the prompt tool-schema provider, the
 * workspace/guard/source prompt sections, and the agent-loop step limit.
 * Everything is a reversible effect so a profile can be composed and unwound.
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

    if (ctx.plugins) {
      ctx.effect(registerHarnessPluginsTool(tools, ctx.plugins, ctx.context));
    }
    ctx.effect(
      registerHarnessInspectTool(
        tools,
        {
          registry: ctx.registry,
          bus: ctx.bus,
          tools,
          skills: ctx.skills,
          prompts: ctx.prompts,
          plugins: ctx.plugins,
        },
        ctx.context
      )
    );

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

    const bundledRoot = bundledSkillsRoot();
    if (bundledRoot) {
      ctx.effect(
        ctx.skills.registerProvider(
          new BundledSkillProvider({
            name: "harness-bundled",
            root: bundledRoot,
            rank: 50,
          }),
          ctx.context
        )
      );
    }

    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        (payload: ToolPostExecutionContext) => {
          if (payload.result?.isError) return;
          if (
            payload.tool?.name !== "fs_write" &&
            payload.tool?.name !== "fs_edit"
          ) {
            return;
          }
          const requested = payload.call?.args?.path;
          if (typeof requested !== "string") return;
          provider.observeMutation(resolve(workspaceRoot, requested));
        },
        ctx.context
      )
    );

    if (ctx.skillCatalog) {
      ctx.effect(ctx.skillCatalog.initialize(ctx.context));
    }

    const sourceRoot = resolveHarnessSourceRoot();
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
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:source",
          order: -940,
          text: `Harness source checkout: ${sourceRoot}
Use this checkout when a task concerns the harness itself: its services, tools, prompt sections, plugins, or UI. Read it to understand behavior; obtain approval before changing it and keep upstream reference trees untouched.`,
        },
        ctx.context
      )
    );

    ctx.agents.configure({ maxSteps: 8 }, ctx.context);
  },
};
