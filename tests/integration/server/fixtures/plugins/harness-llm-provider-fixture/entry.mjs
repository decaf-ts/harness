/**
 * v2 plugin fixture with no `bundles`: the loader scans this entry module for
 * `@llmProvider`-decorated classes and registers the contribution with both
 * the LlmSelector and the server contribution catalog.
 *
 * The decorator and base classes resolve from the built ESM tree by relative
 * path because this fixture package's own `package.json` has no dependency on
 * `@decaf-ts/harness` (package self-reference does not resolve here).
 */
import { llmProvider } from "../../../../../../lib/esm/shared/llm/decorators.js";
import {
  BaseLlmService,
  ChatCompletionsClient,
  resolveLlmConfig,
} from "../../../../../../lib/esm/backend/core/llm/LlmService.js";

export const FIXTURE_PROVIDER_ID = "fixture-contributed";

export class FixtureContributedLlmService extends BaseLlmService {
  providerId = FIXTURE_PROVIDER_ID;

  resolveConfig(explicit) {
    const resolved = resolveLlmConfig(FIXTURE_PROVIDER_ID, explicit);
    return {
      ...resolved,
      provider: FIXTURE_PROVIDER_ID,
      baseUrl: resolved.baseUrl || "https://fixture.example/v1",
      model: resolved.model || "fixture-mini",
    };
  }

  createClient(config) {
    return new ChatCompletionsClient(config);
  }
}

llmProvider({
  id: FIXTURE_PROVIDER_ID,
  label: "Fixture Contributed",
  models: ["fixture-mini", "fixture-large"],
  defaultModel: "fixture-mini",
  baseUrl: "https://fixture.example/v1",
  order: 55,
  settings: {
    fields: [
      {
        key: "apiKey",
        label: "API key",
        type: "secret",
        required: true,
        envVar: "FIXTURE_LLM_API_KEY",
      },
      {
        key: "model",
        label: "Model",
        type: "select",
        default: "fixture-mini",
        options: [
          { value: "fixture-mini", label: "Fixture Mini" },
          { value: "fixture-large", label: "Fixture Large" },
        ],
      },
    ],
  },
})(FixtureContributedLlmService);

export { FixtureContributedLlmService as default };
