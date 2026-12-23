import type {
  ModlensProviderOptions,
  ModlensProviderParsedOutput,
  ModlensVisionProvider,
} from "../../shared/contracts";
import { extraBodyOf } from "../../shared/config";
import {
  ModlensConfigurationError,
  ModlensProviderError,
} from "../../shared/errors";
import {
  buildVisionPrompt,
  JSON_TEMPLATE_INSTRUCTION,
} from "../../shared/prompt";
import { redactSecrets } from "../../shared/redact";
import {
  missingSchemaFields,
  normalizeVisionResult,
  visionResponseFormat,
} from "../../shared/schema";
import {
  extractJson,
  mergeExtraBody,
  tail,
  truncate,
} from "../../shared/util/json";
import { errorFromApiStatus, splitApiKeys } from "./api-keys";

function derivedSchemaSent(options: ModlensProviderOptions): boolean {
  return (
    Boolean(options.settings?.structuredOutput) &&
    options.settings?.extraBody?.response_format === undefined
  );
}

function requestShapeAdvice(options: ModlensProviderOptions): string {
  if (options.settings?.extraBody?.response_format !== undefined) {
    return "The response_format in extraBody replaces the derived schema. Check it against the contract or drop it.";
  }
  if (!derivedSchemaSent(options)) {
    return "The gateway was never asked to enforce the shape. Set MODLENS__PROVIDERS__OPENAI__STRUCTURED_OUTPUT=true to ask it.";
  }
  return "The gateway was asked to enforce the shape and answered with this anyway. Retry, or switch to gemini-api / anthropic.";
}

function unusableOutputAdvice(
  finishReason: string | undefined,
  options: ModlensProviderOptions,
  whenFinished: string
): string {
  if (finishReason === "length") {
    return "The answer was cut off (finish_reason=length), so this is a length limit rather than a shape problem. Raise it through extraBody, e.g. max_tokens.";
  }
  if (finishReason !== undefined && finishReason !== "stop") {
    return `The gateway ended the answer with finish_reason=${finishReason}, so it may be incomplete for a reason of its own.`;
  }
  return `${whenFinished} ${requestShapeAdvice(options)}`;
}

function stringOrAbsent(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function toDataUrl(image: {
  bytes: { toString(encoding: "base64"): string };
  mimeType: string;
}): string {
  return `data:${image.mimeType};base64,${image.bytes.toString("base64")}`;
}

/**
 * @description Execute one OpenAI-compatible vision request
 * @summary Requires a base URL, API key and model (there is no default
 * endpoint). Sends the image as a data URL plus the vision prompt, asks for a
 * structured `response_format` when enabled, extracts JSON from the answer,
 * normalizes it and checks the schema. Failures explain whether the gateway
 * was asked to enforce the shape and whether the answer was cut off.
 * @param {ModlensProviderOptions} options - image, model, prompt and settings.
 * @returns {Promise<ModlensProviderParsedOutput>} the normalized result and metadata.
 * @throws {ModlensConfigurationError} when base URL, key or model is missing.
 * @throws {ModlensProviderError} when the response is not successful, not JSON or does not match the schema.
 * @function executeOpenaiCompat
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function executeOpenaiCompat(
  options: ModlensProviderOptions
): Promise<ModlensProviderParsedOutput> {
  const apiKeys = splitApiKeys(options.settings?.apiKey);
  const apiKey = apiKeys[0];
  const apiKeySecrets = [
    ...new Set([...apiKeys, ...(options.apiKeySecrets ?? [])]),
  ];
  const baseUrl = options.settings?.baseUrl?.replace(/\/$/, "");
  const model = options.model || options.settings?.model;

  if (!apiKey || !baseUrl || !model) {
    throw new ModlensConfigurationError(
      "openai provider needs baseUrl, apiKey and model: set MODLENS__PROVIDERS__OPENAI__BASE_URL, MODLENS__PROVIDERS__OPENAI__API_KEY and MODLENS__PROVIDERS__OPENAI__MODEL. There is no default endpoint."
    );
  }

  const prompt = `${buildVisionPrompt({
    imageSource: options.image.source,
    extraPrompt: options.extraPrompt,
  })}

${JSON_TEMPLATE_INSTRUCTION}`;

  const startedAt = Date.now();
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(
      mergeExtraBody(
        {
          model,
          stream: false,
          ...(derivedSchemaSent(options)
            ? { response_format: visionResponseFormat() }
            : {}),
          messages: [
            {
              role: "user",
              content: [
                { type: "image_url", image_url: { url: toDataUrl(options.image) } },
                { type: "text", text: prompt },
              ],
            },
          ],
        },
        extraBodyOf(options.settings?.extraBody),
        ["model", "messages", "stream"],
        "openai"
      )
    ),
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  const quote = (shown: string): string =>
    truncate(redactSecrets(shown, [...apiKeySecrets, baseUrl]));

  if (!response.ok) {
    const body = (await response.text().catch(() => "")).trim();
    const detail = redactSecrets(body, [...apiKeySecrets, baseUrl]);
    const message = `OpenAI-compatible API error ${response.status}: ${truncate(detail)}`;
    throw errorFromApiStatus(response.status, message, detail);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    usage?: unknown;
  };

  const text = payload.choices?.[0]?.message?.content;
  if (!text) {
    throw new ModlensProviderError(
      "OpenAI-compatible API returned no message content."
    );
  }

  const finishReason = stringOrAbsent(payload.choices?.[0]?.finish_reason);
  const rawResult = extractJson(text);
  if (rawResult === null) {
    throw new ModlensProviderError(
      `OpenAI-compatible API returned non-JSON output. ${unusableOutputAdvice(
        finishReason,
        options,
        "The answer ended normally but no complete JSON object could be read from it."
      )} Output ended with: ${tail(
        redactSecrets(text, [...apiKeySecrets, baseUrl])
      )}`
    );
  }

  const result = normalizeVisionResult(rawResult);
  const missing = missingSchemaFields(result);
  if (missing.length > 0) {
    throw new ModlensProviderError(
      `OpenAI-compatible API returned JSON that does not match the vision schema (wrong or missing: ${missing.join(", ")}). ${unusableOutputAdvice(
        finishReason,
        options,
        "The answer ended normally and parsed, but not into the contract."
      )} Got: ${quote(text)}`
    );
  }

  return {
    result,
    meta: {
      conversationId: null,
      durationSeconds: (Date.now() - startedAt) / 1000,
      usage: payload.usage ?? null,
    },
  };
}

/**
 * @description OpenAI-compatible provider descriptor
 * @summary Canonical name `openai`; has no default model, so the caller must
 * configure one.
 * @const {ModlensVisionProvider}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const openaiCompatProvider: ModlensVisionProvider = {
  name: "openai",
  defaultModel: "",
  execute: executeOpenaiCompat,
};
