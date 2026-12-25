/**
 * @module harness-providers/backend/llm/prompt
 * @description A harness chat request as the call options of an AI SDK language model.
 */
import type {
  LanguageModelV4CallOptions,
  LanguageModelV4Message,
  LanguageModelV4Prompt,
} from "@ai-sdk/provider";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import type { ProviderProtocol } from "../../shared/models/CustomProvider";
import {
  chainDigest,
  PREFIX_BOUND_PROTOCOL,
  usableReplay,
  type PartMetadata,
} from "./replay";

/** The provider, protocol and model a request goes to. */
export interface ProviderRoute {
  providerId: string;
  format: ProviderProtocol;
  model: string;
}

type Message = NonNullable<LlmRequest["messages"]>[number];
type AssistantPart = Extract<LanguageModelV4Message, { role: "assistant" }>["content"][number];
type UserPart = Extract<LanguageModelV4Message, { role: "user" }>["content"][number];

interface Call {
  id: string;
  name: string;
  arguments: string;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => !!block && typeof block === "object" && (block.type ?? "text") === "text")
    .map((block) => block.text ?? "")
    .join("");
}

/**
 * An image block as the SDK file part every protocol serializes to its own image shape.
 * A `data:` URL becomes inline base64 bytes; an HTTP(S) URL is passed as a URL.
 */
function imageFilePart(block: Record<string, any>): UserPart | null {
  const image = block.image_url;
  const url = image && typeof image === "object" ? image.url : block.url;
  if (typeof url !== "string" || url.length === 0) return null;
  const inline = /^data:([^;,]+);base64,(.*)$/su.exec(url);
  if (inline) {
    return {
      type: "file",
      mediaType: inline[1]!,
      data: { type: "data", data: inline[2]! },
    };
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return {
        type: "file",
        mediaType:
          typeof block.mediaType === "string" && block.mediaType.length > 0
            ? block.mediaType
            : "image/png",
        data: { type: "url", url: parsed },
      };
    }
  } catch {
    // not a URL: ignored below
  }
  return null;
}

/** A durable attachment block that reached the serializer unresolved becomes text, never silence. */
function unresolvedAttachmentPart(block: Record<string, any>): UserPart | null {
  if (block.type !== "image" && block.type !== "file") return null;
  const attachment = block.attachment;
  if (!attachment || typeof attachment !== "object") return null;
  const filename =
    typeof attachment.filename === "string" && attachment.filename.length > 0
      ? attachment.filename
      : "attachment";
  const contentType =
    typeof attachment.contentType === "string" &&
    attachment.contentType.length > 0
      ? attachment.contentType
      : "application/octet-stream";
  const size = typeof attachment.size === "number" ? attachment.size : 0;
  const digest =
    typeof attachment.sha256 === "string" ? attachment.sha256.slice(0, 8) : "";
  const text =
    block.type === "image"
      ? `[image ${JSON.stringify(filename)} (${contentType}, ${size} bytes, sha256:${digest}) was not attached to this request; its contents are not available.]`
      : `[File ${JSON.stringify(filename)} (${contentType}, ${size} bytes, sha256:${digest}) was uploaded, but its contents cannot be read in this message. Report that limitation to the user if its contents are needed; do not claim to have read it.]`;
  return { type: "text", text };
}

/** Ordered text and image parts of one user message. */
function userParts(content: unknown): UserPart[] {
  if (typeof content === "string") return content ? [{ type: "text", text: content }] : [];
  if (!Array.isArray(content)) return [];
  const parts: UserPart[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const record = block as Record<string, any>;
    if (record.type === undefined || record.type === "text") {
      const text = typeof record.text === "string" ? record.text : "";
      if (text) parts.push({ type: "text", text });
      continue;
    }
    if (record.type === "image_url") {
      const part = imageFilePart(record);
      if (part) parts.push(part);
      continue;
    }
    const unresolved = unresolvedAttachmentPart(record);
    if (unresolved) parts.push(unresolved);
  }
  return parts;
}

function callsOf(message: Message): Call[] {
  if (Array.isArray(message["toolCalls"]) && message["toolCalls"].length) return message["toolCalls"];
  if (!Array.isArray(message.content)) return [];
  return (message.content as any[])
    .filter((block) => block?.type === "tool-call")
    .map((block) => ({
      id: String(block.id ?? ""),
      name: String(block.name ?? ""),
      arguments:
        typeof block.arguments === "string" ? block.arguments : JSON.stringify(block.arguments ?? {}),
    }));
}

/** The arguments as an object; a model that wrote broken JSON is replayed with none. */
function inputOf(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // replayed as no arguments
  }
  return {};
}

const options = (meta: PartMetadata | undefined): { providerOptions?: any } =>
  meta ? { providerOptions: meta } : {};

/**
 * @description The tools and tool choice of a request, in the words of the SDK
 * @param {LlmRequest} request - the harness request.
 * @return {Object} `tools` and `toolChoice`, each absent when the request has none.
 * @function toolOptions
 * @category Providers
 */
export function toolOptions(
  request: LlmRequest
): Pick<LanguageModelV4CallOptions, "tools" | "toolChoice"> {
  const choice = request.toolChoice;
  return {
    ...(request.tools?.length
      ? {
          tools: request.tools.map((tool) => ({
            type: "function" as const,
            name: tool.name,
            description: tool.description,
            inputSchema: tool.parameters,
          })),
        }
      : {}),
    ...(choice && request.tools?.length
      ? {
          toolChoice:
            typeof choice === "string"
              ? { type: choice }
              : { type: "tool" as const, toolName: choice.function.name },
        }
      : {}),
  };
}

/**
 * The tool call ids of one request as Anthropic takes them: letters, digits, `_` and `-`, each
 * used once. Another provider may have written `functions.ping:0`, also in two turns. A result
 * takes the id its call was given last. The same history gives the same ids.
 */
function anthropicIds(): { call(id: string): string; result(id: string): string } {
  const used = new Set<string>();
  const given = new Map<string, string>();
  return {
    call: (id) => {
      const clean = /^[a-zA-Z0-9_-]+$/.test(id) ? id : id.replace(/[^a-zA-Z0-9_-]/g, "_") || "call";
      let wire = clean;
      for (let n = 2; used.has(wire); n += 1) wire = `${clean}_${n}`;
      used.add(wire);
      given.set(id, wire);
      return wire;
    },
    result: (id) => given.get(id) ?? id,
  };
}

/**
 * @description Build the prompt of one request
 * @summary The system messages of the history that name no source are one system prompt, each
 * text once: the loop writes one per turn, and a protocol may take them only at the start. A
 * sourced one, such as the latest reminder, stays in its place as user text. An assistant
 * message takes its stored parts back only for the route that made them (see
 * {@link usableReplay}); otherwise it is its text and tool calls, without reasoning. For
 * Anthropic, signed thinking also needs the request before it to be what it was: compaction
 * and pruning change it, and then the thinking is left out. With thinking by budget, Anthropic
 * requires the answer whose tool results are being sent to start with its thinking, so that
 * one keeps it. Anthropic also gets valid, unique tool call ids (see `anthropicIds`).
 * A user message is sent as ordered text and image parts: an `image_url` data URL
 * becomes an SDK file part of its media type, and a durable attachment block that
 * reached here unresolved becomes a text placeholder instead of being dropped.
 * @param {LlmRequest} request - the harness request.
 * @param {ProviderRoute} route - where it goes.
 * @param {boolean} [budgetThinking] - the request turns Anthropic thinking on with a budget.
 * @return {Object} the `prompt`, and the digest of the whole request for Anthropic.
 * @function buildPrompt
 * @category Providers
 */
export function buildPrompt(
  request: LlmRequest,
  route: ProviderRoute,
  budgetThinking = false
): { prompt: LanguageModelV4Prompt; prefix?: string } {
  const messages = request.messages ?? [];
  const isSystem = (message: Message): boolean => message.role === "system" && !message["source"];
  const system = [
    ...new Set(
      [request.system ?? "", ...messages.filter(isSystem).map((m) => textOf(m.content))].filter(Boolean)
    ),
  ].join("\n\n");
  const bound = route.format === PREFIX_BOUND_PROTOCOL;
  let digest = bound ? chainDigest("", [system, request.tools ?? []]) : "";
  const prompt: LanguageModelV4Prompt = system ? [{ role: "system", content: system }] : [];
  const names = new Map<string, string>();
  const ids = bound ? anthropicIds() : undefined;
  const push = (message: LanguageModelV4Message): void => {
    const last = prompt[prompt.length - 1];
    if (message.role === "tool" && last?.role === "tool") last.content.push(...message.content);
    else prompt.push(message);
    if (bound) digest = chainDigest(digest, message);
  };

  const rest = messages.filter((message) => !isSystem(message));
  let last = rest.length - 1;
  while (last >= 0 && rest[last].role === "tool") last -= 1;
  const open = budgetThinking && last < rest.length - 1 ? rest[last] : undefined;

  for (const message of rest) {
    const text = textOf(message.content);
    if (message.role === "tool") {
      const toolCallId = String(message["toolCallId"] ?? message["tool_call_id"] ?? "");
      push({
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: ids?.result(toolCallId) ?? toolCallId,
            toolName: String(message["name"] ?? names.get(toolCallId) ?? "tool"),
            output: { type: "text", value: text },
          },
        ],
      });
      continue;
    }
    if (message.role !== "assistant") {
      const parts = userParts(message.content);
      if (parts.length) push({ role: "user", content: parts });
      continue;
    }
    const calls = callsOf(message);
    for (const call of calls) names.set(call.id, call.name);
    const callPart = (call: Call, meta?: PartMetadata): AssistantPart => ({
      type: "tool-call",
      toolCallId: ids?.call(call.id) ?? call.id,
      toolName: call.name,
      input: inputOf(call.arguments),
      ...options(meta),
    });
    const replay = usableReplay(message["providerReplay"], route, text, calls.map((c) => c.id));
    let content: AssistantPart[];
    if (replay) {
      const thinking = !bound || message === open || replay.prefix === digest;
      content = replay.parts.flatMap((part): AssistantPart[] => {
        if (part.type === "tool-call") {
          const call = calls.find((c) => c.id === part.toolCallId) as Call;
          return [callPart(call, part.meta)];
        }
        if (part.type === "reasoning" && !thinking) return [];
        return [{ type: part.type, text: part.text ?? "", ...options(part.meta) }];
      });
    } else {
      content = [
        ...(text ? [{ type: "text" as const, text }] : []),
        ...calls.map((call) => callPart(call)),
      ];
    }
    if (content.length) push({ role: "assistant", content });
  }
  return { prompt, ...(bound ? { prefix: digest } : {}) };
}
