/**
 * @module harness-git/backend/bundle
 * @description Bundle registration of the git plugin.
 * @summary Registers the persisted settings model, the workspace git and
 * settings controllers, writes what `onConfigChange` changed to the settings
 * row, registers the sandboxed preview route and keeps the opt-in
 * `git_worktree` tool in step with the stored `agentTool` setting. Every registration and the
 * abortable git runner are pushed through `ctx.effect`.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { normalizeGitSettings, type GitSettingsValues } from "../shared/settings.js";
import { GitSettings } from "../shared/models/GitSettings.js";
import { GitController } from "./http/GitController.js";
import { GitSettingsController } from "./http/GitSettingsController.js";
import { GitWorkspaceSource } from "./updates/GitWorkspaceSource.js";
import {
  createGitPreviewHandler,
  GitPreviewService,
} from "./http/git-preview.route.js";
import { GitBranchService } from "./services/GitBranchService.js";
import { GitPullRequestService } from "./services/GitPullRequestService.js";
import { GitRepositoryService } from "./services/GitRepositoryService.js";
import { GitSettingsService } from "./services/GitSettingsService.js";
import { GitTaskDeliveryService } from "./services/GitTaskDeliveryService.js";
import { GitWorktreeTool } from "./tools/git-worktree.tool.js";
import { configureGitEnvironment, type GitEnvironmentBuilders } from "./git-runner.js";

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
  registerController?: (controller: unknown, options?: { always?: boolean }) => () => void;
  registerRoute?: (route: {
    method?: string;
    path: string;
    description?: string;
    handler: (request: any, response: any) => Promise<void>;
  }) => () => void;
  tools?: {
    register(tool: unknown, context?: unknown): () => void;
  };
  commandEnvironment?: GitEnvironmentBuilders;
  effect(disposer: () => void | Promise<void>, options?: unknown): void;
}

const pluginLog = Logging.for("HarnessGitPlugin");

/** What the git plugin registers while it is on. */
const activation = defineBundle({
  name: "git",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as unknown as GitBundleContext;
    const settings = Service.get<GitSettingsService>("harness-git-settings");
    settings.configureSeed(ctx.config ?? {});
    configureGitEnvironment(ctx.commandEnvironment);
    const repository = Service.get<GitRepositoryService>(
      "harness-git-repository"
    );
    repository.configureEnvironment(ctx.commandEnvironment);
    repository.resetRunner();
    ctx.effect(() => repository.dispose());
    const branchService = Service.get<GitBranchService>("harness-git-branch");
    branchService.configureEnvironment(ctx.commandEnvironment);
    branchService.resetRunner();
    ctx.effect(() => branchService.dispose());
    const pullRequestService = Service.get<GitPullRequestService>(
      "harness-git-pull-request"
    );
    pullRequestService.configureEnvironment(ctx.commandEnvironment);
    pullRequestService.resetRunner();
    ctx.effect(() => pullRequestService.dispose());
    const taskDelivery = Service.get<GitTaskDeliveryService>(
      "harness-git-task-delivery"
    );
    taskDelivery.configureEnvironment(ctx.commandEnvironment);
    taskDelivery.renewRunner();
    ctx.effect(() => taskDelivery.dispose());
    try {
      ctx.effect(
        Service.get<any>("harness-task-flow").useDelivery(taskDelivery)
      );
    } catch {
      // Without the task flow the plugin works as before.
    }

    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(GitSettings));
    }

    let disposeTool: (() => void) | undefined;
    const syncTool = ({ agentTool }: GitSettingsValues): void => {
      if (agentTool) {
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
        ctx.onConfigChange(async (config, changedKeys) => {
          settings.configureSeed(config);
          // Only what changed: the rest of the row may have been saved by the settings routes.
          const values = normalizeGitSettings(config) as unknown as Record<string, unknown>;
          await settings.update(
            Object.fromEntries(changedKeys.map((key) => [key, values[key]])),
            ctx.context
          );
        })
      );
    }
    ctx.effect(settings.onChange(syncTool));
    // With no model registry there is no row to read: the configuration is all there is.
    syncTool(
      typeof ctx.registerModel === "function"
        ? await settings.get(ctx.context)
        : normalizeGitSettings(ctx.config ?? {})
    );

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
      const updates = Service.get<Service & { register(source: GitWorkspaceSource): () => void }>(
        "harness-update-sources"
      );
      ctx.effect(updates.register(new GitWorkspaceSource(branchService)));
    }

    pluginLog.info("Registered git harness bundle");
  },
});

/**
 * @description Git harness bundle with what outlives a disable
 * @summary `registerAlways` mounts the settings routes and their model, so the settings page still saves after the
 * plugin is turned off at run time. `defineBundle` keeps only `register`, so it is added here.
 */
export const gitBundle = {
  ...activation,
  registerAlways(context: PluginContext): void {
    const ctx = context as unknown as GitBundleContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(GitSettings, { always: true }));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(GitSettingsController, { always: true }));
    }
  },
};

/**
 * @description Bundles exported by this package
 * @const bundles
 * @category Plugins
 */
export const bundles = [gitBundle];

export default gitBundle;
