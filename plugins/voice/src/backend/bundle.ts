/**
 * @module harness-voice/backend/bundle
 * @description Bundle registration of the voice plugin.
 * @summary Registers the settings row, the controllers, the health list and the status service, and hands
 * the encrypted secret store of the host to the settings service. Every registration is
 * pushed through `ctx.effect`, so disabling the plugin unwinds it.
 */
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { VoiceSettings } from "../shared/models/VoiceSettings.js";
import { VoiceHealthController } from "./http/VoiceHealthController.js";
import { VoiceController } from "./http/VoiceController.js";
import { VoiceSettingsController } from "./http/VoiceSettingsController.js";
import { VoiceModelsController } from "./http/VoiceModelsController.js";
import { VoiceTranscriptionController } from "./http/VoiceTranscriptionController.js";
import type { VoiceGpuDrivers } from "./install/gpu.js";
import type { VoiceInstaller } from "./install/installer.js";
import { VoiceHealthService } from "./services/VoiceHealthService.js";
import type { VoiceGpuService } from "./services/VoiceGpuService.js";
import type { VoiceModelsService } from "./services/VoiceModelsService.js";
import type { VoiceTranscriptionService } from "./services/VoiceTranscriptionService.js";
import "./services/VoiceGpuService.js";
import "./services/VoiceModelsService.js";
import "./services/VoiceTranscriptionService.js";
import { VoiceService } from "./services/VoiceService.js";
import { VoiceSettingsService, type VoiceSecretStoreLike } from "./services/VoiceSettingsService.js";

// Only the settings service checks the values, so no generated route may write the row. Applied
// here, as `shared/` cannot import for-nest.
expose("never")(VoiceSettings);

interface ControllerCapableContext extends PluginContext {
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
}

interface ModelCapableContext extends PluginContext {
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
}

/** The encrypted secret store of the host, when the server wired one. */
interface SecretCapableContext extends PluginContext {
  readonly secrets?: VoiceSecretStoreLike;
}

/** The installer of the host, when it has one. */
interface InstallerCapableContext extends PluginContext {
  readonly installer?: VoiceInstaller;
}

/** The graphics drivers of the host, when it has them. */
interface GpuCapableContext extends PluginContext {
  readonly gpu?: VoiceGpuDrivers;
}

/** What runs while the plugin is on. */
const activation = defineBundle({
  name: "voice",
  register(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext & SecretCapableContext &
      InstallerCapableContext &
      GpuCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(VoiceSettings));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(VoiceController));
      ctx.effect(ctx.registerController(VoiceHealthController));
      ctx.effect(ctx.registerController(VoiceModelsController));
      ctx.effect(ctx.registerController(VoiceTranscriptionController));
    }
    const settings = Service.get<VoiceSettingsService>("harness-voice-settings");
    settings.attachSecrets(ctx.secrets);
    const health = Service.get<VoiceHealthService>("harness-voice-health");
    ctx.effect(health.attach(ctx.installer));
    const gpu = Service.get<VoiceGpuService>("harness-voice-gpu");
    const models = Service.get<VoiceModelsService>("harness-voice-models");
    ctx.effect(models.attach(ctx.installer, settings, health, { card: () => gpu.card() }));
    // After the models, so its health row follows theirs.
    ctx.effect(gpu.attach(ctx.gpu, settings, health));
    const transcription = Service.get<VoiceTranscriptionService>("harness-voice-transcription");
    const stop = transcription.attach(settings, models, gpu);
    ctx.effect(() => {
      void stop();
    });
    const voice = Service.get<VoiceService>("harness-voice");
    voice.describeWith((row, locale) => transcription.describe(row, locale));
    voice.attach(settings);
  },
});

/**
 * @description Voice harness bundle with what outlives a disable
 * @summary Registers the `VoiceSettings` model, the `/voice` controllers, the install plans of FFmpeg, the engines, the
 * models and the graphics packs, the transcription of recordings and the `harness-voice` service of the status.
 * `registerAlways` keeps the `VoiceSettings` model and its routes mounted, so the settings still read and save after
 * the plugin is turned off at run time. `defineBundle` keeps only `register`, so it is added here.
 * @const voiceBundle
 * @category Plugins
 */
export const voiceBundle = {
  ...activation,
  registerAlways(context: PluginContext): void {
    const ctx = context as ControllerCapableContext & ModelCapableContext;
    if (typeof ctx.registerModel === "function") {
      ctx.effect(ctx.registerModel(VoiceSettings, { always: true }));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(VoiceSettingsController, { always: true }));
    }
  },
};

export default voiceBundle;
