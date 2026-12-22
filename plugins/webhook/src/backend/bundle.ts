/**
 * @module harness-webhook/backend/bundle
 * @description Bundle registration of the webhook plugin.
 * @summary Initializes the `harness-webhooks` runtime with the host session,
 * agent, workspace and preset services, registers the raw GitHub ingress route
 * (`POST /webhooks/github/:segment`) and the local-only settings controller,
 * and keeps the live configuration updated through `onConfigChange`.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import type { WebhookSettings } from "../shared/contracts.js";
import { normalizeWebhookSettings } from "../shared/settings.js";
import { GithubWebhookController } from "./github/GithubWebhookController.js";
import { WebhookSettingsController } from "./http/WebhookSettingsController.js";
import { WebhookRuntimeService } from "./services/WebhookRuntimeService.js";

interface WebhookBundleContext {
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

/**
 * @description Webhook harness bundle
 * @const webhookBundle
 * @category Plugins
 */
export const webhookBundle = defineBundle({
  name: "webhook",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as unknown as WebhookBundleContext;
    let currentSettings: WebhookSettings = normalizeWebhookSettings(ctx.config);
    const getSettings = (): WebhookSettings => currentSettings;
    if (typeof ctx.onConfigChange === "function") {
      ctx.effect(
        ctx.onConfigChange((config) => {
          currentSettings = normalizeWebhookSettings(config);
        })
      );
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
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(WebhookSettingsController));
    }
  },
});

export default webhookBundle;
