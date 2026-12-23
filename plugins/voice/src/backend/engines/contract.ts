/**
 * @module harness-voice/backend/engines/contract
 * @description The recording engine contract of the voice plugin.
 * @summary `VoiceService` sees only this face, for the engines that record on the server; the
 * for-os implementation is the only file that imports `@decaf-ts/for-os`. Whisper, Parakeet and
 * the remote request do not implement it: they take pieces of audio (`worker.ts`, `remote.ts`).
 */

/** Availability of an engine on this machine, with the reason when it is not usable. */
export interface VoiceEngineAvailability {
  /** Whether the engine can record right now. */
  readonly available: boolean;
  /** What is missing, or what was verified; shown by the status route. */
  readonly detail: string;
}

/** Session of one recording, created by {@link VoiceEngine.start}. Opaque to the service. */
export interface VoiceEngineSession {
  /** Epoch milliseconds of the recording start. */
  readonly startedAt: number;
}

/**
 * @description One recording engine of the voice plugin
 * @summary The lifecycle of one recording is `available()` → `prepare()` (once, kept while the
 * plugin is on) → `start()` → `stop()` (answers the transcript text) or `cancel()` (discards
 * it), with `dispose()` releasing engine-wide resources when the plugin goes off or the server
 * stops. Implementations must clean every temporary artifact on every path, cancel included.
 * @interface VoiceEngine
 * @category Plugins
 */
export interface VoiceEngine {
  /** Stable engine id, unique in the engine list (today `for-os`). */
  readonly id: string;
  /** Human-readable engine name for the status route. */
  readonly label: string;
  /**
   * @description Reports whether the engine can record on this machine
   * @summary No side effects: checks what the implementation needs (a package, a binary, a
   * reachable endpoint). Absent or failing dependencies are reported, never thrown.
   * @return {Promise<VoiceEngineAvailability>} availability and diagnostic.
   */
  available(): Promise<VoiceEngineAvailability>;
  /**
   * @description Prepares the engine for the first recording
   * @summary May be slow (the first use downloads the local model, about 17 MB); runs once
   * while the plugin is on. The service reports `preparing` while this is in flight.
   * @return {Promise<void>} resolves once recordings may start.
   */
  prepare(): Promise<void>;
  /**
   * @description Starts one recording
   * @summary The caller guarantees a single recording at a time. The mic of the machine is
   * open only between `start()` and `stop()`/`cancel()`.
   * @return {Promise<VoiceEngineSession>} session handle for `stop()` and `cancel()`.
   */
  start(): Promise<VoiceEngineSession>;
  /**
   * @description Ends the recording and answers its transcript text
   * @summary Flushes the capture, transcribes and removes every temporary artifact before
   * resolving. A recording with no recognizable speech answers an empty text.
   * @param {VoiceEngineSession} session - the session returned by `start()`.
   * @return {Promise<string>} the transcript text, possibly empty.
   */
  stop(session: VoiceEngineSession): Promise<string>;
  /**
   * @description Aborts the recording and discards its transcript
   * @summary Same cleanup as `stop()`, without keeping the text. Safe while `start()` is
   * still in flight: the service may cancel a recording that has not started yet.
   * @param {VoiceEngineSession} session - the session returned by `start()`, when it exists.
   * @return {Promise<void>} resolves once the mic is closed and the artifacts are gone.
   */
  cancel(session?: VoiceEngineSession): Promise<void>;
  /**
   * @description Releases engine-wide resources
   * @summary Called once when the plugin goes off or the server stops; also cancels any
   * recording the service did not end itself.
   * @return {Promise<void>} resolves once the resources are released.
   */
  dispose(): Promise<void>;
}
