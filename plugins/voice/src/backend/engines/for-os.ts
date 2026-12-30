/**
 * @module harness-voice/backend/engines/for-os
 * @description The light model of `@decaf-ts/for-os` — the only file of the plugin that imports it.
 * @summary `loadVoiceModule()` answers `null` when the package cannot be imported (a broken install), and the
 * caller reports what to install instead of failing the plugin. The `Config` object of for-os is built in
 * code: `parseConfig` would read `VOICE_*` variables and a `voice.config.json` of the current folder, and
 * neither may reach a transcription. Only the transcription of a file is used: nothing here opens a
 * microphone, starts the hotkey service, pastes or routes tools.
 */
import type { Config, RecordingSession } from "@decaf-ts/for-os/voice";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { VoiceError, VoiceTranscriptionError } from "../../shared/errors.js";
import { toWav } from "./wav.js";
import { installedFfmpegDirectory } from "../install/ffmpeg.js";
import {
  VOICE_FOR_OS_MAX_SECONDS,
  type VoiceBackend,
  type VoiceLanguage,
} from "../../shared/models/VoiceSettings.js";

/** What the settings row gives the for-os configuration. */
export interface VoiceEngineInput {
  /** Recognition backend: a local model, or an OpenAI-compatible endpoint. */
  readonly backend: VoiceBackend;
  /** Language hint; `auto` is absent from the for-os configuration. */
  readonly language: VoiceLanguage;
  /** Capture device of the configuration; for-os opens none here. */
  readonly device: string;
  /** Recognition vocabulary hints. */
  readonly keywords: readonly string[];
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
 * @description Builds the environment the commands of for-os run with
 * @summary Only what such a command needs: the lookup path, the home and locale
 * directories and the audio servers. The variables of the harness and of the model providers
 * never reach the child process. The folder of an installed FFmpeg is added after the
 * lookup path, read on each use: an engine built before the install finds it.
 * @param {NodeJS.ProcessEnv} [source] - environment to pick from; the process environment by default.
 * @return {NodeJS.ProcessEnv} the scrubbed environment.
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
    engine: input.backend === "remote" ? "remote" : "native",
    output: "active",
    pasteKeys: "auto",
    pasteDelayMs: 120,
    // Parsed by for-os but never used: no hotkey service, no paste runs.
    hotkey: "Ctrl+Shift+Space",
    mode: "toggle",
    keywords: [...input.keywords],
    backend:
      process.platform === "darwin" ? "avfoundation" : process.platform === "win32" ? "dshow" : "pulse",
    maxSeconds: VOICE_FOR_OS_MAX_SECONDS,
    targetLock: false,
  };
  // for-os refuses Portuguese: there the model detects the language.
  if (input.language !== "auto" && input.language !== "pt") config.language = input.language;
  if (input.device.trim()) config.device = input.device.trim();
  if (input.backend === "remote") {
    config.endpoint = input.endpoint.trim();
    config.model = input.model.trim() || "whisper-1";
    if (input.key) config.apiKey = input.key;
  }
  return config;
}

/**
 * @description Turns a piece of audio into text with the local model of for-os
 * @summary for-os transcribes a file: the piece is written as a WAV in a folder only this user
 * reads, gone on every path. Only `file` of the session is read by for-os. A call given up while
 * the model is still being prepared closes it once it is there, and transcribes nothing.
 * @param {VoiceEngineInput} input - settings, with `backend: "native"`.
 * @param {Buffer} pcm - 16 kHz mono PCM16LE.
 * @param {AbortSignal} signal - the caller going away.
 * @param {() => Promise<ForOsVoiceModule | null>} [loader] - seam of the module resolution.
 * @param {number} [timeoutMs] - time the model may take.
 * @return {Promise<string>} the text.
 * @throws {VoiceTranscriptionError} 503 the package is absent or its model fails; 504 no answer in time.
 */
export async function transcribeWithForOs(
  input: VoiceEngineInput,
  pcm: Buffer,
  signal: AbortSignal,
  loader: () => Promise<ForOsVoiceModule | null> = loadVoiceModule,
  timeoutMs = 120_000
): Promise<string> {
  const module = await loader();
  if (!module) throw new VoiceTranscriptionError("The package @decaf-ts/for-os is not installed", 503);
  const directory = await mkdtemp(join(tmpdir(), "harness-voice-"));
  const platform = process.platform;
  const environment = captureEnvironment();
  const face = module.createEngine("native");
  let abort: (() => void) | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  try {
    const file = join(directory, "recording.wav");
    await writeFile(file, toWav(pcm), { mode: 0o600 });
    signal.throwIfAborted();
    const context = module.createEngineContext(
      buildForOsConfig(input),
      platform,
      environment,
      module.createRuntime(platform, environment)
    );
    const run = async (): Promise<string> => {
      await face.prepare(context);
      // Given up meanwhile: the `dispose` of then came before the model did.
      if (over) {
        await face.dispose().catch(() => undefined);
        return "";
      }
      const session = { file, directory, startedAt: Date.now() } as unknown as RecordingSession;
      return (await face.transcript(context, session)).text;
    };
    const cancelled = new Promise<never>((_resolve, reject) => {
      abort = () => reject(new VoiceError("Transcription cancelled", "VoiceCancelledError", 499));
      signal.addEventListener("abort", abort, { once: true });
      limit = setTimeout(
        () => reject(new VoiceTranscriptionError("The light model gave no answer in time", 504)),
        timeoutMs
      );
    });
    return await Promise.race([run(), cancelled]);
  } catch (error: unknown) {
    if (error instanceof VoiceError) throw error;
    if (signal.aborted) throw new VoiceError("Transcription cancelled", "VoiceCancelledError", 499);
    const reason = error instanceof Error ? error.message : String(error);
    throw new VoiceTranscriptionError(`The light model failed: ${reason.slice(0, 200)}`, 503);
  } finally {
    over = true;
    clearTimeout(limit);
    if (abort) signal.removeEventListener("abort", abort);
    await rm(directory, { recursive: true, force: true });
    await face.dispose().catch(() => undefined);
  }
}
