/**
 * @module harness-providers/backend/llm/replay
 * @description The signed reasoning of an answer: what is kept with it, and when it goes back.
 * @summary Anthropic signs its thinking, Gemini signs thoughts and tool calls, and OpenAI
 * Responses returns encrypted reasoning items. Each is provider metadata of one part of the
 * answer. It is kept, in order, with the assistant message and goes back only to the same
 * provider, protocol and model. The message stays the authority for text and tool calls.
 */
import { createHash } from "node:crypto";
import type { ProviderProtocol } from "../../shared/models/CustomProvider";

/** Provider metadata of one part, by vendor namespace. */
export type PartMetadata = Record<string, Record<string, unknown>>;

/** One part of an answer, in the order the provider sent it. */
export interface ReplayPart {
  type: "text" | "reasoning" | "tool-call";
  text?: string;
  toolCallId?: string;
  meta?: PartMetadata;
}

/** The opaque value kept with an assistant message. */
export interface ProviderReplay {
  providerId: string;
  format: ProviderProtocol;
  model: string;
  /** Digest of the request the answer was made from; Anthropic only. */
  prefix?: string;
  parts: ReplayPart[];
}

/** Protocol whose signatures are bound to everything that came before them. */
export const PREFIX_BOUND_PROTOCOL: ProviderProtocol = "anthropic-messages";

/**
 * @description Add the metadata of a stream part to what the part already has
 * @param {PartMetadata | undefined} held - metadata read before.
 * @param {PartMetadata | undefined} next - metadata of this stream part.
 * @return {PartMetadata | undefined} both, the later value of a key winning; a `null` never
 * replaces a value.
 * @function mergeMetadata
 * @category Providers
 */
export function mergeMetadata(
  held: PartMetadata | undefined,
  next: PartMetadata | undefined
): PartMetadata | undefined {
  if (!next) return held;
  const merged: PartMetadata = { ...held };
  for (const [vendor, values] of Object.entries(next)) {
    const kept = Object.entries(values).filter(([, value]) => value !== null && value !== undefined);
    if (kept.length) merged[vendor] = { ...merged[vendor], ...Object.fromEntries(kept) };
  }
  return Object.keys(merged).length ? merged : undefined;
}

/**
 * @description The parts worth keeping of a finished answer
 * @summary Nothing is kept when no part has metadata. OpenAI Responses runs without server
 * storage, so a reasoning item without its encrypted content cannot be sent back, and neither
 * can the ids of the parts that go with it.
 * @param {ProviderProtocol} format - the protocol of the answer.
 * @param {ReplayPart[]} parts - the parts, in order.
 * @return {ReplayPart[] | undefined} the parts, or nothing to keep.
 * @function partsToKeep
 * @category Providers
 */
export function partsToKeep(
  format: ProviderProtocol,
  parts: ReplayPart[]
): ReplayPart[] | undefined {
  if (!parts.some((part) => part.meta)) return undefined;
  if (format !== "openai-responses") return parts;
  // one item has a part for each summary, and only one of them carries the content
  const reasoning = parts.filter((part) => part.type === "reasoning").map((part) => part.meta?.["openai"]);
  const sealed = new Set(
    reasoning.filter((meta) => meta?.["reasoningEncryptedContent"]).map((meta) => meta?.["itemId"])
  );
  return reasoning.every((meta) => sealed.has(meta?.["itemId"])) ? parts : undefined;
}

/**
 * @description Digest of a request prefix, extended by one more piece of it
 * @param {string} previous - the digest so far; empty to start.
 * @param {unknown} value - the next piece, as it is sent.
 * @return {string} the new digest.
 * @function chainDigest
 * @category Providers
 */
export function chainDigest(previous: string, value: unknown): string {
  return createHash("sha256").update(previous).update("\0").update(JSON.stringify(value) ?? "").digest("hex");
}

/**
 * @description The stored parts of a message, when they may be sent with this request
 * @summary They must come from the same provider, protocol and model, and still say what the
 * message says: its text and its tool calls.
 * @param {unknown} stored - the value kept with the message.
 * @param {Object} route - the provider, protocol and model of this request.
 * @param {string} text - the text of the message.
 * @param {string[]} callIds - the tool call ids of the message.
 * @return {ProviderReplay | undefined} the stored value, or nothing when it must be dropped.
 * @function usableReplay
 * @category Providers
 */
export function usableReplay(
  stored: unknown,
  route: { providerId: string; format: ProviderProtocol; model: string },
  text: string,
  callIds: string[]
): ProviderReplay | undefined {
  const replay = stored as ProviderReplay | undefined;
  if (
    !replay ||
    replay.providerId !== route.providerId ||
    replay.format !== route.format ||
    replay.model !== route.model ||
    !Array.isArray(replay.parts)
  ) {
    return undefined;
  }
  const kept = replay.parts.map((part) => (part.type === "text" ? part.text ?? "" : "")).join("");
  const calls = replay.parts.filter((part) => part.type === "tool-call").map((part) => part.toolCallId);
  const same = kept === text && calls.length === callIds.length && callIds.every((id) => calls.includes(id));
  return same ? replay : undefined;
}
