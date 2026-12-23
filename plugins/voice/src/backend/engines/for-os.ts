/**
 * @module harness-voice/backend/engines/for-os
 * @description The recording engine over `@decaf-ts/for-os` — the only file of the plugin that imports it.
 * @summary The package is an optional peer: `loadVoiceModule()` answers `null` when it is absent, and the
 * service reports what to install instead of failing the plugin. The `Config` object of for-os is built in
 * code: `parseConfig` would read `VOICE_*` variables and a `voice.config.json` of the current folder, and
 * neither may reach a recording. The hotkey service, the clipboard paste and the tool routing of for-os are
 * never started: this engine calls one for-os engine (`native` or `remote`) directly.
 */
import type {
  Config,
  EngineContext,
  RecordingSession,
  VoiceEngine as ForOsVoiceEngine,
} from "@decaf-ts/for-os/voice";
import { delimiter } from "node:path";
import { installedFfmpegDirectory } from "../install/ffmpeg.js";
import type { VoiceEngine, VoiceEngineAvailability, VoiceEngineSession } from "./contract.js";
import type { VoiceBackend, VoiceLanguage } from "../../shared/models/VoiceSettings.js";

/** What the service resolved from the settings row for one engine instance. */
export interface VoiceEngineInput {
  /** Recognition backend: a local model, or an OpenAI-compatible endpoint. */
  readonly backend: VoiceBackend;
  /** Language hint; `auto` is absent from the for-os configuration. */
  readonly language: VoiceLanguage;
  /** Capture device; empty is the default microphone. */
  readonly device: string;
  /** Recognition vocabulary hints. */
  readonly keywords: readonly string[];
  /** Recording cap in seconds (2..29). */
  readonly maxRecordingSeconds: number;
  /** Transcription endpoint of the `remote` backend; ignored by `native`. */
  readonly endpoint: string;
  /** Transcription model of the `remote` backend. */
  readonly model: string;
  /** Bearer key of the `remote` backend, already resolved from the secret store; never logged. */
  readonly key?: string;
}

/** The `@decaf-ts/for-os/voice` module surface this engine uses. */
type ForOsVoiceModule = typeof import("@decaf-ts/for-os/voice");

let modulePromise: Promise<ForOsVoiceModule | null> | null = null;

/**
 * @description Loads `@decaf-ts/for-os/voice`, or answers `null` when the package is absent
 * @summary A loaded module is kept; a missing one is asked again by the next call, so a
 * package installed later is found.
 * @return {Promise<ForOsVoiceModule | null>} the module, or `null` when it cannot be imported.
 * @function loadVoiceModule
 */
export function loadVoiceModule(): Promise<ForOsVoiceModule | null> {
  modulePromise ??= import("@decaf-ts/for-os/voice")
    .then((module) => module as ForOsVoiceModule)
    .catch(() => {
      modulePromise = null;
      return null;
    });
  return modulePromise;
}

/**
 * @description Builds the environment a capture command runs with
 * @summary Only what the microphone capture needs: the lookup path, the home and locale
 * directories and the audio servers. The variables of the harness and of the model providers
 * never reach the capture process. The folder of an installed FFmpeg is added after the
 * lookup path, read on each use: an engine built before the install finds it.
 * @param {NodeJS.ProcessEnv} [source] - environment to pick from; the process environment by default.
 * @return {NodeJS.ProcessEnv} the scrubbed capture environment.
 * @function captureEnvironment
 */
export function captureEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const picked: NodeJS.ProcessEnv = {};
  const prefixes = ["LANG", "LC_", "PULSE_", "XDG_", "ALSA_"];
  const names = ["PATH", "HOME", "TMPDIR", "USERPROFILE", "SystemRoot", "SystemDrive", "COMSPEC"];
  for (const [name, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (names.includes(name) || prefixes.some((prefix) => name.startsWith(prefix))) picked[name] = value;
  }
  const path = picked["PATH"];
  Object.defineProperty(picked, "PATH", {
    enumerable: true,
    configurable: true,
    get: () => [path, installedFfmpegDirectory()].filter(Boolean).join(delimiter),
  });
  return picked;
}

/**
 * @description Builds the for-os configuration of one engine instance
 * @summary Every field is set in code from validated settings: no environment and no config
 * file takes part, and the paste/hotkey fields hold inert defaults (the harness owns the
 * shortcut and puts the text in the composer itself).
 * @param {VoiceEngineInput} input - the resolved settings of this instance.
 * @return {Config} the validated-shape for-os configuration.
 * @function buildForOsConfig
 */
export function buildForOsConfig(input: VoiceEngineInput): Config {
  const config: Config = {
    engine: input.backend,
    output: "active",
    pasteKeys: "auto",
    pasteDelayMs: 120,
    // Parsed by for-os but never used: no hotkey service, no paste runs.
    hotkey: "Ctrl+Shift+Space",
    mode: "toggle",
    keywords: [...input.keywords],
    backend:
      process.platform === "darwin" ? "avfoundation" : process.platform === "win32" ? "dshow" : "pulse",
    maxSeconds: input.maxRecordingSeconds,
    targetLock: false,
  };
  if (input.language !== "auto") config.language = input.language;
  if (input.device.trim()) config.device = input.device.trim();
  if (input.backend === "remote") {
    config.endpoint = input.endpoint.trim();
    config.model = input.model.trim() || "whisper-1";
    if (input.key) config.apiKey = input.key;
  }
  return config;
}

/**
 * @description Creates the recording engine over `@decaf-ts/for-os`
 * @summary Wraps one for-os engine (`native` or `remote`, chosen by the backend of `input`)
 * in the harness {@link VoiceEngine} contract. `prepare()` downloads the local model on the
 * first use; `stop()` answers the transcript text; `cancel()` flushes and cleans without
 * transcribing; `dispose()` ends a recording the service did not end itself.
 * @param {VoiceEngineInput} input - the resolved settings of this instance.
 * @param {() => Promise<ForOsVoiceModule | null>} [loader] - seam of the module resolution;
 * tests inject a fake module or `null` for an absent package.
 * @return {VoiceEngine} the engine, whatever the availability of the package (reported by `available()`).
 * @function createForOsEngine
 */
export function createForOsEngine(
  input: VoiceEngineInput,
  loader: () => Promise<ForOsVoiceModule | null> = loadVoiceModule
): VoiceEngine {
  const config = buildForOsConfig(input);
  const platform = process.platform;
  const environment = captureEnvironment();
  // Built lazily, once per engine instance: importing for-os is allowed to fail, and the
  // module answers null then. The for-os engine face is created once and kept, so its
  // `prepare()` (the model download) is paid one time while this engine is alive.
  let facePromise: Promise<{ face: ForOsVoiceEngine; context: EngineContext } | null> | null = null;
  const engine = async (): Promise<{ face: ForOsVoiceEngine; context: EngineContext } | null> => {
    facePromise ??= loader().then((module) => {
      if (!module) {
        // Not kept: the package may be installed before the next probe.
        facePromise = null;
        return null;
      }
      const face = module.createEngine(input.backend);
      const context = module.createEngineContext(
        config,
        platform,
        environment,
        module.createRuntime(platform, environment)
      );
      return { face, context };
    });
    return facePromise;
  };
  // The recording this engine started and nobody ended yet; `dispose()` closes it.
  let live: { raw: RecordingSession } | null = null;

  const end = async (
    session: VoiceEngineSession,
    raw: RecordingSession,
    keep: boolean
  ): Promise<string> => {
    const face = await engine();
    if (!face) throw new Error("The recording engine disappeared while recording");
    let text = "";
    try {
      await face.face.stop(face.context, raw);
      if (keep) {
        const transcript = await face.face.transcript(face.context, raw);
        text = transcript.text;
      }
    } finally {
      // The temporary recording goes on every path, a failed transcription included.
      await face.face.cleanup(face.context, raw);
    }
    return text;
  };

  return {
    id: "for-os",
    label: "for-os voice",
    async available(): Promise<VoiceEngineAvailability> {
      const face = await engine();
      if (!face) {
        return {
          available: false,
          detail: "The recording engine package @decaf-ts/for-os is not installed on this machine",
        };
      }
      try {
        const availability = await face.face.probe(face.context);
        return { available: availability.available, detail: availability.detail };
      } catch (error: unknown) {
        return {
          available: false,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    async prepare(): Promise<void> {
      const face = await engine();
      if (!face) throw new Error("The recording engine package @decaf-ts/for-os is not installed on this machine");
      await face.face.prepare(face.context);
    },
    async start(): Promise<VoiceEngineSession> {
      const face = await engine();
      if (!face) throw new Error("The recording engine package @decaf-ts/for-os is not installed on this machine");
      const raw = await face.face.start(face.context);
      live = { raw };
      return { startedAt: raw.startedAt };
    },
    async stop(session: VoiceEngineSession): Promise<string> {
      const face = await engine();
      if (!face || !live || live.raw.startedAt !== session.startedAt) return "";
      const raw = live.raw;
      live = null;
      return end(session, raw, true);
    },
    async cancel(session?: VoiceEngineSession): Promise<void> {
      if (!live) return;
      if (session && live.raw.startedAt !== session.startedAt) return;
      const raw = live.raw;
      live = null;
      const face = await engine();
      if (!face) return;
      await face.face.stop(face.context, raw).catch(() => undefined);
      await face.face.cleanup(face.context, raw).catch(() => undefined);
    },
    async dispose(): Promise<void> {
      await this.cancel();
      const face = await engine();
      await face?.face.dispose();
    },
  };
}
