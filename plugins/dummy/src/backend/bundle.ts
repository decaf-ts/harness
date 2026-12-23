import {
  defineBundle,
  defineCommand,
} from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { DummySettings } from "../shared/models/DummySettings.js";
import { DummyController } from "./ping.controller.js";
import { DummySettingsController } from "./settings.controller.js";

// Only the service checks the values, so no generated route may write the row. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(DummySettings);

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown): () => void;
}

interface ModelCapableContext extends PluginContext {
  registerModel?(model: unknown): () => void;
}

interface CommandCapableContext extends PluginContext {
  registerContribution?(contribution: ReturnType<typeof defineCommand>): () => void;
  registerCommand?(registration: {
    id: string;
    run: (execution: {
      args: string;
      sessionId?: string;
      taskId?: string;
    }) => unknown;
  }): () => void;
}

/**
 * Command metadata contribution exposed through the host catalogue.
 * The executable half is registered with `registerCommand` below; keeping the
 * two halves separate means the dispatcher reuses the same `command`
 * contribution metadata the plugin list already shows.
 */
export const dummyEchoCommand = defineCommand({
  id: "dummy.echo",
  title: "Dummy Echo",
  description: "Echo the trailing arguments back from the dummy plugin.",
  category: "dummy",
  handler: "dummy.echo",
} as Parameters<typeof defineCommand>[0]);

/** Server side of the plugin: the settings row and its routes, the ping route and the `dummy.echo` command. Its panel is in `src/ui/panels.ts`. */
export const dummyBundle = defineBundle({
  name: "dummy",
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext & CommandCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(DummySettings));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(DummyController));
      ctx.effect(ctx.registerController(DummySettingsController));
    }
    if (typeof ctx.registerContribution === "function") {
      ctx.effect(ctx.registerContribution(dummyEchoCommand));
    }
    if (typeof ctx.registerCommand === "function") {
      ctx.effect(
        ctx.registerCommand({
          id: "dummy.echo",
          run: ({ args }) => ({ echo: args, plugin: "dummy" }),
        })
      );
    }
  },
});

export default dummyBundle;
