/**
 * @module harness-voice/backend/services/VoiceTranscriptionService
 * @description Turns one piece of audio into text with the engine of the settings
 */
import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { PARAKEET_MODEL_ID } from "../../shared/catalog.js";
import { dropSilenceArtifact } from "../../shared/audio/silence.js";
import { VoiceError, VoiceTranscriptionError } from "../../shared/errors.js";
import type { VoiceEngineId, VoiceEngineState, VoiceSettings } from "../../shared/models/VoiceSettings.js";
import { captureEnvironment, loadVoiceModule, transcribeWithForOs } from "../engines/for-os.js";
import { transcribeRemote } from "../engines/remote.js";
import { EngineResolver } from "../engines/resolver.js";
import { SpeechWorker, type SpeechWorkerInput } from "../engines/worker.js";
import type { VoiceGpuService } from "./VoiceGpuService.js";
import type { VoiceModelsService } from "./VoiceModelsService.js";
import type { VoiceSettingsService } from "./VoiceSettingsService.js";

/** Longest piece: 30 seconds of 16 kHz mono PCM16. */
const MAX_PIECE_BYTES = 30 * 16_000 * 2;

/** Text of one piece, who made it and on what. */
export interface VoiceTranscription {
  text: string;
  engine: VoiceEngineId;
  device: "cuda" | "vulkan" | "cpu" | null;
}

/** Seams of the engines; tests replace them. */
export interface VoiceTranscriptionOptions {
  readonly idleMs?: number;
  readonly timeoutMs?: number;
  /** Loads the light model package. */
  readonly load?: typeof loadVoiceModule;
}

/** The samples of a request body. */
export function readPiece(pcm: unknown): Buffer {
  if (typeof pcm !== "string" || !pcm || pcm.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(pcm)) {
    throw new VoiceTranscriptionError("pcm must be base64 of 16 kHz mono PCM16", 400);
  }
  const bytes = (pcm.length / 4) * 3 - (pcm.endsWith("==") ? 2 : pcm.endsWith("=") ? 1 : 0);
  if (bytes > MAX_PIECE_BYTES) throw new VoiceTranscriptionError("A piece has at most 30 seconds", 413);
  if (bytes % 2) throw new VoiceTranscriptionError("pcm must have whole samples", 400);
  return Buffer.from(pcm, "base64");
}

/**
 * @description The transcription of pieces
 * @summary Registered as `harness-voice-transcription`. The pieces of the local engines run one
 * at a time, in the order of arrival, in one warm child process. The text, the audio and the key
 * are never logged.
 * @class VoiceTranscriptionService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice-transcription")
export class VoiceTranscriptionService extends Service {
  private settings?: VoiceSettingsService;
  private models?: VoiceModelsService;
  private gpu?: VoiceGpuService;
  private options: VoiceTranscriptionOptions = {};
  private resolver?: EngineResolver;
  private worker?: { key: string; process: SpeechWorker };
  private queue: Promise<unknown> = Promise.resolve();
  /** Ends every running piece when the plugin goes off. */
  private off = new AbortController();
  /** A driver that failed, left alone until the settings change. */
  private gpuBroken = false;

  constructor() {
    super();
  }

  /**
   * @description Binds the collaborators
   * @param {VoiceSettingsService} settings - the settings.
   * @param {VoiceModelsService} models - models and engines on disk.
   * @param {VoiceGpuService} gpu - the graphics card.
   * @param {VoiceTranscriptionOptions} [options] - empty for the real engines.
   * @return {function(): Promise<void>} disposer: ends the child process and the running pieces.
   */
  attach(
    settings: VoiceSettingsService,
    models: VoiceModelsService,
    gpu: VoiceGpuService,
    options: VoiceTranscriptionOptions = {}
  ): () => Promise<void> {
    this.settings = settings;
    this.models = models;
    this.gpu = gpu;
    this.options = options;
    this.off = new AbortController();
    this.gpuBroken = false;
    this.resolver = new EngineResolver({
      engineReady: (engine) => models.engineReady(engine),
      modelReady: (id) => models.modelReady(id),
      forOs: async () => Boolean(await (options.load ?? loadVoiceModule)()),
      hasKey: async (row) => Boolean(await settings.resolveKey(row)),
    });
    const unlisten = settings.addListener(() => {
      this.gpuBroken = false;
      this.resolver?.changed();
      // After the running piece, so a save never cuts a dictation.
      void this.enqueue(async () => this.dropWorker());
    });
    return async () => {
      unlisten();
      this.off.abort();
      await this.dropWorker();
    };
  }

  /** Which engine a dictation uses now, and each one. */
  async describe(settings: VoiceSettings): Promise<{ resolved: VoiceEngineId; engines: VoiceEngineState[] }> {
    return this.required().resolver.describe(settings);
  }

  /**
   * @description Turns one piece into text
   * @param {unknown} pcm - base64 of 16 kHz mono PCM16LE, at most 30 seconds.
   * @param {AbortSignal} caller - the caller going away.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceTranscription>} the text, empty for silence.
   * @throws {VoiceError} 400, 409, 413, 422, 502, 503 or 504 as {@link VoiceTranscriptionError} says.
   */
  async transcribe(
    pcm: unknown,
    caller: AbortSignal,
    ...args: MaybeContextualArg<any>
  ): Promise<VoiceTranscription> {
    const { log, ctxArgs } = (await this.logCtx(args, "transcribe", true)).for(this.transcribe);
    const audio = readPiece(pcm);
    const { settings: service, resolver } = this.required();
    const signal = AbortSignal.any([caller, this.off.signal]);
    const settings = await service.get(...ctxArgs);
    if (!settings.enabled) throw new VoiceTranscriptionError("Voice dictation is disabled in the settings", 409);
    // Each turn of `auto` leaves one engine out, so it ends at the browser.
    for (;;) {
      const { resolved, engines } = await resolver.describe(settings);
      if (resolved === "browser") {
        throw new VoiceTranscriptionError("The browser is the engine: no audio comes to the server", 409);
      }
      const state = engines.find((engine) => engine.id === resolved);
      if (!state?.usable) {
        const code = resolved === "native" ? 503 : 422;
        throw new VoiceTranscriptionError(`The engine "${resolved}" is not usable: ${state?.reason}`, code);
      }
      try {
        const result = await this.run(resolved, settings, audio, signal);
        log.info("Transcribed a piece", { engine: resolved, device: result.device, characters: result.text.length });
        return { ...result, text: dropSilenceArtifact(result.text), engine: resolved };
      } catch (error: unknown) {
        const failed = error instanceof VoiceError && error.code === 503;
        if (!failed || settings.backend !== "auto" || signal.aborted) throw error;
        log.warn("An engine failed; the next one is tried", { engine: resolved });
        resolver.skip(resolved);
      }
    }
  }

  private async run(
    engine: VoiceEngineId,
    settings: VoiceSettings,
    pcm: Buffer,
    signal: AbortSignal
  ): Promise<{ text: string; device: VoiceTranscription["device"] }> {
    if (engine === "remote") {
      const text = await transcribeRemote({
        endpoint: settings.endpoint.trim(),
        model: settings.model,
        language: settings.language,
        key: await this.settings?.resolveKey(settings),
        pcm,
        signal,
        timeoutMs: this.options.timeoutMs,
      });
      return { text, device: null };
    }
    if (engine === "native") {
      const input = {
        backend: "native" as const,
        language: settings.language,
        device: "",
        keywords: settings.keywords.split(",").map((word) => word.trim()).filter(Boolean),
        maxRecordingSeconds: settings.maxRecordingSeconds,
        endpoint: "",
        model: settings.model,
      };
      return { text: await transcribeWithForOs(input, pcm, signal, this.options.load), device: null };
    }
    const local = engine === "whisper" ? "whisper" : "parakeet";
    const model = local === "whisper" ? settings.whisperModel : PARAKEET_MODEL_ID;
    const release = this.models!.use(model);
    try {
      return await this.enqueue(async () => {
        if (signal.aborted) throw new VoiceError("Transcription cancelled", "VoiceCancelledError", 499);
        const input: SpeechWorkerInput = {
          engine: local,
          wrapper: this.models!.wrapperPath(local),
          files: this.models!.filePaths(model),
          env: captureEnvironment(),
          idleMs: this.options.idleMs,
          timeoutMs: this.options.timeoutMs,
        };
        const language = local === "whisper" ? settings.language : "";
        const card = local === "whisper" && !this.gpuBroken ? await this.gpu?.active() : undefined;
        if (card) {
          try {
            const text = await this.workerFor({ ...input, ...card }).transcribe(pcm, language, signal);
            return { text, device: card.variant };
          } catch (error: unknown) {
            if (!(error instanceof VoiceError) || error.code !== 503 || signal.aborted) throw error;
            this.gpuBroken = true;
          }
        }
        const text = await this.workerFor(input).transcribe(pcm, language, signal);
        return { text, device: "cpu" as const };
      });
    } finally {
      release();
    }
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** The warm process of these files, or a new one in its place. */
  private workerFor(input: SpeechWorkerInput): SpeechWorker {
    const key = [input.engine, input.variant ?? "", ...input.files].join("\n");
    if (this.worker && this.worker.key === key && !this.worker.process.ended) return this.worker.process;
    void this.worker?.process.kill();
    this.worker = { key, process: new SpeechWorker(input) };
    return this.worker.process;
  }

  private async dropWorker(): Promise<void> {
    const worker = this.worker;
    this.worker = undefined;
    await worker?.process.kill(new VoiceError("Transcription cancelled", "VoiceCancelledError", 499));
  }

  private required(): { settings: VoiceSettingsService; resolver: EngineResolver } {
    if (!this.settings || !this.resolver) {
      throw new VoiceError("The voice plugin is not running", "VoiceNotRunningError", 409);
    }
    return { settings: this.settings, resolver: this.resolver };
  }
}
