import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  VOICE_FOR_OS_MAX_SECONDS,
  VOICE_SETTINGS_ID,
  VoiceSettings,
  type VoiceEngineId,
  type VoiceEngineState,
  type VoicePhase,
  type VoiceStatusView,
} from "../../shared/models/VoiceSettings.js";
import {
  VoiceAlreadyRecordingError,
  VoiceEngineUnavailableError,
  VoiceError,
  VoiceNotRecordingError,
} from "../../shared/errors.js";
import { createVoiceEngine, type VoiceEngine, type VoiceEngineSession } from "../engines/index.js";
import { installedFfmpegDirectory } from "../install/ffmpeg.js";
import { type VoiceSettingsService } from "./VoiceSettingsService.js";

/** Id of the only engine this build registers. */
const VOICE_ENGINE_ID = "for-os";
/** Shortest time between two probes of an engine that is not available, in milliseconds. */
const VOICE_REPROBE_MS = 10_000;

function notRunning(): VoiceError {
  return new VoiceError("The voice plugin is not running", "VoiceNotRunningError", 409);
}

/**
 * @description The dictation service of the voice plugin
 * @summary Owns the recording engine of this machine and the one recording it allows at a
 * time. A start reserves its seat synchronously, so two calls at once never make two
 * recordings; a recording ends at the settings cap and then hands its text to the stop that
 * comes later, once; a cancel ends it without text, also while it is still starting or while
 * its stop or limit end is transcribing. The engine is built and probed when the plugin is
 * attached and again after a settings change, never during a recording; one that is not
 * available is probed again, at most every ten seconds, while the status is asked. The
 * plugin going off and the server stopping run `dispose()`, which ends any recording. The
 * transcript, the audio and the key are never logged.
 * Registered as `harness-voice`.
 * @class VoiceService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice")
export class VoiceService extends Service {
  private settingsService?: VoiceSettingsService;
  /** Says which engine a piece would use; set by the bundle. */
  private describer?: (settings: VoiceSettings) => Promise<{ resolved: VoiceEngineId; engines: VoiceEngineState[] }>;
  /** Disposer of the settings listener registered by `attach()`. */
  private settingsListener?: () => void;
  private engine?: VoiceEngine;
  /** Bumped by every persisted settings change; a change rebuilds the engine. */
  private settingsEpoch = 0;
  /** Settings epoch the present engine was built from. */
  private engineEpoch = -1;
  /** Settings epoch of the last finished probe; another epoch means the answer is stale. */
  private probedEpoch = -1;
  /** Epoch milliseconds of the last finished probe. */
  private probedAt = 0;
  /** Installed FFmpeg the last probe saw; another one makes the answer stale. */
  private probedFfmpeg?: string;
  /** The build and probe in flight, shared by every caller, so two calls build one engine. */
  private checking?: Promise<void>;
  /** Bumped by every dispose; a check or a start begun before it publishes nothing after it. */
  private lifecycle = 0;
  /** Phase of the service; written synchronously, so a second caller never passes the check. */
  private phase: VoicePhase = "idle";
  private session?: VoiceEngineSession;
  /** Epoch milliseconds of the recording start, kept while the text is transcribed. */
  private startedAt = 0;
  private limitTimer?: ReturnType<typeof setTimeout>;
  /** Set while `start()` is in flight and a cancel arrived; the start gives the mic back. */
  private cancelRequested = false;
  /** Set while a stop or a limit end is transcribing and a cancel arrived: the text is lost. */
  private transcriptionCancelled = false;
  /** Text of a recording ended by the cap, waiting for the stop that comes later. */
  private pendingText: string | null = null;
  /**
   * Id of the live recording, kept with the pending text of a cap end until it is consumed;
   * a stop that names another id refuses.
   */
  private recordingId: string | null = null;
  /** Cached engine availability and its diagnostic, served by the status route. */
  private engineAvailable = false;
  private engineDetail = "";
  private disposed = false;

  constructor() {
    super();
  }

  /**
   * @description Binds the settings service, builds the engine and probes it
   * @summary Called once by the plugin bundle; `dispose()` unwinds it, also while the probe
   * runs. Nothing is recorded and no model is downloaded. A failed probe never rejects.
   * @param {VoiceSettingsService} settings - the settings service.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves once the engine availability is probed.
   */
  async attach(settings: VoiceSettingsService, ...args: MaybeContextualArg<any>): Promise<void> {
    // Bound before the first await, so a dispose that comes during it is not undone.
    this.settingsService = settings;
    this.disposed = false;
    // Kept so a disable (dispose) removes it: no turn-on cycle leaks one.
    this.settingsListener?.();
    this.settingsListener = settings.addListener(() => {
      this.settingsEpoch += 1;
    });
    const { log } = (await this.logCtx(args, "attach", true)).for(this.attach);
    await this.refreshEngine();
    log.info("Attached the voice service", { engine: VOICE_ENGINE_ID });
  }

  /**
   * @description Gives the status its `resolved` and `engines`
   * @param {function} describer - answers them for a settings row.
   * @return {void}
   */
  describeWith(
    describer: (settings: VoiceSettings) => Promise<{ resolved: VoiceEngineId; engines: VoiceEngineState[] }>
  ): void {
    this.describer = describer;
  }

  /**
   * @description Ends any recording and releases the engine
   * @summary Runs when the plugin is turned off and when the server stops.
   * @return {Promise<void>} resolves once the mic is closed and the engine is released.
   */
  async dispose(): Promise<void> {
    // Everything is taken before the first await, so a turn-on that follows is not touched.
    this.disposed = true;
    this.lifecycle += 1;
    this.checking = undefined;
    this.settingsListener?.();
    this.settingsListener = undefined;
    this.clearLimitTimer();
    const engine = this.engine;
    const session = this.session;
    this.engine = undefined;
    this.engineEpoch = -1;
    this.probedEpoch = -1;
    this.engineAvailable = false;
    this.engineDetail = "";
    this.session = undefined;
    this.startedAt = 0;
    this.recordingId = null;
    this.phase = "idle";
    this.pendingText = null;
    this.cancelRequested = false;
    this.transcriptionCancelled = false;
    if (!engine) return;
    const { log } = (await this.logCtx([], "dispose", true)).for(this.dispose);
    if (session) await engine.cancel(session).catch(() => undefined);
    try {
      await engine.dispose();
    } catch (error: unknown) {
      log.warn("The voice engine failed to dispose cleanly", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * @description Reports what the mic button and the status page show
   * @summary Never carries the transcript, the audio or the key. After a settings change it
   * waits for the probe of the new engine; an engine that is not available is probed again in
   * the background, at most every ten seconds. Neither happens during a recording.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<VoiceStatusView>} the status of the dictation service.
   */
  async status(...args: MaybeContextualArg<any>): Promise<VoiceStatusView> {
    const { ctxArgs } = (await this.logCtx(args, "status", true)).for(this.status);
    await this.refreshEngine();
    const settings = this.settingsService
      ? await this.settingsService.get(...ctxArgs)
      : new VoiceSettings({ id: VOICE_SETTINGS_ID });
    const described = await this.describer?.(settings);
    return {
      enabled: settings.enabled,
      backend: settings.backend,
      resolved: described?.resolved ?? (settings.backend === "auto" ? "browser" : settings.backend),
      engines: described?.engines ?? [],
      limits: {
        maxRecordingSeconds: settings.maxRecordingSeconds,
        silenceSeconds: settings.silenceSeconds,
        noiseGate: settings.noiseGate,
      },
      shortcut: settings.shortcut,
      phase: this.phase,
      engineAvailable: this.engineAvailable,
      ...(this.engineDetail && { detail: this.engineDetail }),
      recording:
        this.phase === "recording" || this.phase === "transcribing"
          ? { startedAt: this.startedAt, maxSeconds: Math.min(settings.maxRecordingSeconds, VOICE_FOR_OS_MAX_SECONDS) }
          : null,
      hasPendingText: this.pendingText !== null,
      recordingId: this.recordingId,
    };
  }

  /**
   * @description Starts one recording
   * @summary Reserves the seat synchronously, before its first await. The first use prepares
   * the engine (the local model download, reported as `preparing`); the recording ends at
   * the settings cap and then behaves like a normal stop.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<VoiceStatusView>} the status right after the recording started.
   * @throws {VoiceAlreadyRecordingError} (409) when a recording or a stop is already running.
   * @throws {VoiceError} (409) when dictation is disabled in the settings, when the engine does not
   * record on the server, or when the plugin goes off while the recording is starting.
   * @throws {VoiceError} (499) when a cancel arrived while the recording was starting.
   * @throws {VoiceEngineUnavailableError} (503) when the engine cannot record on this machine.
   */
  async start(...args: MaybeContextualArg<any>): Promise<VoiceStatusView> {
    // The seat is reserved before the first await, so two calls at once cannot both start.
    if (this.disposed) throw notRunning();
    if (this.phase !== "idle") {
      throw new VoiceAlreadyRecordingError(
        this.pendingText !== null
          ? "A recording ended by its limit is waiting for its stop"
          : "A recording is already in progress"
      );
    }
    const life = this.lifecycle;
    this.phase = "preparing";
    this.recordingId = randomUUID();
    this.cancelRequested = false;
    this.transcriptionCancelled = false;
    const { log, ctxArgs } = (await this.logCtx(args, "start", true)).for(this.start);
    try {
      const settings = this.settingsService
        ? await this.settingsService.get(...ctxArgs)
        : new VoiceSettings({ id: VOICE_SETTINGS_ID });
      if (!settings.enabled) {
        throw new VoiceError("Voice dictation is disabled in the settings", "VoiceDisabledError", 409);
      }
      // The other engines take the audio of the browser, piece by piece.
      if (settings.backend !== "native" && settings.backend !== "remote") {
        throw new VoiceError(
          `The engine "${settings.backend}" does not record on the server`,
          "VoiceBackendError",
          409
        );
      }
      const engine = await this.ensureEngine(life);
      if (!this.engineAvailable) {
        throw new VoiceEngineUnavailableError(this.engineDetail || "The recording engine is not available");
      }
      await engine.prepare();
      if (life !== this.lifecycle) throw notRunning();
      if (this.cancelRequested) throw new VoiceError("Recording cancelled", "VoiceCancelledError", 499);
      const session = await engine.start();
      if (life !== this.lifecycle) {
        await engine.cancel(session);
        throw notRunning();
      }
      if (this.cancelRequested) {
        await engine.cancel(session);
        throw new VoiceError("Recording cancelled", "VoiceCancelledError", 499);
      }
      this.session = session;
      this.startedAt = session.startedAt;
      this.phase = "recording";
      const maxSeconds = Math.min(settings.maxRecordingSeconds, VOICE_FOR_OS_MAX_SECONDS);
      this.armLimitTimer(maxSeconds, ...ctxArgs);
      log.info("Recording started", { backend: settings.backend, maxSeconds });
      return await this.status(...ctxArgs);
    } catch (error: unknown) {
      // A dispose already released the seat, and a later start may hold it.
      if (life !== this.lifecycle) throw error;
      this.phase = "idle";
      this.session = undefined;
      this.startedAt = 0;
      this.recordingId = null;
      this.cancelRequested = false;
      if (!(error instanceof VoiceError)) {
        // The reason reaches the tooltip of the mic button through the status detail.
        this.engineDetail = error instanceof Error ? error.message : String(error);
      }
      throw error;
    }
  }

  /**
   * @description Ends the recording and answers its transcript text
   * @summary Consumes a recording ended by the cap once; with nothing recording and nothing
   * pending it refuses with a clear error. A caller may name the id of the recording it
   * started: an id that is not the present one refuses, and a stop without an id keeps the
   * old behaviour. The seat of the transcription is reserved synchronously, so a second stop
   * never reaches the engine.
   * @param {unknown} [id] - id of the recording, as the status view carries it.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<string>} the transcript text, possibly empty.
   * @throws {VoiceNotRecordingError} (409) when nothing is recording or a stop already runs.
   * @throws {VoiceError} (409) when `id` names a recording that is not the present one.
   */
  async stop(id?: unknown, ...args: MaybeContextualArg<any>): Promise<string> {
    const raw = typeof id === "string" ? id.trim() : id === undefined || id === null ? "" : String(id);
    const claimed = raw || undefined;
    if (claimed !== undefined && claimed !== this.recordingId) {
      throw new VoiceError(
        claimed
          ? `The recording "${claimed}" is not the present one${this.recordingId ? ` ("${this.recordingId}")` : ""}`
          : "The recording is not the present one",
        "VoiceStaleRecordingError",
        409
      );
    }
    if (this.phase === "idle" && this.pendingText !== null) {
      const text = this.pendingText;
      this.pendingText = null;
      this.recordingId = null;
      const { log } = (await this.logCtx(args, "stop", true)).for(this.stop);
      log.info("Answered the text of a recording ended by its limit", { characters: text.length });
      return text;
    }
    if (this.phase !== "recording") {
      throw new VoiceNotRecordingError(
        this.phase === "transcribing" ? "A stop is already running" : "Nothing is recording"
      );
    }
    const engine = this.requireEngine();
    const session = this.session;
    this.session = undefined;
    this.clearLimitTimer();
    this.phase = "transcribing";
    this.transcriptionCancelled = false;
    const { log } = (await this.logCtx(args, "stop", true)).for(this.stop);
    try {
      let text = session ? await engine.stop(session) : "";
      if (this.transcriptionCancelled) text = "";
      this.transcriptionCancelled = false;
      this.phase = "idle";
      this.startedAt = 0;
      this.recordingId = null;
      log.info("Recording stopped", { characters: text.length });
      return text;
    } catch (error: unknown) {
      this.phase = "idle";
      this.startedAt = 0;
      this.recordingId = null;
      this.engineDetail = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  /**
   * @description Cancels the recording without a transcript
   * @summary Works while the recording is starting and while its stop or limit end is
   * transcribing, which loses the text when it lands; a recording ended by the cap loses
   * its pending text. With nothing recording it is a no-op, so the Escape key is always safe.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves once the cancellation is handed over or done.
   */
  async cancel(...args: MaybeContextualArg<any>): Promise<void> {
    if (this.phase === "idle") {
      if (this.pendingText !== null) {
        this.pendingText = null;
        this.recordingId = null;
        const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
        log.info("Discarded the text of a recording ended by its limit");
      }
      return;
    }
    if (this.phase === "preparing") {
      // The start call finishes the cancellation when its await resolves.
      this.cancelRequested = true;
      const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
      log.info("Cancellation requested while the recording is starting");
      return;
    }
    if (this.phase === "transcribing") {
      // The stop or the limit end loses its text when it lands.
      this.transcriptionCancelled = true;
      const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
      log.info("Cancellation requested while the recording is transcribing");
      return;
    }
    const engine = this.requireEngine();
    const session = this.session;
    this.session = undefined;
    this.startedAt = 0;
    this.recordingId = null;
    this.clearLimitTimer();
    this.phase = "idle";
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    if (session) await engine.cancel(session);
    log.info("Recording cancelled");
  }

  /**
   * @description Returns the engine of the current recording
   * @return {VoiceEngine} the live engine.
   * @throws {VoiceError} (500) when the engine vanished, which only a dispose race explains.
   */
  private requireEngine(): VoiceEngine {
    if (!this.engine) throw new VoiceError("The recording engine is not running", "VoiceNotRunningError", 500);
    return this.engine;
  }

  /**
   * @description Keeps the engine and its availability up to date while nothing records
   * @summary Waits for the check when the settings changed, or FFmpeg was installed, since the last probe. An engine
   * that is not available is checked again in the background once {@link VOICE_REPROBE_MS}
   * passed. A check that fails leaves the last answer, and the next call tries again.
   * @return {Promise<void>} resolves once the availability matches the present settings.
   */
  private async refreshEngine(): Promise<void> {
    if (this.disposed || !this.settingsService || this.phase !== "idle") return;
    if (this.probedEpoch !== this.settingsEpoch || this.probedFfmpeg !== installedFfmpegDirectory()) {
      await this.checkEngine().catch(() => undefined);
    } else if (!this.engineAvailable && Date.now() - this.probedAt >= VOICE_REPROBE_MS) {
      void this.checkEngine().catch(() => undefined);
    }
  }

  /**
   * @description Answers the engine of the present settings, probed
   * @summary An engine that was not available is probed again now. The caller holds the seat,
   * so nothing replaces the engine after this resolves.
   * @param {number} life - lifecycle the caller belongs to.
   * @return {Promise<VoiceEngine>} the live engine, available or not.
   * @throws {VoiceError} (409) when the plugin goes off meanwhile.
   */
  private async ensureEngine(life: number): Promise<VoiceEngine> {
    if (this.probedEpoch !== this.settingsEpoch || !this.engineAvailable) {
      do {
        await this.checkEngine();
        if (life !== this.lifecycle) throw notRunning();
      } while (this.probedEpoch !== this.settingsEpoch);
    }
    return this.requireEngine();
  }

  /**
   * @description Builds the engine when needed and probes it, one run at a time
   * @return {Promise<void>} resolves once the running check ended.
   */
  private checkEngine(): Promise<void> {
    if (!this.checking) {
      const run = this.runEngineCheck().finally(() => {
        if (this.checking === run) this.checking = undefined;
      });
      this.checking = run;
    }
    return this.checking;
  }

  /**
   * @description Replaces an engine of older settings and keeps the answer of the probe
   * @summary The key is resolved from the secret store here only. A probe that fails is an
   * engine that is not available, never an error.
   * @return {Promise<void>} resolves once the availability is known.
   * @throws {VoiceError} (409) when the plugin goes off meanwhile; nothing is published then.
   */
  private async runEngineCheck(): Promise<void> {
    const life = this.lifecycle;
    const epoch = this.settingsEpoch;
    const ffmpeg = installedFfmpegDirectory();
    let engine = this.engine;
    if (!engine || this.engineEpoch !== epoch) {
      this.engine = undefined;
      if (engine) await engine.dispose().catch(() => undefined);
      const settings = this.settingsService
        ? await this.settingsService.get()
        : new VoiceSettings({ id: VOICE_SETTINGS_ID });
      const key = await this.settingsService?.resolveKey(settings);
      // No await between this check and the publication: a dispose always finds the engine.
      if (life !== this.lifecycle) throw notRunning();
      engine = createVoiceEngine(VOICE_ENGINE_ID, {
        backend: settings.backend === "remote" ? "remote" : "native",
        language: settings.language,
        device: settings.device,
        keywords: settings.keywords
          .split(",")
          .map((word) => word.trim())
          .filter(Boolean),
        maxRecordingSeconds: settings.maxRecordingSeconds,
        endpoint: settings.endpoint,
        model: settings.model,
        ...(key && { key }),
      });
      if (!engine) throw new VoiceError(`Unknown recording engine "${VOICE_ENGINE_ID}"`, "VoiceEngineUnknownError", 500);
      this.engine = engine;
      this.engineEpoch = epoch;
    }
    const availability = await engine.available().catch((error: unknown) => ({
      available: false,
      detail: error instanceof Error ? error.message : String(error),
    }));
    if (life !== this.lifecycle) throw notRunning();
    this.engineAvailable = availability.available;
    this.engineDetail = availability.detail;
    this.probedEpoch = epoch;
    this.probedAt = Date.now();
    this.probedFfmpeg = ffmpeg;
    const { log } = (await this.logCtx([], "runEngineCheck", true)).for(this.runEngineCheck);
    log.debug("Probed the recording engine", { available: availability.available });
  }

  /**
   * @description Ends the recording at the settings cap, like a normal stop
   * @summary The text stays pending for the stop that comes later, once.
   * @param {number} maxSeconds - the cap in seconds.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   */
  private armLimitTimer(maxSeconds: number, ...args: MaybeContextualArg<any>): void {
    this.clearLimitTimer();
    const { log } = this.logCtx(args, this.armLimitTimer);
    this.limitTimer = setTimeout(() => {
      void this.finishByLimit().catch((error: unknown) => {
        log.warn("The recording failed to end at its limit", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }, Math.max(1, maxSeconds) * 1000);
  }

  private clearLimitTimer(): void {
    if (this.limitTimer !== undefined) {
      clearTimeout(this.limitTimer);
      this.limitTimer = undefined;
    }
  }

  private async finishByLimit(): Promise<void> {
    if (this.phase !== "recording") return;
    const engine = this.requireEngine();
    const session = this.session;
    this.session = undefined;
    this.phase = "transcribing";
    try {
      const text = session ? await engine.stop(session) : "";
      if (this.transcriptionCancelled) {
        this.transcriptionCancelled = false;
        this.recordingId = null;
      } else this.pendingText = text;
    } catch (error: unknown) {
      this.recordingId = null;
      // The reason reaches the tooltip of the mic button through the status detail.
      this.engineDetail = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      this.phase = "idle";
      this.startedAt = 0;
    }
  }
}
