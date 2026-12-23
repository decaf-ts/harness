/**
 * @module harness-voice/backend/services/VoiceTranscriptionService
 * @description Turns one recording into text with the engine of the settings
 */
import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { PARAKEET_MODEL_ID } from "../../shared/catalog.js";
import { cutAtPauses } from "../../shared/audio/cut.js";
import { joinPieces } from "../../shared/audio/join.js";
import { dropSilenceArtifact } from "../../shared/audio/silence.js";
import { VoiceError, VoiceTranscriptionError } from "../../shared/errors.js";
import {
  VOICE_MAX_RECORDING_BYTES,
  VOICE_MAX_SECONDS_LIMIT,
  VOICE_PIECE_SECONDS,
  type VoiceEngineId,
  type VoiceEngineState,
  type VoiceSettings,
} from "../../shared/models/VoiceSettings.js";
import { captureEnvironment, loadVoiceModule, transcribeWithForOs } from "../engines/for-os.js";
import { transcribeRemote } from "../engines/remote.js";
import { EngineResolver } from "../engines/resolver.js";
import { engineTimeoutMs } from "../engines/wav.js";
import { SpeechWorker, type SpeechWorkerInput } from "../engines/worker.js";
import type { VoiceGpuService } from "./VoiceGpuService.js";
import type { VoiceModelsService } from "./VoiceModelsService.js";
import type { VoiceSettingsService } from "./VoiceSettingsService.js";

/** Text of one recording, who made it and on what. */
export interface VoiceTranscription {
  text: string;
  engine: VoiceEngineId;
  device: "cuda" | "vulkan" | "cpu" | null;
}

/** Seams of the engines; tests replace them. */
export interface VoiceTranscriptionOptions {
  readonly idleMs?: number;
  /** Least time an engine has; a long recording has two times its length. Default 120 s. */
  readonly timeoutMs?: number;
  /** Loads the light model package. */
  readonly load?: typeof loadVoiceModule;
}

/**
 * @description Checks the body of a transcription
 * @param {Buffer} audio - 16 kHz mono PCM16LE of one whole recording.
 * @return {void}
 * @throws {VoiceTranscriptionError} 400 empty or with half a sample; 413 over `VOICE_MAX_SECONDS_LIMIT`.
 */
function assertRecording(audio: Buffer): void {
  if (audio.length > VOICE_MAX_RECORDING_BYTES) {
    throw new VoiceTranscriptionError(`A recording has at most ${VOICE_MAX_SECONDS_LIMIT} seconds`, 413);
  }
  if (!audio.length || audio.length % 2) {
    throw new VoiceTranscriptionError("The body must be 16 kHz mono PCM16 samples", 400);
  }
}

/** One piece as an engine takes it. */
interface Piece {
  readonly pcm: Buffer;
  readonly overlapMs: number;
}

/** The recording as this engine takes it: whole, or cut at pauses in pieces it can take. */
function piecesFor(engine: VoiceEngineId, audio: Buffer, noiseGate: number): Piece[] {
  const maxSeconds = VOICE_PIECE_SECONDS[engine];
  if (!maxSeconds) return [{ pcm: audio, overlapMs: 0 }];
  // Copied: the body may begin at an odd byte, which the samples cannot.
  const samples = new Int16Array(audio.length / 2);
  Buffer.from(samples.buffer).set(audio);
  return cutAtPauses(samples, { noiseThreshold: noiseGate, maxSeconds }).map(({ samples: part, overlapMs }) => ({
    pcm: Buffer.from(part.buffer, part.byteOffset, part.byteLength),
    overlapMs,
  }));
}

const cancelled = (): VoiceError => new VoiceError("Transcription cancelled", "VoiceCancelledError", 499);

/**
 * @description The transcription of recordings
 * @summary Registered as `harness-voice-transcription`. A recording is cut here, for the engines of
 * `VOICE_PIECE_SECONDS`, by the engine that really runs. The recordings of the local engines run one
 * at a time, in the order of arrival, all pieces of one together. The text, the audio and the key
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
  /** Why the last engine `auto` left out failed; said while only the browser is left. */
  private lastFailure = "";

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
   * @description Turns one recording into text
   * @param {Buffer} audio - 16 kHz mono PCM16LE, at most 600 seconds.
   * @param {AbortSignal} caller - the caller going away.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceTranscription>} the text, empty for silence; never a part of it.
   * @throws {VoiceError} 400, 409, 413, 422, 502, 503 or 504 as {@link VoiceTranscriptionError} says.
   */
  async transcribe(
    audio: Buffer,
    caller: AbortSignal,
    ...args: MaybeContextualArg<any>
  ): Promise<VoiceTranscription> {
    const { log, ctxArgs } = (await this.logCtx(args, "transcribe", true)).for(this.transcribe);
    assertRecording(audio);
    const { settings: service, resolver } = this.required();
    const signal = AbortSignal.any([caller, this.off.signal]);
    const settings = await service.get(...ctxArgs);
    if (!settings.enabled) throw new VoiceTranscriptionError("Voice dictation is disabled in the settings", 409);
    // Each turn of `auto` leaves one engine out, so it ends at the browser.
    for (;;) {
      const { resolved, engines } = await resolver.describe(settings);
      if (resolved === "browser") {
        // Said again to the second try of the client, which arrives with the engine already left out.
        const leftOut = settings.backend === "auto" && engines.some((one) => one.reason === "voice.engine.unavailable");
        throw new VoiceTranscriptionError(
          leftOut
            ? `${this.lastFailure}. The next recording uses the recognition of the browser`
            : "The browser is the engine: no audio comes to the server",
          409
        );
      }
      const state = engines.find((engine) => engine.id === resolved);
      if (!state?.usable) {
        const code = resolved === "native" ? 503 : 422;
        throw new VoiceTranscriptionError(`The engine "${resolved}" is not usable: ${state?.reason}`, code);
      }
      try {
        const result = await this.run(resolved, settings, audio, signal);
        log.info("Transcribed a recording", { engine: resolved, device: result.device, characters: result.text.length });
        return { ...result, engine: resolved };
      } catch (error: unknown) {
        // A local engine that gives no answer is one that does not work here; a slow server stays.
        const failed =
          error instanceof VoiceError && (error.code === 503 || (error.code === 504 && resolved !== "remote"));
        if (!failed || settings.backend !== "auto" || signal.aborted) throw error;
        // The `[Name][code]` of the error is not for the message.
        this.lastFailure = `The engine "${resolved}" failed: ${error.message.replace(/^(?:\[[^\]]*\])+ /, "")}`;
        log.warn("An engine failed; the next one is tried", { engine: resolved });
        resolver.skip(resolved);
      }
    }
  }

  private async run(
    engine: VoiceEngineId,
    settings: VoiceSettings,
    audio: Buffer,
    signal: AbortSignal
  ): Promise<{ text: string; device: VoiceTranscription["device"] }> {
    const pieces = piecesFor(engine, audio, settings.noiseGate);
    const budget = engineTimeoutMs(audio, this.options.timeoutMs);
    if (engine === "remote") {
      const key = await this.settings?.resolveKey(settings);
      const text = await this.each(pieces, budget, signal, (pcm, timeoutMs) =>
        transcribeRemote({
          endpoint: settings.endpoint.trim(),
          model: settings.model,
          language: settings.language,
          key,
          pcm,
          signal,
          timeoutMs,
        })
      );
      return { text, device: null };
    }
    if (engine === "native") {
      const input = {
        backend: "native" as const,
        language: settings.language,
        device: "",
        keywords: settings.keywords.split(",").map((word) => word.trim()).filter(Boolean),
        endpoint: "",
        model: settings.model,
      };
      return this.enqueue(async () => ({
        text: await this.each(pieces, budget, signal, (pcm, timeoutMs) =>
          transcribeWithForOs(input, pcm, signal, this.options.load, timeoutMs)
        ),
        device: null,
      }));
    }
    const local = engine === "whisper" ? "whisper" : "parakeet";
    const model = local === "whisper" ? settings.whisperModel : PARAKEET_MODEL_ID;
    const release = this.models!.use(model);
    try {
      return await this.enqueue(async () => {
        if (signal.aborted) throw cancelled();
        const input: SpeechWorkerInput = {
          engine: local,
          wrapper: this.models!.wrapperPath(local),
          files: this.models!.filePaths(model),
          env: captureEnvironment(),
          idleMs: this.options.idleMs,
        };
        const language = local === "whisper" ? settings.language : "";
        const card = local === "whisper" && !this.gpuBroken ? await this.gpu?.active() : undefined;
        let device: VoiceTranscription["device"] = "cpu";
        const text = await this.each(pieces, budget, signal, async (pcm, timeoutMs) => {
          if (card && !this.gpuBroken) {
            try {
              const said = await this.workerFor({ ...input, ...card }).transcribe(pcm, language, signal, timeoutMs);
              device = card.variant;
              return said;
            } catch (error: unknown) {
              if (!(error instanceof VoiceError) || error.code !== 503 || signal.aborted) throw error;
              this.gpuBroken = true;
            }
          }
          device = "cpu";
          return this.workerFor(input).transcribe(pcm, language, signal, timeoutMs);
        });
        return { text, device };
      });
    } finally {
      release();
    }
  }

  /** The pieces in order, within one time for all, and their texts joined; a cancel stops before the next. */
  private async each(
    pieces: readonly Piece[],
    budget: number,
    signal: AbortSignal,
    take: (pcm: Buffer, timeoutMs: number) => Promise<string>
  ): Promise<string> {
    const deadline = Date.now() + budget;
    const texts: { text: string; overlapMs: number }[] = [];
    for (const { pcm, overlapMs } of pieces) {
      if (signal.aborted) throw cancelled();
      const left = deadline - Date.now();
      if (left <= 0) throw new VoiceTranscriptionError("The engine gave no answer in time", 504);
      texts.push({ text: dropSilenceArtifact(await take(pcm, left)), overlapMs });
    }
    return joinPieces(texts);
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
    await worker?.process.kill(cancelled());
  }

  private required(): { settings: VoiceSettingsService; resolver: EngineResolver } {
    if (!this.settings || !this.resolver) {
      throw new VoiceError("The voice plugin is not running", "VoiceNotRunningError", 409);
    }
    return { settings: this.settings, resolver: this.resolver };
  }
}
