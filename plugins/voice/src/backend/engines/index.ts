/**
 * @module harness-voice/backend/engines
 * @description The list of the recording engines of the voice plugin.
 * @summary A later engine (Whisper, Parakeet) is one more file implementing the contract of
 * `contract.ts` and one line in {@link VOICE_ENGINE_FACTORIES}.
 */
import type { VoiceEngine } from "./contract.js";
import { createForOsEngine, type VoiceEngineInput } from "./for-os.js";

/** One factory per engine id; the service picks by id and rebuilds when the settings change. */
const VOICE_ENGINE_FACTORIES: Readonly<Record<string, (input: VoiceEngineInput) => VoiceEngine>> = {
  "for-os": createForOsEngine,
};

/** Ids of the engines this build knows, in registration order. */
export const VOICE_ENGINE_IDS: readonly string[] = Object.keys(VOICE_ENGINE_FACTORIES);

/**
 * @description Creates the engine registered under `id`
 * @param {string} id - engine id.
 * @param {VoiceEngineInput} input - the resolved settings of the instance.
 * @param {() => Promise<never>} [loader] - module seam forwarded to factories that load a
 * package lazily; tests inject a fake module or `null` for an absent package.
 * @return {VoiceEngine | undefined} the engine, or `undefined` when the id is unknown.
 * @function createVoiceEngine
 */
export function createVoiceEngine(
  id: string,
  input: VoiceEngineInput,
  loader?: () => Promise<never>
): VoiceEngine | undefined {
  const factory = VOICE_ENGINE_FACTORIES[id];
  if (!factory) return undefined;
  // Every factory takes the seam as its optional second argument.
  return (factory as (input: VoiceEngineInput, loader?: () => Promise<never>) => VoiceEngine)(input, loader);
}

export type { VoiceEngine, VoiceEngineAvailability, VoiceEngineSession } from "./contract.js";
export { resetForOsModule, loadVoiceModule, buildForOsConfig, captureEnvironment } from "./for-os.js";
export type { VoiceEngineInput } from "./for-os.js";
