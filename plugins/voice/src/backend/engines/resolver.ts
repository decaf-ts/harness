/**
 * @module harness-voice/backend/engines/resolver
 * @description Which engine a dictation uses
 * @summary An explicit choice never goes to another engine. `auto` walks the light model of
 * for-os, the active Whisper model, Parakeet, the endpoint with an address and a key, and the
 * browser, skipping an engine that failed to load until the settings or the installs change.
 */
import { PARAKEET_MODEL_ID } from "../../shared/catalog.js";
import type { VoiceEngineId, VoiceEngineState, VoiceSettings } from "../../shared/models/VoiceSettings.js";

/** What the resolver asks the machine. */
export interface EngineResolverSeams {
  engineReady(engine: "whisper" | "parakeet"): Promise<boolean>;
  modelReady(id: string): Promise<boolean>;
  /** Whether the light model of for-os can be loaded. */
  forOs(): Promise<boolean>;
  /** Whether a key is saved for the endpoint. */
  hasKey(settings: VoiceSettings): Promise<boolean>;
}

/** The order of `auto`; the browser is always last. */
export const AUTO_ORDER: readonly VoiceEngineId[] = ["native", "whisper", "parakeet", "remote", "browser"];

/**
 * @description Gives the chosen engine, or walks the order of `auto`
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

  /** Under `auto`, leaves this engine out until the settings or the installs change. */
  skip(engine: VoiceEngineId): void {
    this.skipped.add(engine);
  }

  /** Each engine, usable or not, and the one a dictation uses now. */
  async describe(settings: VoiceSettings): Promise<{ resolved: VoiceEngineId; engines: VoiceEngineState[] }> {
    const whisper = settings.whisperModel;
    const [parakeetEngine, parakeetModel, whisperEngine, whisperModel, forOs, key] = await Promise.all([
      this.seams.engineReady("parakeet"),
      this.seams.modelReady(PARAKEET_MODEL_ID),
      this.seams.engineReady("whisper"),
      whisper ? this.seams.modelReady(whisper) : false,
      this.seams.forOs(),
      this.seams.hasKey(settings),
    ]);
    const installs = [this.revision, parakeetEngine, parakeetModel, whisperEngine, whisperModel, whisper].join();
    if (installs !== this.seen) {
      this.seen = installs;
      this.skipped.clear();
    }
    const auto = settings.backend === "auto";
    const reasons: Record<VoiceEngineId, string | undefined> = {
      parakeet: !parakeetModel ? "noModel" : !parakeetEngine ? "noEngine" : undefined,
      whisper: !whisperModel ? "noModel" : !whisperEngine ? "noEngine" : undefined,
      native: forOs ? undefined : "noForOs",
      // `auto` sends audio away only to an address with a key.
      remote: !settings.endpoint.trim() || (auto && !key) ? "noEndpoint" : undefined,
      browser: undefined,
    };
    const engines = (Object.keys(reasons) as VoiceEngineId[]).map((id): VoiceEngineState => {
      const reason = reasons[id] ?? (auto && this.skipped.has(id) ? "unavailable" : undefined);
      return { id, usable: !reason, ...(reason && { reason: `voice.engine.${reason}` }) };
    });
    const resolved =
      settings.backend === "auto"
        ? AUTO_ORDER.find((id) => engines.find((engine) => engine.id === id)?.usable)!
        : settings.backend;
    return { resolved, engines };
  }
}
