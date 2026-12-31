/**
 * @module harness-slack/backend/bundle
 * @description Bundle registration of the slack plugin.
 * @summary Registers the settings row, the settings controller and the notices
 * service, and hands the encrypted secret store and the task/workflow sources
 * to them. Every registration is pushed through `ctx.effect`, so disabling the
 * plugin unwinds it; `registerAlways` keeps the settings row and its routes
 * mounted while the plugin is off.
 */
import "reflect-metadata";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { SlackSettings } from "../shared/models/SlackSettings.js";
import { SlackSettingsController } from "./http/SlackSettingsController.js";
import {
  SlackNoticesService,
  type SlackBusLike,
  type SlackTaskEventsLike,
  type SlackWorkflowsReader,
} from "./services/SlackNoticesService.js";
import { SlackSettingsService, type SlackSecretStoreLike } from "./services/SlackSettingsService.js";

// Only the settings service checks the values, so no generated route may write the row. Applied
// here, as `shared/` cannot import for-nest.
expose("never")(SlackSettings);

interface SlackBundleContext {
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
  effect(dispose: () => void): void;
  readonly secrets?: SlackSecretStoreLike;
  readonly bus?: SlackBusLike;
  readonly context?: unknown;
}

function tasksOf(): SlackTaskEventsLike | undefined {
  try {
    return Service.get("harness-tasks") as unknown as SlackTaskEventsLike;
  } catch {
    return undefined;
  }
}

function workflowsOf(): SlackWorkflowsReader | undefined {
  try {
    const service = Service.get("harness-workflows") as unknown as {
      getRun(runId: string): Promise<{ variables?: Record<string, unknown>; pendingOptions?: string[]; pendingNodeId?: string; input?: string }>;
      get(id: string): Promise<{ name?: string }>;
    };
    return {
      getRun: (runId) => service.getRun(runId),
      get: (id) => service.get(id),
    };
  } catch {
    return undefined;
  }
}

/** What runs while the plugin is on. */
const activation = defineBundle({
  name: "slack",
  register(context: PluginContext): void {
    const ctx = context as unknown as SlackBundleContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(SlackSettings));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(SlackSettingsController));
    }
    const settings = Service.get<SlackSettingsService>("harness-slack-settings");
    settings.attachSecrets(ctx.secrets);
    const notices = Service.get<SlackNoticesService>("harness-slack-notices");
    ctx.effect(
      notices.attach({
        bus: ctx.bus,
        tasks: tasksOf(),
        workflows: workflowsOf(),
        settings,
        context: ctx.context,
      })
    );
  },
});

/**
 * @description Slack harness bundle with what outlives a disable
 * @summary Registers the `SlackSettings` model, the `/slack` settings
 * controller and the notices service. `registerAlways` keeps the settings
 * model and its routes mounted, so the settings still read and save after the
 * plugin is turned off at run time. `defineBundle` keeps only `register`, so it
 * is added here.
 * @const slackBundle
 * @category Plugins
 */
export const slackBundle = {
  ...activation,
  registerAlways(context: PluginContext): void {
    const ctx = context as unknown as SlackBundleContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(SlackSettings, { always: true }));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(SlackSettingsController, { always: true }));
    }
  },
};

export default slackBundle;
