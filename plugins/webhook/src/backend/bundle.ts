/**
 * @module harness-webhook/backend/bundle
 * @description Bundle registration of the webhook plugin.
 * @summary Registers the stored settings model, initializes the `harness-webhooks` runtime with the host session,
 * agent, workspace and preset services, registers the raw GitHub ingress route
 * (`POST /webhooks/github/:segment`) and the local-only settings controller.
 * When the host has `harness-workflow-triggers`, it also registers the
 * `workflow-triggers` rule and the `github` note of that service; without it, the
 * rule is not registered and one warning is logged.
 * The deployment's configuration and `onConfigChange` set only the values used while no
 * settings row exists.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import type { WebhookSettings } from "../shared/contracts.js";
import { WebhookSettingsForm } from "../shared/models/WebhookSettingsForm.js";
import { WebhookSettingsService } from "./services/WebhookSettingsService.js";
import { GithubWebhookController } from "./github/GithubWebhookController.js";
import { WebhookSettingsController } from "./http/WebhookSettingsController.js";
import { WebhookRuntimeService } from "./services/WebhookRuntimeService.js";
import {
  workflowTriggerRule,
  type WorkflowTriggerEvent,
} from "./workflowRule.js";

// The row decides what may enter: no generated route. Applied here, as `shared/` cannot import
// for-nest.
expose("never")(WebhookSettingsForm);

interface WebhookBundleContext {
  registerModel(model: unknown, options?: { always?: boolean }): () => void;
  config?: Readonly<Record<string, unknown>>;
  onConfigChange?: (
    handler: (
      config: Readonly<Record<string, unknown>>,
      changedKeys: ReadonlyArray<string>
    ) => void
  ) => () => void;
  sessions: any;
  agents: any;
  llm?: any;
  context: unknown;
  resolve?<T>(key: string): T;
  require?<T>(key: string): T;
  registerRoute?(route: {
    method?: string | readonly string[];
    path: string;
    description?: string;
    handler: (request: any, response: any, next: (error?: unknown) => void) => void | Promise<void>;
  }): () => void;
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
  effect(disposer: () => void | Promise<void>, options?: any): void;
}

function resolveService<T>(ctx: WebhookBundleContext, key: string): T {
  for (const fn of [ctx.require, ctx.resolve]) {
    if (typeof fn === "function") {
      try {
        const value = fn.call(ctx, key);
        if (value !== undefined && value !== null) return value as T;
      } catch {
        // Try the next resolver.
      }
    }
  }
  return Service.get(key as any) as unknown as T;
}

const pluginLog = Logging.for("HarnessWebhookPlugin");

function sanitizeLogValue(value: unknown): string {
  const text = String(value ?? "");
  let cleaned = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    cleaned += code < 32 || code === 127 ? "" : char;
  }
  return cleaned;
}

interface WorkflowTriggersOwner {
  fire(event: WorkflowTriggerEvent): Promise<void>;
  useNote(
    kind: "github",
    read: () => Promise<string | undefined>
  ): () => void;
}

/** The workflow trigger owner, or nothing on a host that does not have it. */
function workflowTriggersOf(
  ctx: WebhookBundleContext
): WorkflowTriggersOwner | undefined {
  try {
    const service = resolveService<Partial<WorkflowTriggersOwner> | undefined>(
      ctx,
      "harness-workflow-triggers"
    );
    if (
      service &&
      typeof service.fire === "function" &&
      typeof service.useNote === "function"
    ) {
      return service as WorkflowTriggersOwner;
    }
  } catch {
    // An older host has no workflow trigger owner.
  }
  return undefined;
}

/** What runs while the plugin is on: the runtime and the GitHub route. */
const activation = defineBundle({
  name: "webhook",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as unknown as WebhookBundleContext;
    ctx.effect(ctx.registerModel(WebhookSettingsForm));
    const settings = Service.get<WebhookSettingsService>("harness-webhook-settings");
    await settings.configure(ctx.config, ctx.context as any);
    const getSettings = (): WebhookSettings => settings.snapshot();
    if (typeof ctx.onConfigChange === "function") {
      ctx.effect(ctx.onConfigChange((config) => settings.configureSeed(config)));
    }
    const runtime = Service.get<WebhookRuntimeService>("harness-webhooks");
    const disposeRuntime = runtime.initialize({
      sessions: ctx.sessions,
      agents: ctx.agents,
      workspaces: resolveService<any>(ctx, "harness-workspace-registry"),
      permissions: resolveService<any>(ctx, "harness-permissions"),
      presets: resolveService<any>(ctx, "harness-presets"),
      llm: ctx.llm ?? resolveService<any>(ctx, "harness-llm"),
      getSettings,
      context: ctx.context,
    }, ctx.context as any);
    ctx.effect(disposeRuntime);
    const triggers = workflowTriggersOf(ctx);
    if (triggers) {
      ctx.effect(runtime.register(workflowTriggerRule(triggers)));
      ctx.effect(
        triggers.useNote("github", async () =>
          settings.snapshot().enabled
            ? undefined
            : "The GitHub entry is turned off"
        )
      );
    } else {
      pluginLog.warn(
        "The workflow trigger service is not available; the workflow rule was not registered"
      );
    }
    const controller = new GithubWebhookController({
      getSettings,
      runtime,
      env: () => process.env,
      log: (entry) => {
        const deliveryId = sanitizeLogValue(entry.deliveryId);
        pluginLog.info("github webhook delivery", {
          deliveryId,
          status: entry.status,
        });
      },
    });
    if (typeof ctx.registerRoute === "function") {
      ctx.effect(
        ctx.registerRoute({
          method: "POST",
          path: "/webhooks/github/:segment",
          description:
            "Accepts a signed GitHub webhook delivery for the configured source and dispatches it to registered rules.",
          handler: controller.handle,
        })
      );
    }
  },
});

/**
 * @description Webhook harness bundle
 * @const webhookBundle
 * @category Plugins
 * @summary `registerAlways` mounts the settings route and its model, so the settings still save after the plugin is
 * turned off at run time. `defineBundle` keeps only `register`, so it is added here.
 */
export const webhookBundle = {
  ...activation,
  async registerAlways(context: PluginContext): Promise<void> {
    const ctx = context as unknown as WebhookBundleContext;
    ctx.effect(ctx.registerModel(WebhookSettingsForm, { always: true }));
    await Service.get<WebhookSettingsService>("harness-webhook-settings").configure(ctx.config, ctx.context as any);
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(WebhookSettingsController, { always: true }));
    }
  },
};

export default webhookBundle;
