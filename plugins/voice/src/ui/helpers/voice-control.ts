/**
 * @module harness-voice/ui/helpers/voice-control
 * @description Deterministic control resolver of the voice plugin UI.
 * @summary After a transcription, the helper asks the control server to resolve the phrase through
 * `resolveControl`; a matched phrase is executed on the voice channel through `executeControl` under
 * control policy and approval, while an empty phrase, a disabled control, an unavailable transport,
 * an unmatched phrase or a resolver failure falls back to ordinary dictation.
 */
import {
  VoiceControlError,
  type VoiceControlResolution,
  type VoiceTransport,
} from "../transport/voice.client";

/** Outcome of one transcribed phrase: plain dictation, an executed control or a control refusal. */
export type VoiceControlOutcome =
  | { readonly kind: "dictation" }
  | {
      readonly kind: "executed";
      readonly surface: string;
      readonly op: string;
      readonly result: unknown;
    }
  | {
      readonly kind: "approval";
      readonly surface: string;
      readonly op: string;
      readonly message: string;
      readonly details?: Record<string, unknown>;
    }
  | {
      readonly kind: "refused";
      readonly surface?: string;
      readonly op?: string;
      readonly code: string;
      readonly message: string;
      readonly details?: Record<string, unknown>;
    };

/** Options that bound one voice control resolution. */
export interface VoiceControlOptions {
  readonly enabled?: boolean;
  readonly session?: string;
  readonly signal?: AbortSignal;
}

/**
 * @description Normalize a control execution failure into its code, message and optional details.
 * @param {unknown} error - error thrown by the control transport.
 * @returns {object} normalized failure with `code`, `message` and optional `details`.
 */
function describeControlError(error: unknown): {
  code: string;
  message: string;
  details?: Record<string, unknown>;
} {
  if (error instanceof VoiceControlError) {
    return {
      code: error.controlCode,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    };
  }
  const record =
    error && typeof error === "object" ? (error as Record<string, unknown>) : undefined;
  const code =
    typeof record?.["controlCode"] === "string"
      ? (record["controlCode"] as string)
      : typeof record?.["code"] === "string"
        ? (record["code"] as string)
        : "INTERNAL";
  const details =
    record?.["details"] && typeof record["details"] === "object"
      ? (record["details"] as Record<string, unknown>)
      : undefined;
  return {
    code,
    message: error instanceof Error ? error.message : String(error),
    ...(details ? { details } : {}),
  };
}

/**
 * @description Resolve and execute a dictated phrase as a control operation when possible.
 * @summary Returns `dictation` when control is disabled, the phrase is blank, the transport lacks
 * control methods, resolution throws or resolves to `null`. Otherwise executes the resolved operation;
 * an `APPROVAL_REQUIRED` error becomes an `approval` outcome and any other failure becomes `refused`.
 * @param {Pick<VoiceTransport, "resolveControl" | "executeControl">} transport - voice transport with control methods.
 * @param {string} utterance - transcribed text to resolve.
 * @param {VoiceControlOptions} [options] - control enablement, session and abort signal.
 * @returns {Promise<VoiceControlOutcome>} the resulting dictation, execution, approval or refusal outcome.
 */
export async function resolveVoiceControl(
  transport: Pick<VoiceTransport, "resolveControl" | "executeControl">,
  utterance: string,
  options: VoiceControlOptions = {}
): Promise<VoiceControlOutcome> {
  const text = utterance.trim();
  if (!text || options.enabled === false) return { kind: "dictation" };
  if (!transport.resolveControl || !transport.executeControl) return { kind: "dictation" };
  let resolution: VoiceControlResolution | null;
  try {
    resolution = await transport.resolveControl(text, {
      ...(options.session ? { session: options.session } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch {
    return { kind: "dictation" };
  }
  if (!resolution) return { kind: "dictation" };
  try {
    const result = await transport.executeControl(resolution, {
      ...(options.session ? { session: options.session } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    return {
      kind: "executed",
      surface: resolution.surface,
      op: resolution.op,
      result,
    };
  } catch (error) {
    const { code, message, details } = describeControlError(error);
    if (code === "APPROVAL_REQUIRED") {
      return {
        kind: "approval",
        surface: resolution.surface,
        op: resolution.op,
        message,
        ...(details ? { details } : {}),
      };
    }
    return {
      kind: "refused",
      code,
      message,
      surface: resolution.surface,
      op: resolution.op,
      ...(details ? { details } : {}),
    };
  }
}
