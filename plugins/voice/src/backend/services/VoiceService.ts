import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  VOICE_SETTINGS_ID,
  VoiceSettings,
  type VoiceStatusView,
} from "../../shared/models/VoiceSettings.js";
import type { VoiceResolution } from "../engines/resolver.js";
import { type VoiceSettingsService } from "./VoiceSettingsService.js";

/**
 * @description The status of dictation
 * @summary What the button of the chat and the settings ask: whether dictation is on, which engine
 * a dictation would use, the limits and the shortcut. The server records nothing; the recordings go to
 * `VoiceTranscriptionService`. Registered as `harness-voice`.
 * @class VoiceService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice")
export class VoiceService extends Service {
  private settingsService?: VoiceSettingsService;
  /** Says which engine a dictation would use; set by the bundle. */
  private describer?: (settings: VoiceSettings, locale?: string) => Promise<VoiceResolution>;

  constructor() {
    super();
  }

  /**
   * @description Binds the settings service
   * @param {VoiceSettingsService} settings - the settings service.
   * @return {void}
   */
  attach(settings: VoiceSettingsService): void {
    this.settingsService = settings;
  }

  /**
   * @description Gives the status its `resolved`, `fallback` and `engines`
   * @param {function} describer - answers them for a settings row and a language of the application.
   * @return {void}
   */
  describeWith(describer: (settings: VoiceSettings, locale?: string) => Promise<VoiceResolution>): void {
    this.describer = describer;
  }

  /**
   * @description Reports what a dictation can use now
   * @summary Never carries the transcript, the audio or the key.
   * @param {string} [locale] - language tag of the application; never logged.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<VoiceStatusView>} the engines, the limits and the shortcut.
   */
  async status(locale?: string, ...args: MaybeContextualArg<any>): Promise<VoiceStatusView> {
    const { ctxArgs } = (await this.logCtx(args, "status", true)).for(this.status);
    const settings = this.settingsService
      ? await this.settingsService.get(...ctxArgs)
      : new VoiceSettings({ id: VOICE_SETTINGS_ID });
    const described = await this.describer?.(settings, locale);
    return {
      enabled: settings.enabled,
      backend: settings.backend,
      resolved: described?.resolved ?? settings.backend,
      ...(described?.fallback && { fallback: described.fallback }),
      engines: described?.engines ?? [],
      limits: {
        silenceSeconds: settings.silenceSeconds,
        noiseGate: settings.noiseGate,
      },
      shortcut: settings.shortcut,
      shortcutMode: settings.shortcutMode,
    };
  }
}
