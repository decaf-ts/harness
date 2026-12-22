/**
 * @module harness-git/backend/bundle
 * @description Bundle registration of the git plugin.
 * @summary Registers the persisted settings model and the workspace git
 * controller, keeps the live settings updated through `onConfigChange`,
 * registers the sandboxed preview route and keeps the opt-in `git_worktree`
 * tool in step with the `agentTool` setting. Every registration and the
 * abortable git runner are pushed through `ctx.effect`.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { normalizeGitSettings } from "../shared/settings.js";
import { GitSettings } from "../shared/models/GitSettings.js";
import { GitController } from "./http/GitController.js";
import {
  createGitPreviewHandler,
  GitPreviewService,
} from "./http/git-preview.route.js";
import { GitBranchService } from "./services/GitBranchService.js";
import { GitRepositoryService } from "./services/GitRepositoryService.js";
import { GitSettingsService } from "./services/GitSettingsService.js";
import { GitWorktreeTool } from "./tools/git-worktree.tool.js";

interface GitBundleContext {
  config?: Readonly<Record<string, unknown>>;
  context: any;
  onConfigChange?: (
    handler: (
      config: Readonly<Record<string, unknown>>,
      changedKeys: ReadonlyArray<string>
    ) => void | Promise<void>
  ) => () => void;
  registerModel?: (model: unknown, options?: { always?: boolean }) => () => void;
  registerController?: (controller: unknown) => () => void;
  registerRoute?: (route: {
    method?: string;
    path: string;
    description?: string;
    handler: (request: any, response: any) => Promise<void>;
  }) => () => void;
  tools?: {
    register(tool: unknown, context?: unknown): () => void;
  };
  effect(disposer: () => void | Promise<void>, options?: unknown): void;
}

const pluginLog = Logging.for("HarnessGitPlugin");

/**
 * @description Git harness bundle
 * @const gitBundle
 * @category Plugins
 */
export const gitBundle = defineBundle({
  name: "git",
  register(context: PluginContext): void {
    const ctx = context as unknown as GitBundleContext;
    const settings = Service.get<GitSettingsService>("harness-git-settings");
    settings.configureSeed(ctx.config ?? {});
    const repository = Service.get<GitRepositoryService>(
      "harness-git-repository"
    );
    repository.resetRunner();
    ctx.effect(() => repository.dispose());
    const branchService = Service.get<GitBranchService>("harness-git-branch");
    branchService.resetRunner();
    ctx.effect(() => branchService.dispose());

    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(GitSettings));
    }

    let current = normalizeGitSettings(ctx.config ?? {});
    let disposeTool: (() => void) | undefined;
    const syncTool = (): void => {
      if (current.agentTool) {
        if (
          disposeTool === undefined &&
          ctx.tools &&
          typeof ctx.tools.register === "function"
        ) {
          disposeTool = ctx.tools.register(new GitWorktreeTool(), ctx.context);
        }
      } else if (disposeTool !== undefined) {
        disposeTool();
        disposeTool = undefined;
      }
    };
    ctx.effect(() => {
      disposeTool?.();
      disposeTool = undefined;
    });

    if (typeof ctx.onConfigChange === "function") {
      ctx.effect(
        ctx.onConfigChange(async (config) => {
          current = normalizeGitSettings(config);
          await settings.applyConfig(config, ctx.context);
          syncTool();
        })
      );
    }
    syncTool();

    const preview = Service.get<GitPreviewService>("harness-git-preview");
    ctx.effect(() => preview.clear());
    if (typeof ctx.registerRoute === "function") {
      ctx.effect(
        ctx.registerRoute({
          method: "GET",
          path: "/git-preview/*",
          description: "Serves the preview of a file at a git revision.",
          handler: createGitPreviewHandler(),
        })
      );
    }

    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(GitController));
    }

    pluginLog.info("Registered git harness bundle");
  },
});

/**
 * @description Bundles exported by this package
 * @const bundles
 * @category Plugins
 */
export const bundles = [gitBundle];

export default gitBundle;
