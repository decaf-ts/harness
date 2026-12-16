import "reflect-metadata";
import { service } from "@decaf-ts/core";
import {
  BaseLlmService,
  DeepSeekHttpClient,
  resolveLlmConfig,
  type LlmClient,
  type LlmProvider,
  type LlmServiceConfig,
} from "./LlmService";
import { llmProvider } from "../../shared/llm/decorators";

export const OPENAI_PROVIDER_ID = "openai";
export const OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1";
export const OPENAI_DEFAULT_MODEL = "gpt-5-mini";
export const OPENAI_MODELS = ["gpt-5-mini", "gpt-5"] as const;

@llmProvider({
  id: OPENAI_PROVIDER_ID,
  label: "OpenAI",
  models: [...OPENAI_MODELS],
  defaultModel: OPENAI_DEFAULT_MODEL,
  baseUrl: OPENAI_DEFAULT_BASE_URL,
  order: 100,
  settings: {
    fields: [
      {
        key: "baseUrl",
        label: "Base URL",
        type: "string",
        default: OPENAI_DEFAULT_BASE_URL,
        placeholder: OPENAI_DEFAULT_BASE_URL,
      },
      {
        key: "apiKey",
        label: "API key",
        type: "secret",
        required: true,
        envVar: "OPENAI_API_KEY",
      },
      {
        key: "model",
        label: "Model",
        type: "select",
        default: OPENAI_DEFAULT_MODEL,
        options: OPENAI_MODELS.map((model) => ({ value: model, label: model })),
      },
    ],
  },
})
@service("harness-llm-openai")
export class OpenAiLlmService extends BaseLlmService {
  protected readonly providerId: LlmProvider = OPENAI_PROVIDER_ID;

  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const resolved = resolveLlmConfig(OPENAI_PROVIDER_ID, explicit);
    return {
      ...resolved,
      provider: OPENAI_PROVIDER_ID,
      baseUrl: resolved.baseUrl || OPENAI_DEFAULT_BASE_URL,
      model: resolved.model || OPENAI_DEFAULT_MODEL,
    };
  }

  protected createClient(config: LlmServiceConfig): LlmClient {
    return new DeepSeekHttpClient(config);
  }
}
