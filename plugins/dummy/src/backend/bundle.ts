import {
  defineBundle,
  defineCommand,
} from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { DummyNote } from "../shared/models/DummyNote.js";
import { DummySettings } from "../shared/models/DummySettings.js";
import { DummyNotesController } from "./notes.controller.js";
import { DummyController } from "./ping.controller.js";
import { DummySettingsController } from "./settings.controller.js";

// Only the services check the values, so no generated route may write the rows. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(DummySettings);
expose("never")(DummyNote);

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
}

interface ModelCapableContext extends PluginContext {
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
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

/** Server side of the plugin: the rows with their routes, the ping route and the `dummy.echo` command. Its panels are in `src/ui/panels.ts`. */
const activation = defineBundle({
  name: "dummy",
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext & CommandCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(DummySettings));
      ctx.effect(ctx.registerModel(DummyNote));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(DummyController));
      ctx.effect(ctx.registerController(DummySettingsController));
      ctx.effect(ctx.registerController(DummyNotesController));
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

/**
 * @description Dummy harness bundle with what outlives a disable
 * @summary `registerAlways` keeps the settings model and its routes mounted so the settings page still reads and
 * saves after the plugin is turned off at run time. `defineBundle` keeps only `register`, so it is added here.
 * @const dummyBundle
 * @category Plugins
 */
export const dummyBundle = {
  ...activation,
  registerAlways(context: PluginContext): void {
    const ctx = context as unknown as ControllerCapableContext & ModelCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(DummySettings, { always: true }));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(DummySettingsController, { always: true }));
    }
  },
};

export default dummyBundle;
