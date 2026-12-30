/**
 * @module harness-agents/backend/bundle
 * @description The server side of the agents plugin: its settings row, the settings routes and the agent roster routes.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { AgentsSettings } from "../shared/models/AgentsSettings.js";
import { AgentsController } from "./agents.controller.js";
import { AGENTS_SETTINGS_SERVICE_KEY } from "./contracts.js";
import { AgentRule } from "./models/AgentRule.js";
import { AgentsRulesController } from "./rules.controller.js";
import { AgentsRulesService } from "./rules.service.js";
import { AgentsSettingsController } from "./settings.controller.js";
import { AgentsSettingsService } from "./settings.service.js";

// Imported as a value so the `@service` decorator runs and the service is registered.
void AgentsSettingsService;
void AgentsRulesService;

// Only the service checks the values, so no generated route may write the row. Applied here, as
// `shared/` cannot import for-nest.
expose("never")(AgentsSettings);
expose("never")(AgentRule);

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
}

interface ModelCapableContext extends PluginContext {
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
}

/**
 * @description Server side of the agents plugin
 * @summary Registers the settings row, the settings routes before the agent routes (the
 * gateway also prefers literal segments such as `settings`, `rules` and `tools` over `:id`),
 * and hands the stored limits to the team run service and the agent profile service at the
 * start of the plugin. The plugin is on and locked, so there is no `registerAlways`.
 * @const agentsBundle
 * @category Plugins
 */
export const agentsBundle = defineBundle({
  name: "agents",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as ControllerCapableContext & ModelCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(AgentsSettings));
      ctx.effect(ctx.registerModel(AgentRule));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(AgentsSettingsController));
      ctx.effect(ctx.registerController(AgentsRulesController));
      ctx.effect(ctx.registerController(AgentsController));
    }
    const settings = Service.get<any>(
      AGENTS_SETTINGS_SERVICE_KEY
    ) as AgentsSettingsService;
    await settings.applyStored();
    const rules = Service.get<any>("harness-agents-rules") as AgentsRulesService;
    await rules.applyStored();
  },
});
export default agentsBundle;
