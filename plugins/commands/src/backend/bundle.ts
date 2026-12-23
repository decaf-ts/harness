/**
 * @module harness-commands/backend/bundle
 * @description Server side of the custom commands plugin.
 */
import { homedir } from "node:os";
import { Service } from "@decaf-ts/core";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { COMMAND_HOST, COMMAND_SOURCE, type CommandHost } from "./contracts.js";
import { CustomCommandsController } from "./custom.controller.js";
import { CustomCommandService } from "./custom.service.js";
import { CustomCommandRecord } from "./models/CustomCommandRecord.js";

// Imported only as a type, the service would never be registered.
void CustomCommandService;

/** What this bundle uses of the context of the server. */
interface CommandsContext extends PluginContext {
  registerModel?(model: unknown): () => void;
  registerController?(controller: unknown): () => void;
  services?: {
    resolve<T>(key: string): T;
    provide(key: string, value: unknown, metadata?: { description?: string }): () => void;
  };
}

/**
 * @description Registers the stored switches, the `/custom-commands` routes and the commands of the slash menu
 * @summary Every registration ends with the plugin: off, the dispatcher finds no command file and the
 * routes answer 404. The files and the rows stay.
 * @const commandsBundle
 */
export const commandsBundle = defineBundle({
  name: "custom-commands",
  register(context: PluginContext): void {
    const ctx = context as CommandsContext;
    // A host without the server surface has neither routes nor a dispatcher.
    if (!ctx.registerModel || !ctx.registerController || !ctx.services) return;
    const service = Service.get<CustomCommandService>("harness-custom-commands").configure({
      host: ctx.services.resolve<CommandHost>(COMMAND_HOST),
      home: homedir(),
      // Asked on each call: these services may start after the plugin.
      workspaces: { list: () => Service.get<any>("harness-workspace-registry").list() },
      sessions: {
        sendMessage: (sessionId, content) =>
          Service.get<any>("harness-session-api").sendMessage(sessionId, content),
      },
    });
    ctx.effect(ctx.registerModel(CustomCommandRecord));
    ctx.effect(ctx.registerController(CustomCommandsController));
    ctx.effect(
      ctx.services.provide(COMMAND_SOURCE, service, {
        description: "Lists and runs the custom command files of a conversation.",
      })
    );
  },
});

export default commandsBundle;
