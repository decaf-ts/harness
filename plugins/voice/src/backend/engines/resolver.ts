/**
 * @module harness-voice/backend/engines/resolver
 * @description Which engine a dictation uses
 * @summary The chosen engine when it can be used, else the browser with the reason; never another
 * one. A local engine that failed to load is left out until the settings or the installs change.
 */
import { PARAKEET_MODEL_ID } from "../../shared/catalog.js";
import {
  voiceUnknownLanguage,
  type VoiceEngineId,
  type VoiceEngineState,
  type VoiceSettings,
} from "../../shared/models/VoiceSettings.js";

/** What the resolver asks the machine. */
export interface EngineResolverSeams {
  engineReady(engine: "whisper" | "parakeet"): Promise<boolean>;
  modelReady(id: string): Promise<boolean>;
  /** Whether the light model of for-os can be loaded. */
  forOs(): Promise<boolean>;
  /** Whether FFmpeg, which for-os records with, is there. */
  ffmpeg(): Promise<boolean>;
  /** Whether this is the desktop app, whose webview has no speech recognition. */
  desktop?: boolean;
}

/** What the status and a transcription get. */
export interface VoiceResolution {
  /** The chosen engine, or `browser` when it cannot be used. */
  readonly resolved: VoiceEngineId;
  /** Translation key of the reason; absent when the chosen engine is used. */
  readonly fallback?: string;
  readonly engines: VoiceEngineState[];
}

/**
 * @description The language tag of the application, when it is a short one
 * @param {unknown} value - the `locale` of a request.
 * @return {string | undefined} the tag, or `undefined` for anything else.
 * @function localeOf
 */
export function localeOf(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8}){0,2}$/.test(value) ? value : undefined;
}

/** Why for-os cannot recognise the chosen language, or the one of the application under `auto`. */
function languageReason(settings: VoiceSettings, locale?: string): string | undefined {
  const tag = settings.language === "auto" ? localeOf(locale) : settings.language;
  return voiceUnknownLanguage("native", tag) ? "noLanguage" : undefined;
}

/**
 * @description Gives the chosen engine, or the browser with the reason
 * @class EngineResolver
 * @category Plugins
 */
export class EngineResolver {
  private readonly skipped = new Set<VoiceEngineId>();
  /** Settings and installs the skipped engines failed with. */
  private seen = "";
  private revision = 0;

  constructor(private readonly seams: EngineResolverSeams) {}

  /** The settings changed: a skipped engine is asked again. */
  changed(): void {
    this.revision += 1;
  }

  /** Leaves this engine out until the settings or the installs change. */
  skip(engine: VoiceEngineId): void {
    this.skipped.add(engine);
  }

  /**
   * @description Each engine, usable or not, and the one a dictation uses now
   * @param {VoiceSettings} settings - the settings row.
   * @param {string} [locale] - language tag of the application.
   * @return {Promise<VoiceResolution>} the engines, the one used and why it is not the chosen one.
   */
  async describe(settings: VoiceSettings, locale?: string): Promise<VoiceResolution> {
    const whisper = settings.whisperModel;
    const [parakeetEngine, parakeetModel, whisperEngine, whisperModel, forOs, ffmpeg] = await Promise.all([
      this.seams.engineReady("parakeet"),
      this.seams.modelReady(PARAKEET_MODEL_ID),
      this.seams.engineReady("whisper"),
      whisper ? this.seams.modelReady(whisper) : false,
      this.seams.forOs(),
      this.seams.ffmpeg(),
    ]);
    // Never the locale: two browsers in different languages would keep clearing what failed.
    const installs = [this.revision, parakeetEngine, parakeetModel, whisperEngine, whisperModel, whisper, forOs, ffmpeg].join();
    if (installs !== this.seen) {
      this.seen = installs;
      this.skipped.clear();
    }
    const reasons: Record<VoiceEngineId, string | undefined> = {
      parakeet: !parakeetModel ? "noModel" : !parakeetEngine ? "noEngine" : undefined,
      whisper: !whisper ? "noActiveModel" : !whisperModel ? "noModel" : !whisperEngine ? "noEngine" : undefined,
      native: languageReason(settings, locale) ?? (!forOs ? "noForOs" : !ffmpeg ? "noFfmpeg" : undefined),
      remote: !settings.endpoint.trim() ? "noEndpoint" : undefined,
      browser: this.seams.desktop ? "noBrowser" : undefined,
    };
    const engines = (Object.keys(reasons) as VoiceEngineId[]).map((id): VoiceEngineState => {
      const reason = reasons[id] ?? (this.skipped.has(id) ? "unavailable" : undefined);
      return { id, usable: !reason, ...(reason && { reason: `voice.engine.${reason}` }) };
    });
    const chosen = engines.find((engine) => engine.id === settings.backend);
    return chosen?.usable
      ? { resolved: chosen.id, engines }
      : { resolved: "browser", ...(chosen?.reason && { fallback: chosen.reason }), engines };
  }
}
