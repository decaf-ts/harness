import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for voice plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries a name and an
 * HTTP-style code. Use it directly for generic failures or subclass it for a specific contract.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="VoiceError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class VoiceError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { VoiceError } from "@decaf-ts/harness-voice";
 *
 * throw new VoiceError("nothing is recording", "VoiceNotRecordingError", 409);
 * ```
 */
export class VoiceError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "VoiceError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a stop or cancel names no recording and none is pending
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class VoiceNotRecordingError
 * @extends VoiceError
 * @category Plugins
 */
export class VoiceNotRecordingError extends VoiceError {
  constructor(msg: string | Error | unknown) {
    super(msg, "VoiceNotRecordingError", 409);
  }
}

/**
 * @description Raised when a start arrives while another recording already holds the seat
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class VoiceAlreadyRecordingError
 * @extends VoiceError
 * @category Plugins
 */
export class VoiceAlreadyRecordingError extends VoiceError {
  constructor(msg: string | Error | unknown) {
    super(msg, "VoiceAlreadyRecordingError", 409);
  }
}

/**
 * @description Raised when the recording engine of this machine cannot be used
 * @summary Covers `@decaf-ts/for-os` being absent and an engine that reports itself
 * unavailable; the message says what to install or verify.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class VoiceEngineUnavailableError
 * @extends VoiceError
 * @category Plugins
 */
export class VoiceEngineUnavailableError extends VoiceError {
  constructor(msg: string | Error | unknown) {
    super(msg, "VoiceEngineUnavailableError", 503);
  }
}

/**
 * @description Raised when a caller that is not the machine itself touches a machine route
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class VoiceForbiddenError
 * @extends VoiceError
 * @category Plugins
 */
export class VoiceForbiddenError extends VoiceError {
  constructor(msg: string | Error | unknown) {
    super(msg, "VoiceForbiddenError", 403);
  }
}

/**
 * @description Raised when an engine or a model cannot take the audio
 * @summary `code` says why: 400 a bad piece, 409 the engine is the browser or dictation is off,
 * 413 a piece too long, 422 nothing installed or configured, 502 the endpoint, 503 the engine
 * does not load, 504 no answer in time. The message never has the audio, the text or the key.
 * @param {string} msg - the reason.
 * @param {number} code - the HTTP status.
 * @class VoiceTranscriptionError
 * @extends VoiceError
 * @category Plugins
 */
export class VoiceTranscriptionError extends VoiceError {
  constructor(msg: string, code: number) {
    super(msg, "VoiceTranscriptionError", code);
  }
}
