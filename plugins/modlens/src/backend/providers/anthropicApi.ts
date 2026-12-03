import type {
  ModlensProviderOptions,
  ModlensProviderParsedOutput,
  ModlensVisionProvider,
} from "../../shared/contracts.js";
import { extraBodyOf } from "../../shared/config.js";
import {
  ModlensConfigurationError,
  ModlensProviderError,
} from "../../shared/errors.js";
import { buildVisionPrompt } from "../../shared/prompt.js";
import { redactSecrets } from "../../shared/redact.js";
import { VISION_RESULT_SCHEMA } from "../../shared/schema.js";
import { mergeExtraBody, truncate } from "../../shared/util/json.js";
import { errorFromApiStatus, splitApiKeys } from "./api-keys.js";

/**
 * @description Default Anthropic model for the API provider
 * @const {string}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const ANTHROPIC_DEFAULT_MODEL = "claude-haiku-4-5-20251001";
const DEFAULT_BASE_URL = "https://api.anthropic.com";
const TOOL_NAME = "report_vision_evidence";

/**
 * @description Execute one Anthropic API vision request
 * @summary Sends the image as a base64 image block plus the vision prompt, and
 * forces a single `report_vision_evidence` tool call whose input schema is the
 * vision contract. The tool input becomes the parsed result. The API key comes
 * from settings and every error is redacted.
 * @param {ModlensProviderOptions} options - image, model, prompt and settings.
 * @returns {Promise<ModlensProviderParsedOutput>} the structured result and metadata.
 * @throws {ModlensConfigurationError} when no API key is configured.
 * @throws {ModlensProviderError} when the response is not successful or has no tool-use block.
 * @function executeAnthropicApi
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function executeAnthropicApi(
  options: ModlensProviderOptions
): Promise<ModlensProviderParsedOutput> {
  const apiKeys = splitApiKeys(options.settings?.apiKey);
  const apiKey = apiKeys[0];
  const apiKeySecrets = [
    ...new Set([...apiKeys, ...(options.apiKeySecrets ?? [])]),
  ];
  if (!apiKey) {
    throw new ModlensConfigurationError(
      "anthropic provider needs an API key. Set MODLENS__PROVIDERS__ANTHROPIC__API_KEY."
    );
  }

  const model =
    options.model || options.settings?.model || ANTHROPIC_DEFAULT_MODEL;
  const baseUrl = (
    options.settings?.baseUrl || DEFAULT_BASE_URL
  ).replace(/\/$/, "");

  const prompt = `${buildVisionPrompt({
    imageSource: options.image.source,
    extraPrompt: options.extraPrompt,
  })}

Report your findings by calling the ${TOOL_NAME} tool.`;

  const startedAt = Date.now();
  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(
      mergeExtraBody(
        {
          model,
          max_tokens: 4096,
          tools: [
            {
              name: TOOL_NAME,
              description:
                "Report the structured visual evidence extracted from the image.",
              input_schema: VISION_RESULT_SCHEMA,
            },
          ],
          tool_choice: { type: "tool", name: TOOL_NAME },
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: options.image.mimeType,
                    data: options.image.bytes.toString("base64"),
                  },
                },
                { type: "text", text: prompt },
              ],
            },
          ],
        },
        extraBodyOf(options.settings?.extraBody),
        ["model", "messages", "tools", "tool_choice", "stream"],
        "anthropic"
      )
    ),
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  if (!response.ok) {
    const body = (await response.text().catch(() => "")).trim();
    const detail = redactSecrets(body, apiKeySecrets);
    const message = `Anthropic API error ${response.status}: ${truncate(detail)}`;
    throw errorFromApiStatus(response.status, message, detail);
  }

  const payload = (await response.json()) as {
    content?: Array<{ type: string; input?: unknown }>;
    usage?: unknown;
  };

  const toolUse = payload.content?.find((block) => block.type === "tool_use");
  if (!toolUse?.input) {
    throw new ModlensProviderError(
      "Anthropic API returned no tool_use block."
    );
  }

  return {
    result: toolUse.input,
    meta: {
      conversationId: null,
      durationSeconds: (Date.now() - startedAt) / 1000,
      usage: payload.usage ?? null,
    },
  };
}

/**
 * @description Anthropic API provider descriptor
 * @summary Canonical name `anthropic`; uses {@link ANTHROPIC_DEFAULT_MODEL}
 * when no model is configured.
 * @const {ModlensVisionProvider}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const anthropicApiProvider: ModlensVisionProvider = {
  name: "anthropic",
  defaultModel: ANTHROPIC_DEFAULT_MODEL,
  execute: executeAnthropicApi,
};
