import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { DummyPingPanel } from "./dummy-panel.model.js";
import { DummyController } from "../backend/dummy.controller.js";

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown): () => void;
}

export const dummyBundle = defineBundle({
  name: "dummy",
  contributions: [DummyPingPanel],
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext;
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(DummyController));
    }
  },
});

export default dummyBundle;
