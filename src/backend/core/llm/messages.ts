import { REASONING_EFFORTS } from "../../../shared/llm/models";
import type { LlmMessage, LlmRole } from "../../../shared/session/models";
import { compact, ownEntry } from "./helpers";
import type { LlmRequest, LlmServiceConfig, LlmToolCall } from "./interfaces";

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        !!block && typeof block === "object"
    )
    .filter((block) => block.type === undefined || block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

function isImageContentBlock(
  block: unknown
): block is { type: "image_url"; image_url: { url: string } } {
  if (!block || typeof block !== "object") return false;
  const record = block as Record<string, any>;
  return (
    record.type === "image_url" &&
    !!record.image_url &&
    typeof record.image_url === "object" &&
    typeof record.image_url.url === "string" &&
    record.image_url.url.length > 0
  );
}

function unresolvedAttachmentText(block: Record<string, any>): string | undefined {
  if (block.type !== "image" && block.type !== "file") return undefined;
  const attachment = block.attachment;
  if (!attachment || typeof attachment !== "object") return undefined;
  const filename =
    typeof attachment.filename === "string" && attachment.filename.length > 0
      ? attachment.filename
      : "attachment";
  const contentType =
    typeof attachment.contentType === "string" && attachment.contentType.length > 0
      ? attachment.contentType
      : "application/octet-stream";
  const size = typeof attachment.size === "number" ? attachment.size : 0;
  const digest =
    typeof attachment.sha256 === "string" ? attachment.sha256.slice(0, 8) : "";
  if (block.type === "image") {
    return `[image ${JSON.stringify(filename)} (${contentType}, ${size} bytes, sha256:${digest}) was not attached to this request; its contents are not available.]`;
  }
  return `[File ${JSON.stringify(filename)} (${contentType}, ${size} bytes, sha256:${digest}) was uploaded, but its contents cannot be read in this message. Report that limitation to the user if its contents are needed; do not claim to have read it.]`;
}

/**
 * Content sent for one non-assistant message: the joined text, or the ordered
 * text and image parts when a user message carries an image. A durable
 * attachment block that reached a serializer unresolved becomes a text
 * placeholder so an attachment is never dropped silently.
 */
function messageContent(content: unknown): string | Array<Record<string, unknown>> {
  if (!Array.isArray(content) || !content.some(isImageContentBlock)) {
    if (!Array.isArray(content)) return contentToText(content);
    const hasUnresolved = content.some(
      (block) => !!block && typeof block === "object" && unresolvedAttachmentText(block as Record<string, any>) !== undefined
    );
    if (!hasUnresolved) return contentToText(content);
  }
  const parts: Array<Record<string, unknown>> = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const record = block as Record<string, any>;
    if (isImageContentBlock(record)) {
      parts.push({ type: "image_url", image_url: { url: record.image_url.url } });
      continue;
    }
    if (record.type === undefined || record.type === "text") {
      const text = typeof record.text === "string" ? record.text : "";
      if (text.length > 0) parts.push({ type: "text", text });
      continue;
    }
    const placeholder = unresolvedAttachmentText(record);
    if (placeholder) parts.push({ type: "text", text: placeholder });
  }
  return parts.length > 0 ? parts : "";
}

function collectToolCalls(
  message: LlmMessage
): Array<{ id: string; name: string; arguments: string }> {
  const fromProperty = (message as Record<string, any>).toolCalls as
    | LlmToolCall[]
    | undefined;
  if (Array.isArray(fromProperty) && fromProperty.length > 0) {
    return fromProperty.map((call) => ({
      id: call.id,
      name: call.name,
      arguments: call.arguments,
    }));
  }
  const content = message.content;
  if (!Array.isArray(content)) return [];
  return content
    .filter(
      (block): block is Record<string, any> =>
        !!block && typeof block === "object" && block.type === "tool-call"
    )
    .map((block) => ({
      id: String(block.id ?? ""),
      name: String(block.name ?? ""),
      arguments:
        typeof block.arguments === "string"
          ? block.arguments
          : JSON.stringify(block.arguments ?? {}),
    }));
}

function serializeMessage(
  message: LlmMessage,
  includeReasoningContent: boolean
): Record<string, unknown> {
  const raw = message as Record<string, any>;
  const role = message.role as LlmRole;
  const text = contentToText(message.content);
  const toolCalls = collectToolCalls(message);
  const toolCallId = raw.toolCallId ?? raw.tool_call_id;
  const reasoning =
    typeof raw.reasoningContent === "string"
      ? raw.reasoningContent
      : typeof raw.reasoning_content === "string"
        ? raw.reasoning_content
        : undefined;

  if (role === "tool") {
    return compact({
      role,
      content: text,
      name: raw.name,
      tool_call_id: toolCallId,
    });
  }

  if (role === "assistant") {
    return compact({
      role,
      content: text.length > 0 ? text : toolCalls.length > 0 ? "" : text,
      name: raw.name,
      prefix: raw.prefix === true ? true : undefined,
      reasoning_content:
        includeReasoningContent && reasoning ? reasoning : undefined,
      tool_calls:
        toolCalls.length > 0
          ? toolCalls.map((call) => ({
              id: call.id,
              type: "function",
              function: { name: call.name, arguments: call.arguments },
            }))
          : undefined,
    });
  }

  return compact({
    role,
    content: messageContent(message.content),
    name: raw.name,
    prefix: raw.prefix === true ? true : undefined,
  });
}

/**
 * @description Build the OpenAI-compatible JSON body for a request
 * @summary For a {@link LlmFimRequest} it emits the FIM body (`prompt`,
 * `suffix`, `max_tokens`, `stream`, `stream_options`, `temperature`, `stop`)
 * and ignores the chat fields. Otherwise it prepends `system` as a `system`
 * message, serializes each {@link LlmMessage} (tool messages keep
 * `tool_call_id`; assistant messages keep tool calls and, when requested,
 * `reasoning_content`; a user message carrying `image_url` blocks becomes the
 * ordered text and image parts; `prefix` is forwarded for every non-tool role;
 * an assistant message with no text and no tool call is left out, as strict
 * providers refuse it), maps `tools`/`toolChoice`, and forwards sampling, stop,
 * and logprob options.
 * When the provider's models declare their own levels (`config.modelSettings`), `effort` is
 * sent only if the requested model has that level: as the parameters the level maps to, or
 * else as `reasoning_effort`. A provider without such levels sends `reasoning_effort` only
 * when it is in {@link REASONING_EFFORTS}. `"off"` is never sent as `reasoning_effort`.
 * `max_tokens` is the model's declared maximum, or the caller's value when it is smaller or
 * the model declares none. `service_tier: "priority"` is added only when
 * `request.fastMode` is true. `extra` is spread last and can override any generated field.
 * Undefined fields are dropped from the returned object.
 * @param {LlmServiceConfig} config - the resolved provider configuration.
 * @param {LlmRequest} request - the caller request.
 * @returns {Record<string, unknown>} the JSON-serializable wire body; no
 * network call is made and this function does not throw.
 * @function buildOpenAiRequestBody
 * @category Llm
 */
export function buildOpenAiRequestBody(
  config: LlmServiceConfig,
  request: LlmRequest
): Record<string, unknown> {
  const model = request.model ?? config.model;
  const settings = ownEntry(config.modelSettings, model);
  const limit = (asked: number | undefined): number | undefined =>
    asked !== undefined && settings?.maxTokens !== undefined
      ? Math.min(asked, settings.maxTokens)
      : asked ?? settings?.maxTokens;

  if (request.fim) {
    return compact({
      model,
      prompt: request.fim.prompt,
      suffix: request.fim.suffix,
      max_tokens: limit(request.fim.maxTokens ?? request.maxTokens),
      stream: true,
      stream_options: { include_usage: true },
      temperature: request.temperature,
      stop: request.stop,
    });
  }

  const messages: Record<string, unknown>[] = [];
  if (request.system) {
    messages.push({ role: "system", content: request.system });
  }
  for (const message of request.messages ?? []) {
    // An answer stopped or cut while the model was thinking: strict providers refuse it empty.
    if (
      message.role === "assistant" &&
      !contentToText(message.content).trim() &&
      collectToolCalls(message).length === 0
    ) {
      continue;
    }
    messages.push(
      serializeMessage(message, request.includeReasoningContent === true)
    );
  }

  const effort = request.reasoning?.effort;
  const ownLevels = Object.values(config.modelSettings ?? {}).some(
    (entry) => entry.efforts?.length
  );
  const takes =
    !!effort &&
    (ownLevels
      ? !!settings?.efforts?.includes(effort)
      : !!REASONING_EFFORTS[config.provider]);
  const parameters = takes
    ? ownEntry(settings?.reasoningParameters, effort)
    : undefined;
  return compact({
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    tools: request.tools?.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    })),
    tool_choice: request.toolChoice,
    temperature: request.temperature,
    top_p: request.topP,
    response_format:
      request.responseFormat === "json" ? { type: "json_object" } : undefined,
    seed: request.seed,
    frequency_penalty: request.frequencyPenalty,
    presence_penalty: request.presencePenalty,
    max_tokens: limit(request.maxTokens),
    stop: request.stop,
    logprobs: request.logprobs,
    top_logprobs: request.logprobs ? request.topLogprobs : undefined,
    prefix: request.prefix === true ? true : undefined,
    reasoning_effort:
      takes && !parameters && effort !== "off" ? effort : undefined,
    service_tier: request.fastMode === true ? "priority" : undefined,
    ...(parameters ?? {}),
    ...(request.extra ?? {}),
  });
}
