/**
 * @module harness-hooks/shared/protocol/codec
 * @description Decode a hook process run into the dialect-neutral
 * {@link HookOutput}.
 * @summary Exit 2 blocks with trimmed stderr as the reason; exit 0 may carry
 * structured JSON (`decision`, `reason`, `continue`,
 * `hookSpecificOutput.permissionDecision`, `permissionDecisionReason`,
 * `additionalContext`, `updatedInput`, `systemMessage`); any other exit, spawn
 * failure or timeout is a non-blocking `none` with a warning.
 */
import type { HookDecision, HookOutput } from "../contracts.js";

/** The exit code a hook uses to signal a blocking error. */
export const HOOK_BLOCKING_EXIT_CODE = 2;

/** Maximum characters kept in `additionalContext`. */
export const MAX_ADDITIONAL_CONTEXT_CHARS = 10_000;

/** Maximum bytes of stdout or stderr decoded from a hook run (1 MiB). */
export const MAX_HOOK_OUTPUT_BYTES = 1024 * 1024;

/**
 * @description Cut captured hook output to its first 1 MiB of UTF-8 bytes
 * @summary Decodes only a complete leading byte prefix: the result never ends
 * in the middle of a multi-byte UTF-8 sequence.
 * @param {string} text - captured hook output.
 * @param {number} [maxBytes] - byte cap; defaults to {@link MAX_HOOK_OUTPUT_BYTES}.
 * @return {string} the cut output.
 * @function truncateHookOutputBytes
 * @category Hooks
 */
export function truncateHookOutputBytes(
  text: string,
  maxBytes: number = MAX_HOOK_OUTPUT_BYTES
): string {
  if (typeof text !== "string" || text.length === 0) return "";
  const encoded = new TextEncoder().encode(text);
  if (encoded.byteLength <= maxBytes) return text;
  let end = Math.max(0, Math.floor(maxBytes));
  while (end > 0 && (encoded[end] & 0xc0) === 0x80) end -= 1;
  return new TextDecoder().decode(encoded.subarray(0, end));
}

/** Options influencing the decode. */
export interface DecodeHookOptions {
  /** The firing event name; guards `hookSpecificOutput` fields. */
  expectedEventName?: string;
  /** True when the process timed out. */
  timedOut?: boolean;
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function str(obj: Record<string, unknown>, key: string): string | undefined {
  const value = obj[key];
  return typeof value === "string" ? value : undefined;
}

function bool(obj: Record<string, unknown>, key: string): boolean | undefined {
  const value = obj[key];
  return typeof value === "boolean" ? value : undefined;
}

function topLevelDecisionOf(value: string | undefined): HookDecision | undefined {
  if (value === "approve") return "allow";
  if (value === "block") return "block";
  return undefined;
}

function permissionDecisionOf(value: string | undefined): HookDecision | undefined {
  if (value === "allow" || value === "deny" || value === "ask") return value;
  return undefined;
}

/**
 * @description Cap a context string at {@link MAX_ADDITIONAL_CONTEXT_CHARS}
 * @param {string} value - candidate context text.
 * @return {string} the capped text.
 * @function capAdditionalContext
 * @category Hooks
 */
export function capAdditionalContext(value: string): string {
  return value.length > MAX_ADDITIONAL_CONTEXT_CHARS
    ? value.slice(0, MAX_ADDITIONAL_CONTEXT_CHARS)
    : value;
}

function applyStructured(
  output: HookOutput,
  parsed: Record<string, unknown>,
  expectedEventName: string | undefined
): void {
  const cont = bool(parsed, "continue");
  if (cont !== undefined) output.continue = cont;
  const stopReason = str(parsed, "stopReason");
  if (stopReason !== undefined) output.stopReason = stopReason;
  const systemMessage = str(parsed, "systemMessage");
  if (systemMessage !== undefined) output.systemMessage = systemMessage;

  const topDecision = topLevelDecisionOf(str(parsed, "decision"));
  if (topDecision !== undefined) output.decision = topDecision;
  const topReason = str(parsed, "reason");
  if (topReason !== undefined) output.reason = topReason;

  const hookSpecific = asObject(parsed["hookSpecificOutput"]);
  if (hookSpecific) {
    const eventName = str(hookSpecific, "hookEventName");
    if (eventName !== undefined) output.hookEventName = eventName;
    if (expectedEventName !== undefined && eventName !== expectedEventName) {
      return;
    }
    const permission = permissionDecisionOf(
      str(hookSpecific, "permissionDecision")
    );
    if (permission !== undefined) output.decision = permission;
    const permissionReason = str(hookSpecific, "permissionDecisionReason");
    if (permissionReason !== undefined) output.reason = permissionReason;
    const additionalContext = str(hookSpecific, "additionalContext");
    if (additionalContext !== undefined) {
      output.additionalContext = capAdditionalContext(additionalContext);
    }
    const updatedInput = asObject(hookSpecific["updatedInput"]);
    if (updatedInput !== undefined) output.updatedInput = updatedInput;
  }
}

/**
 * @description Decode one hook run into a dialect-neutral {@link HookOutput}
 * @summary Total and non-throwing: malformed JSON is treated as plain stdout.
 * Exit 2 decodes to `block` with the trimmed stderr as reason; exit 0 parses a
 * JSON object stdout and applies its recognized fields; any other exit, a spawn
 * failure (`exitCode` null) or a timeout decodes to a non-blocking `none` with a
 * warning. `additionalContext` is capped at 10 000 characters.
 * @param {number | null | undefined} exitCode - process exit code, or null/undefined when it did not run.
 * @param {string} stdout - captured stdout.
 * @param {string} stderr - captured stderr.
 * @param {DecodeHookOptions} [options] - expected event and timeout flags.
 * @return {HookOutput} the decoded outcome.
 * @function decodeHookOutput
 * @category Hooks
 */
export function decodeHookOutput(
  exitCode: number | null | undefined,
  stdout: string,
  stderr: string,
  options: DecodeHookOptions = {}
): HookOutput {
  const trimmedErr = String(stderr ?? "").trim();
  const trimmedOut = String(stdout ?? "").trim();
  const numericExit = typeof exitCode === "number" ? exitCode : null;
  const output: HookOutput = {
    decision: "none",
    exitCode: numericExit,
    stderr: trimmedErr,
    stdout: trimmedOut,
  };

  if (options.timedOut === true) {
    output.timedOut = true;
    output.warning = "hook timed out";
    return output;
  }

  if (numericExit === HOOK_BLOCKING_EXIT_CODE) {
    output.decision = "block";
    if (trimmedErr.length > 0) output.reason = trimmedErr;
    return output;
  }

  if (numericExit === 0) {
    if (trimmedOut.startsWith("{")) {
      let parsed: Record<string, unknown> | undefined;
      try {
        parsed = asObject(JSON.parse(trimmedOut));
      } catch {
        parsed = undefined;
      }
      if (parsed) {
        output.decision = "none";
        applyStructured(output, parsed, options.expectedEventName);
        return output;
      }
    }
    output.decision = "none";
    return output;
  }

  output.decision = "none";
  output.warning =
    numericExit === null
      ? "hook did not run"
      : `hook exited with code ${numericExit}`;
  return output;
}
