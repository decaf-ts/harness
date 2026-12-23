/**
 * @module harness-voice/backend/bundle
 * @description Bundle registration of the voice plugin.
 * @summary Registers the settings row, the controller and the dictation service, and hands
 * the encrypted secret store of the host to the settings service. Every registration is
 * pushed through `ctx.effect`, so disabling the plugin unwinds it and ends any recording.
 */
import { Logging } from "@decaf-ts/logging";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { VoiceSettings } from "../shared/models/VoiceSettings.js";
import { VoiceController } from "./http/VoiceController.js";
import { VoiceService } from "./services/VoiceService.js";
import { VoiceSettingsService, type VoiceSecretStoreLike } from "./services/VoiceSettingsService.js";

// Only the settings service checks the values, so no generated route may write the row. Applied
// here, as `shared/` cannot import for-nest.
expose("never")(VoiceSettings);

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown): () => void;
}

interface ModelCapableContext extends PluginContext {
  registerModel?(model: unknown): () => void;
}

/** The encrypted secret store of the host, when the server wired one. */
interface SecretCapableContext extends PluginContext {
  readonly secrets?: VoiceSecretStoreLike;
}

/**
 * @description Voice harness bundle
 * @summary Registers the `VoiceSettings` model, the `/voice` controller and the
 * `harness-voice` service. The service is disposed on disable, which cancels a recording and
 * releases the engine.
 * @const voiceBundle
 * @category Plugins
 */
export const voiceBundle = defineBundle({
  name: "voice",
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext & SecretCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(VoiceSettings));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(VoiceController));
    }
    const settings = Service.get<VoiceSettingsService>("harness-voice-settings");
    settings.attachSecrets(ctx.secrets);
    const voice = Service.get<VoiceService>("harness-voice");
    ctx.effect(() => {
      void voice.dispose();
    });
    // The attach runs outside the synchronous register; a failed probe never blocks the boot,
    // and a failure of the attach itself is logged, never an unhandled rejection.
    voice.attach(settings).catch((error: unknown) => {
      Logging.for("HarnessVoicePlugin").warn("The voice service failed to attach", {
        error: error instanceof Error ? error.message : String(error),
      });
    });
  },
});

export default voiceBundle;
