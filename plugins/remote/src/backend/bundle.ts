import { Service } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { RemoteSettings } from "../shared/models/RemoteSettings.js";
import { RemoteDevice } from "./models/RemoteDevice.js";
import { RemoteController } from "./http/RemoteController.js";
import { RemoteCodesService, type RemoteSecretStoreLike } from "./services/RemoteCodesService.js";
import { RemoteService } from "./services/RemoteService.js";
import { RemoteSettingsService } from "./services/RemoteSettingsService.js";
import type { RemoteInstallerLike } from "./ways/CloudflareWay.js";
import { RemoteUpdateSource } from "./updates/RemoteUpdateSource.js";

// Only the services check the values: no generated route may write the rows.
expose("never")(RemoteSettings);

interface RemoteBundleContext extends PluginContext {
  secrets?: RemoteSecretStoreLike;
  installer?: RemoteInstallerLike;
  commandEnvironment?: {
    childEnvironment: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  };
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
}

/** Server side of the remote control plugin: settings, devices, the Tailscale way and its routes. */
export const remoteBundle = defineBundle({
  name: "remote",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as RemoteBundleContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(RemoteSettings));
      ctx.effect(ctx.registerModel(RemoteDevice));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(RemoteController));
    }
    try {
      const updates = Service.get<any>("harness-update-sources");
      if (typeof updates?.register === "function") {
        const bus = Service.get<any>("harness-event-bus");
        ctx.effect(updates.register(new RemoteUpdateSource(bus)));
      }
    } catch {
      // the updates entry is optional in a bare boot
    }
    const codes = Service.get<RemoteCodesService>("harness-remote-codes");
    codes.attachSecrets(ctx.secrets);
    codes.attachPinState(Service.get<RemoteSettingsService>("harness-remote-settings"));
    ctx.effect(() => codes.clearCode());
    const service = Service.get<RemoteService>("harness-remote-service");
    const builder = ctx.commandEnvironment?.childEnvironment;
    service.configure({
      ...(typeof builder === "function"
        ? { childEnvironment: (overrides?: NodeJS.ProcessEnv) => builder(overrides) }
        : {}),
      ...(ctx.secrets ? { secrets: ctx.secrets } : {}),
    });
    ctx.effect(service.attachInstaller(ctx.installer));
    ctx.effect(() => service.shutdown());
    await service.initializeAccess((context as any).context).catch(() => undefined);
    void service.restore((context as any).context).catch(() => undefined);
  },
});

export default remoteBundle;
