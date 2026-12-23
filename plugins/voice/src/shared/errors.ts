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
 * throw new VoiceError("dictation is off", "VoiceDisabledError", 409);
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
 * @summary `code` says why: 400 an empty or odd body, 409 the engine is the browser or dictation is off,
 * 413 a recording over 600 seconds, 415 a body that is not raw, 422 nothing installed or configured, 502 the endpoint, 503 the engine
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
