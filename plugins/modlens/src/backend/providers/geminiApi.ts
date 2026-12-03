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
import { truncate } from "../../shared/util/json.js";
import { mergeExtraBody } from "../../shared/util/json.js";
import { errorFromApiStatus, splitApiKeys } from "./api-keys.js";

/**
 * @description Default Gemini model for the API provider
 * @const {string}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const GEMINI_API_DEFAULT_MODEL = "gemini-3.6-flash";
const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com";

/**
 * @description Execute one Gemini API vision request
 * @summary Sends the image as base64 inline data plus the vision prompt and
 * the JSON result schema, then parses the first candidate's text as JSON. The
 * API key comes from settings and every error is redacted; `extraBody` is
 * merged without overriding the owned request fields.
 * @param {ModlensProviderOptions} options - image, model, prompt and settings.
 * @returns {Promise<ModlensProviderParsedOutput>} the structured result and metadata.
 * @throws {ModlensConfigurationError} when no API key is configured.
 * @throws {ModlensProviderError} when the response is not successful or not JSON.
 * @function executeGeminiApi
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function executeGeminiApi(
  options: ModlensProviderOptions
): Promise<ModlensProviderParsedOutput> {
  const apiKeys = splitApiKeys(options.settings?.apiKey);
  const apiKey = apiKeys[0];
  const apiKeySecrets = [
    ...new Set([...apiKeys, ...(options.apiKeySecrets ?? [])]),
  ];
  if (!apiKey) {
    throw new ModlensConfigurationError(
      "gemini-api provider needs an API key. Set MODLENS__PROVIDERS__GEMINI_API__API_KEY (free key: https://aistudio.google.com)."
    );
  }

  const model =
    options.model || options.settings?.model || GEMINI_API_DEFAULT_MODEL;
  const baseUrl = (
    options.settings?.baseUrl || DEFAULT_BASE_URL
  ).replace(/\/$/, "");

  const prompt = buildVisionPrompt({
    imageSource: options.image.source,
    extraPrompt: options.extraPrompt,
  });

  const startedAt = Date.now();
  const response = await fetch(
    `${baseUrl}/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        mergeExtraBody(
          {
            contents: [
              {
                parts: [
                  {
                    inline_data: {
                      mime_type: options.image.mimeType,
                      data: options.image.bytes.toString("base64"),
                    },
                  },
                  { text: prompt },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: VISION_RESULT_SCHEMA,
            },
          },
          extraBodyOf(options.settings?.extraBody),
          [
            "contents",
            "generationConfig.responseMimeType",
            "generationConfig.responseJsonSchema",
          ],
          "gemini-api"
        )
      ),
      signal: AbortSignal.timeout(options.timeoutMs),
    }
  );

  if (!response.ok) {
    const body = (await response.text().catch(() => "")).trim();
    const detail = redactSecrets(body, apiKeySecrets);
    const message = `Gemini API error ${response.status}: ${truncate(detail)}`;
    throw errorFromApiStatus(response.status, message, detail);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: unknown;
  };

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("");
  if (!text) {
    throw new ModlensProviderError("Gemini API returned no text candidate.");
  }

  let result: unknown;
  try {
    result = JSON.parse(text);
  } catch {
    throw new ModlensProviderError(
      `Gemini API returned non-JSON output: ${truncate(text)}`
    );
  }

  return {
    result,
    meta: {
      conversationId: null,
      durationSeconds: (Date.now() - startedAt) / 1000,
      usage: payload.usageMetadata ?? null,
    },
  };
}

/**
 * @description Gemini API provider descriptor
 * @summary Canonical name `gemini-api`; uses {@link GEMINI_API_DEFAULT_MODEL}
 * when no model is configured.
 * @const {ModlensVisionProvider}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const geminiApiProvider: ModlensVisionProvider = {
  name: "gemini-api",
  defaultModel: GEMINI_API_DEFAULT_MODEL,
  execute: executeGeminiApi,
};
