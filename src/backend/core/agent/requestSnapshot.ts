import { createHash } from "node:crypto";
import type { LlmRequest, LlmToolDefinition } from "../llm/LlmService";
import type { TokenMeterRequestHeader } from "../../../shared/session/projections/interfaces";
import { withoutProviderReplay } from "../../../shared/session/models";
import { isSecretName, scrubSensitivePatterns } from "../llm/redaction";

/** Maximum characters kept for any string inside the request snapshot. */
export const REQUEST_SNAPSHOT_MAX_STRING_CHARS = 4096;

/** Maximum UTF-8 bytes for the serialized request snapshot. */
export const REQUEST_SNAPSHOT_MAX_BYTES = 32768;

const REQUEST_OPTION_FIELDS = [
  "toolChoice",
  "temperature",
  "topP",
  "maxTokens",
  "stop",
  "reasoning",
  "prefix",
  "logprobs",
  "topLogprobs",
  "includeReasoningContent",
  "fim",
  "extra",
] as const;

/**
 * @description Pure input accepted by {@link buildRequestHeaderPayload}
 * @summary Carries the turn/step identity, the effective provider/model
 * selection, the final effective request passed to the provider, and the
 * system message text committed for the step (when any).
 * @interface RequestHeaderSnapshotInput
 * @category Agent
 */
export interface RequestHeaderSnapshotInput {
  /** Turn identifier. */
  turnId: string;
  /** Zero-based step index. */
  step: number;
  /** Step identifier (`<turnId>:<step>`). */
  stepId: string;
  /** Agent identifier driving the turn. */
  agentId: string;
  /** Session identifier. */
  sessionId: string;
  /** Effective provider selection for the provider call. */
  provider: string;
  /** Effective model selection for the provider call. */
  model: string;
  /** Final effective request passed to the provider. */
  request: LlmRequest;
  /** System message text committed for the step, when committed. */
  committedSystem?: string;
}

/**
 * @description Bounded and redacted snapshot of the final provider request
 * @summary Only the whitelisted fields are copied; `signal`, `sessionId`,
 * `credentialScope` and `tools` are never included. Secret patterns and
 * secret-named fields are redacted, strings are capped, and the serialized
 * snapshot is bounded by omitting or dropping the oldest message contents.
 * @interface RequestSnapshot
 * @category Agent
 */
export interface RequestSnapshot {
  model: string;
  system?: string;
  messages?: unknown[];
  toolNames: string[];
  toolChoice?: LlmRequest["toolChoice"];
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stop?: string | string[];
  reasoning?: LlmRequest["reasoning"];
  prefix?: boolean;
  logprobs?: boolean;
  topLogprobs?: number;
  includeReasoningContent?: boolean;
  fim?: LlmRequest["fim"];
  extra?: Record<string, any>;
  truncated?: true;
  omittedMessages?: number;
}

/**
 * @description Payload appended as a durable `request/header` event
 * @summary `header` satisfies {@link TokenMeterRequestHeader} and carries the
 * complete tool schema list; `request` is the bounded redacted snapshot.
 * @interface RequestHeaderPayload
 * @category Agent
 */
export interface RequestHeaderPayload {
  turnId: string;
  step: number;
  stepId: string;
  agentId: string;
  sessionId: string;
  header: TokenMeterRequestHeader;
  request: RequestSnapshot;
}

interface TruncationState {
  truncated: boolean;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function capString(
  value: string,
  truncate: boolean,
  state: TruncationState
): string {
  const scrubbed = scrubSensitivePatterns(value);
  if (!truncate || scrubbed.length <= REQUEST_SNAPSHOT_MAX_STRING_CHARS) {
    return scrubbed;
  }
  state.truncated = true;
  const removed = scrubbed.length - REQUEST_SNAPSHOT_MAX_STRING_CHARS;
  return `${scrubbed.slice(0, REQUEST_SNAPSHOT_MAX_STRING_CHARS)}…[truncated ${removed} chars; sha256 ${sha256(scrubbed)}]`;
}

function scrubDeep(
  value: unknown,
  truncate: boolean,
  state: TruncationState
): unknown {
  if (typeof value === "string") {
    return capString(value, truncate, state);
  }
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => {
      const next = scrubDeep(entry, truncate, state);
      return next === undefined ? null : next;
    });
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (isSecretName(key)) {
        result[key] = "[redacted]";
        continue;
      }
      if (entry === undefined) continue;
      if (typeof entry === "function" || typeof entry === "symbol") continue;
      result[key] = scrubDeep(entry, truncate, state);
    }
    return result;
  }
  return undefined;
}

function jsonBytes(value: unknown): number {
  const encoded = JSON.stringify(value);
  return encoded === undefined ? 0 : Buffer.byteLength(encoded, "utf8");
}

function omitContent(content: unknown): string {
  const text =
    typeof content === "string"
      ? content
      : JSON.stringify(content) ?? String(content);
  return `[omitted: ${text.length} chars; sha256 ${sha256(text)}]`;
}

/**
 * @description Build the `request/header` event payload for one provider call
 * @summary Pure: never mutates its input. `header` uses the final effective
 * tool schema list (strings and secret-named fields scrubbed via
 * {@link isSecretName}, list kept whole), the final system prompt
 * (`request.system ?? committedSystem`, omitted when empty) and
 * `prefix: true` only when the request sets it. `request` is a bounded,
 * redacted snapshot carrying only the whitelisted fields. Strings over
 * {@link REQUEST_SNAPSHOT_MAX_STRING_CHARS} are capped with a sha256 marker;
 * when the serialized snapshot exceeds {@link REQUEST_SNAPSHOT_MAX_BYTES}, the
 * oldest message contents are replaced with a sha256 omission marker and then
 * dropped with `omittedMessages`, then non-message optional fields are dropped
 * largest-first (and oversized `toolNames`/`system` trimmed) until the
 * serialized snapshot fits.
 * @param {RequestHeaderSnapshotInput} input - turn identity, selection, final request and committed system text.
 * @return {RequestHeaderPayload} the durable `request/header` payload.
 * @function buildRequestHeaderPayload
 * @category Agent
 */
export function buildRequestHeaderPayload(
  input: RequestHeaderSnapshotInput
): RequestHeaderPayload {
  const request = input.request ?? {};
  const headerState: TruncationState = { truncated: false };
  const requestState: TruncationState = { truncated: false };
  const rawSystem = request.system ?? input.committedSystem;
  const system =
    typeof rawSystem === "string" && rawSystem.length > 0
      ? scrubSensitivePatterns(rawSystem)
      : undefined;
  const tools = Array.isArray(request.tools)
    ? (request.tools.map((tool) => {
        const scrubbed = scrubDeep(tool, false, headerState);
        return (
          scrubbed ?? {
            name: "",
            description: "",
            parameters: {},
          }
        );
      }) as LlmToolDefinition[])
    : [];
  const toolNames = Array.isArray(request.tools)
    ? (scrubDeep(
        request.tools.map((tool) => String(tool.name ?? "")),
        true,
        requestState
      ) as string[])
    : [];
  const header: TokenMeterRequestHeader = {
    provider: scrubSensitivePatterns(input.provider),
    model: scrubSensitivePatterns(request.model ?? input.model),
    ...(system ? { system } : {}),
    ...(tools.length > 0
      ? {
          tools: tools as unknown as NonNullable<
            TokenMeterRequestHeader["tools"]
          >,
        }
      : {}),
    ...(request.prefix === true ? { prefix: true } : {}),
  };

  const snapshot: RequestSnapshot = {
    model: capString(request.model ?? input.model, true, requestState),
    ...(system
      ? { system: capString(system, true, requestState) }
      : {}),
    messages: Array.isArray(request.messages)
      ? (scrubDeep(withoutProviderReplay(request.messages), true, requestState) as unknown[])
      : [],
    toolNames,
  };
  const source = request as unknown as Record<string, unknown>;
  for (const field of REQUEST_OPTION_FIELDS) {
    if (source[field] === undefined) continue;
    (snapshot as unknown as Record<string, unknown>)[field] = scrubDeep(
      source[field],
      true,
      requestState
    );
  }

  const messages = snapshot.messages as Array<Record<string, unknown>>;
  const messageBytes = messages.map((message) => jsonBytes(message));
  const keyBytes = new Map<string, number>();
  const pairKeyBytes = (key: string): number => {
    let bytes = keyBytes.get(key);
    if (bytes === undefined) {
      bytes = Buffer.byteLength(JSON.stringify(key), "utf8") + 1;
      keyBytes.set(key, bytes);
    }
    return bytes;
  };
  const fieldBytes = new Map<string, number>();
  for (const [key, value] of Object.entries(snapshot)) {
    if (key === "messages" || value === undefined) continue;
    fieldBytes.set(key, jsonBytes(value));
  }
  let messagesArrayBytes =
    2 +
    messageBytes.reduce((sum, bytes) => sum + bytes, 0) +
    Math.max(0, messages.length - 1);
  let omittedMessages = 0;
  let omittedDigits = 0;
  let truncatedFlag = requestState.truncated;
  const size = (): number => {
    let total = 2;
    let entries = 0;
    for (const [key, valueBytes] of fieldBytes) {
      total += pairKeyBytes(key) + valueBytes;
      entries += 1;
    }
    total += pairKeyBytes("messages") + messagesArrayBytes;
    entries += 1;
    if (truncatedFlag) {
      total += pairKeyBytes("truncated") + 4;
      entries += 1;
    }
    if (omittedMessages > 0) {
      total += pairKeyBytes("omittedMessages") + omittedDigits;
      entries += 1;
    }
    return total + Math.max(0, entries - 1);
  };
  const markTruncated = (): void => {
    requestState.truncated = true;
    truncatedFlag = true;
  };

  let contentIndex = 0;
  while (size() > REQUEST_SNAPSHOT_MAX_BYTES) {
    if (contentIndex < messages.length) {
      const message = messages[contentIndex];
      const index = contentIndex;
      contentIndex += 1;
      if (
        message &&
        typeof message === "object" &&
        Object.prototype.hasOwnProperty.call(message, "content") &&
        message["content"] !== undefined
      ) {
        const before = messageBytes[index];
        message["content"] = omitContent(message["content"]);
        markTruncated();
        const after = jsonBytes(message);
        messageBytes[index] = after;
        messagesArrayBytes += after - before;
      }
      continue;
    }
    if (messages.length > 0) {
      const removed = messageBytes.shift() ?? 0;
      messages.shift();
      omittedMessages += 1;
      omittedDigits = String(omittedMessages).length;
      messagesArrayBytes -= removed + (messages.length > 0 ? 1 : 0);
      markTruncated();
      contentIndex = Math.max(0, contentIndex - 1);
      continue;
    }
    break;
  }

  const optionalFields = REQUEST_OPTION_FIELDS.filter(
    (field) =>
      (snapshot as unknown as Record<string, unknown>)[field] !== undefined
  );
  while (size() > REQUEST_SNAPSHOT_MAX_BYTES && optionalFields.length > 0) {
    let largestIndex = 0;
    let largestBytes = -1;
    for (let index = 0; index < optionalFields.length; index += 1) {
      const field = optionalFields[index];
      const value = (snapshot as unknown as Record<string, unknown>)[field];
      const bytes = Buffer.byteLength(JSON.stringify(value) ?? "", "utf8");
      if (bytes > largestBytes) {
        largestBytes = bytes;
        largestIndex = index;
      }
    }
    const [field] = optionalFields.splice(largestIndex, 1);
    delete (snapshot as unknown as Record<string, unknown>)[field];
    fieldBytes.delete(field);
    markTruncated();
  }
  while (
    size() > REQUEST_SNAPSHOT_MAX_BYTES &&
    snapshot.toolNames.length > 0
  ) {
    snapshot.toolNames.pop();
    fieldBytes.set("toolNames", jsonBytes(snapshot.toolNames));
    markTruncated();
  }
  if (size() > REQUEST_SNAPSHOT_MAX_BYTES && snapshot.system !== undefined) {
    delete snapshot.system;
    fieldBytes.delete("system");
    markTruncated();
  }

  if (requestState.truncated) snapshot.truncated = true;
  if (omittedMessages > 0) snapshot.omittedMessages = omittedMessages;

  return {
    turnId: input.turnId,
    step: input.step,
    stepId: input.stepId,
    agentId: input.agentId,
    sessionId: input.sessionId,
    header,
    request: snapshot,
  };
}
