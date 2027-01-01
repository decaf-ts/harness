import type {
  DesktopTranscription,
  DesktopTranscriptionRequest,
} from "./contracts.js";

/**
 * @description Maximum accepted base64 audio payload size.
 * @summary Eight mebibytes of base64 text, enforced by
 * {@link validateTranscriptionRequest}.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MAX_AUDIO_BASE64 = 8 * 1024 * 1024;

/**
 * @description Local-only voice transcription policy.
 * @summary Declares the local engine and forbids cloud fallback, together with
 * the maximum accepted audio payload size.
 * @interface VoiceTranscriptionPolicy
 * @property {"local"} engine - the only permitted transcription engine.
 * @property {false} allowCloudFallback - cloud fallback is always denied.
 * @property {number} maxAudioBase64 - maximum base64 audio length.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface VoiceTranscriptionPolicy {
  engine: "local";
  allowCloudFallback: false;
  maxAudioBase64: number;
}

/**
 * @description Frozen default local-only transcription policy.
 * @constant
 * @type {VoiceTranscriptionPolicy}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_VOICE_POLICY: VoiceTranscriptionPolicy = Object.freeze({
  engine: "local",
  allowCloudFallback: false,
  maxAudioBase64: OPEN_SKY_MAX_AUDIO_BASE64,
});

/**
 * @description Validated transcription request passed to the local engine.
 * @interface ValidatedTranscriptionRequest
 * @property {string} audioBase64 - validated base64 audio sample.
 * @property {string} language - language code or `auto`.
 * @property {"local"} engine - resolved engine, always `local`.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ValidatedTranscriptionRequest {
  audioBase64: string;
  language: string;
  engine: "local";
}

/**
 * @description Validates a transcription request against the local policy.
 * @summary Requires a non-empty base64 audio sample within the size limit,
 * allows only the `local` or `auto` engine and validates an optional short
 * language code.
 * @param {unknown} input - candidate transcription request.
 * @returns {ValidatedTranscriptionRequest} normalized request with engine
 * forced to `local`.
 * @throws {Error} when the audio, engine or language is invalid.
 * @function validateTranscriptionRequest
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function validateTranscriptionRequest(
  input: unknown
): ValidatedTranscriptionRequest {
  const request = (input ?? {}) as Partial<DesktopTranscriptionRequest>;
  if (
    typeof request.audioBase64 !== "string" ||
    !request.audioBase64.trim() ||
    request.audioBase64.length > OPEN_SKY_VOICE_POLICY.maxAudioBase64
  ) {
    throw new Error("Audio sample is missing or exceeds the size limit.");
  }
  if (request.engine !== undefined && request.engine !== "local" && request.engine !== "auto") {
    throw new Error("Only the local transcription engine is allowed.");
  }
  if (request.language !== undefined && !/^[a-z]{2,3}(?:-[A-Za-z0-9]+)?$/.test(request.language)) {
    throw new Error("Language must be a short language code.");
  }
  return {
    audioBase64: request.audioBase64,
    language: request.language ?? "auto",
    engine: "local",
  };
}

/**
 * @description Enforces the local-only transcription result contract.
 * @summary Rejects results not marked `local: true` and text over 20000
 * characters.
 * @param {DesktopTranscription} result - transcription result.
 * @returns {DesktopTranscription} the validated result.
 * @throws {Error} when the result is not local or its text is invalid.
 * @function assertLocalTranscription
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function assertLocalTranscription(
  result: DesktopTranscription
): DesktopTranscription {
  if (result.local !== true) {
    throw new Error("Cloud transcription fallback is not allowed.");
  }
  if (typeof result.text !== "string" || result.text.length > 20000) {
    throw new Error("Transcription result is invalid.");
  }
  return result;
}

/**
 * @description Spoken stop words that end voice dictation.
 * @summary English, Chinese and Korean stop phrases.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_VOICE_STOPS: readonly string[] = [
  "stop",
  "cancel",
  "halt",
  "停止",
  "停",
  "정지",
  "중지",
  "멈춰",
];

/**
 * @description Checks whether text is a voice stop phrase.
 * @param {string} text - transcribed text.
 * @returns {boolean} `true` when normalized text matches a voice stop word.
 * @function isVoiceStop
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isVoiceStop(text: string): boolean {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[.!?。！？]+$/u, "");
  return OPEN_SKY_VOICE_STOPS.includes(normalized);
}

/**
 * @description Spoken approval words and target approval number.
 * @interface VoiceApprovalWords
 * @property {string} yes - spoken yes word.
 * @property {string} no - spoken no word.
 * @property {number} number - approval number to name.
 * @property {boolean} strict - whether strict matching is required.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface VoiceApprovalWords {
  yes: string;
  no: string;
  number: number;
  strict: boolean;
}

/**
 * @description Formats the spoken approval prompt for a number.
 * @param {VoiceApprovalWords} words - approval vocabulary.
 * @returns {string} prompt text such as `Allow 21.`.
 * @function approvalHint
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function approvalHint(words: VoiceApprovalWords): string {
  return `Allow ${words.number}.`;
}
