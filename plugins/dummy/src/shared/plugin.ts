import {
  defineBundle,
  defineCommand,
} from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { DummyPingPanel } from "./dummy-panel.model.js";
import { DummyController } from "../backend/dummy.controller.js";

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown): () => void;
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

export const dummyBundle = defineBundle({
  name: "dummy",
  contributions: [DummyPingPanel],
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & CommandCapableContext;
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(DummyController));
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
