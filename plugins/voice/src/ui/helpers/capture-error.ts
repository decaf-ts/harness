/**
 * @module harness-voice/ui/helpers/capture-error
 * @description Why a capture of the browser failed.
 */
import { VoiceError } from "../../shared/errors";

/** The six cases the screen explains, and `cancelled`, which it says nothing about. */
export type VoiceCaptureFailure =
  | "denied"
  | "missing"
  | "interrupted"
  | "notSecure"
  | "noRecognition"
  | "refused"
  | "cancelled";

/**
 * @description A failure of the capture; `kind` picks the text of the screen
 * @param {VoiceCaptureFailure} kind - the case.
 * @param {string} [detail] - what the browser or the server said.
 * @class VoiceCaptureError
 * @extends VoiceError
 */
export class VoiceCaptureError extends VoiceError {
  constructor(
    readonly kind: VoiceCaptureFailure,
    readonly detail?: string
  ) {
    super(detail ?? kind, "VoiceCaptureError", 500);
  }
}

/** A page without HTTPS or localhost gets no microphone and no recognition. */
export function assertSecureContext(): void {
  if (globalThis.isSecureContext === false) throw new VoiceCaptureError("notSecure");
}
