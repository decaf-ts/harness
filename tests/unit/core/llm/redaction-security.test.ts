import "reflect-metadata";
import {
  collectLlmProviderContributions,
  llmProvider,
  type LlmProviderContribution,
} from "../../../../src/shared/llm/decorators";
import { LlmServiceError } from "../../../../src/shared/errors";
import {
  redactSensitiveText,
  redactUrl,
  scrubSensitivePatterns,
} from "../../../../src/backend/core/llm/redaction";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry";
import { describe, it, expect } from "vitest";

describe("AI-plane security fixes (SAA-3264)", () => {
  describe("F1: secret settings are never republished", () => {
    it("rejects a secret field that declares a default at decoration time", () => {
      expect(() =>
        llmProvider({
          id: "bad-secret",
          models: ["m"],
          settings: {
            fields: [
              {
                key: "apiKey",
                label: "API key",
                type: "secret",
                default: "sk-must-not-survive",
              },
            ],
          },
        })
      ).toThrow(LlmServiceError);
      expect(() =>
        llmProvider({
          id: "bad-secret-2",
          models: ["m"],
          settings: {
            fields: [
              {
                key: "apiKey",
                label: "API key",
                type: "secret",
                default: "sk-must-not-survive",
              },
            ],
          },
        })
      ).toThrow(/must not declare a default/);
    });

    it("strips default and placeholder from secret fields but keeps them for non-secrets", () => {
      class SafeProvider {}
      llmProvider({
        id: "safe-provider",
        models: ["safe-model"],
        settings: {
          fields: [
            {
              key: "apiKey",
              label: "API key",
              type: "secret",
              envVar: "SAFE_API_KEY",
              placeholder: "sk-placeholder-should-not-leak",
              description: "Provider credential",
            },
            {
              key: "region",
              label: "Region",
              type: "string",
              default: "us-east-1",
              placeholder: "region hint",
            },
          ],
        },
      })(SafeProvider);

      const [contribution] = collectLlmProviderContributions(SafeProvider);
      const secret = contribution.settings!.fields.find(
        (field) => field.key === "apiKey"
      )!;
      const plain = contribution.settings!.fields.find(
        (field) => field.key === "region"
      )!;

      expect(secret).not.toHaveProperty("default");
      expect(secret).not.toHaveProperty("placeholder");
      expect(secret).toMatchObject({
        key: "apiKey",
        type: "secret",
        envVar: "SAFE_API_KEY",
      });
      expect(plain.default).toBe("us-east-1");
      expect(plain.placeholder).toBe("region hint");
    });

    it("does not republish secret default/placeholder through the UI catalog", () => {
      class CatalogProvider {}
      llmProvider({
        id: "catalog-provider",
        models: ["catalog-model"],
        settings: {
          fields: [
            {
              key: "apiKey",
              label: "API key",
              type: "secret",
              placeholder: "sk-placeholder-should-not-leak",
            },
          ],
        },
      })(CatalogProvider);

      const [contribution] = collectLlmProviderContributions(CatalogProvider);
      const registry = new ContributionRegistry();
      registry.registerLlmProvider(contribution as LlmProviderContribution, {
        pluginId: "catalog-plugin",
      });

      const [published] = registry.catalog().llmProviders;
      const secret = published.settings!.fields.find(
        (field) => field.key === "apiKey"
      )!;

      expect(secret).not.toHaveProperty("default");
      expect(secret).not.toHaveProperty("placeholder");
      expect(JSON.stringify(registry.catalog())).not.toContain(
        "sk-placeholder-should-not-leak"
      );
    });
  });

  describe("F2: baseUrl redaction", () => {
    it("removes userinfo, query, and fragment from a URL", () => {
      expect(
        redactUrl("https://user:pass@api.example.com/v1?api_key=secret#frag")
      ).toBe("https://api.example.com/v1");
      expect(redactUrl("https://token@api.example.com/v1/chat?x=1")).toBe(
        "https://api.example.com/v1/chat"
      );
    });

    it("leaves a credential-free URL intact", () => {
      expect(redactUrl("https://api.example.com/v1")).toBe(
        "https://api.example.com/v1"
      );
    });

    it("returns non-URL and empty input unchanged", () => {
      expect(redactUrl("not a url")).toBe("not a url");
      expect(redactUrl("")).toBe("");
      expect(redactUrl(undefined as never)).toBeUndefined();
    });
  });

  describe("F3: raw error text scrubbing", () => {
    it("scrubs bearer tokens, provider keys, and api-key assignments", () => {
      const scrubbed = redactSensitiveText(
        "Authorization: Bearer abc.def.ghi api_key=super-secret sk-proj-abcdef123456"
      )!;

      expect(scrubbed).not.toContain("abc.def.ghi");
      expect(scrubbed).not.toContain("super-secret");
      expect(scrubbed).not.toContain("sk-proj-abcdef123456");
      expect(scrubbed).toContain("Bearer [redacted]");
    });

    it("scrubs URL userinfo and query data", () => {
      const scrubbed = redactSensitiveText(
        "failed calling https://user:pass@api.example.com/v1?token=secret#frag"
      )!;

      expect(scrubbed).not.toContain("user:pass");
      expect(scrubbed).not.toContain("token=secret");
      expect(scrubbed).not.toContain("#frag");
      expect(scrubbed).toContain("https://api.example.com/v1");
    });

    it("caps the persisted detail length", () => {
      const scrubbed = redactSensitiveText("x".repeat(400))!;

      expect(scrubbed).toHaveLength(300);
      expect(scrubbed.endsWith("...")).toBe(true);
    });

    it("returns undefined for non-string or empty input", () => {
      expect(redactSensitiveText(undefined)).toBeUndefined();
      expect(redactSensitiveText(42 as never)).toBeUndefined();
      expect(redactSensitiveText("   ")).toBeUndefined();
    });

    it("scrubSensitivePatterns scrubs patterns without clamping", () => {
      const input = `Authorization: Bearer abc.def.ghi api_key=super-secret sk-proj-abcdef123456 https://user:pass@api.example.com/v1?token=secret#frag  ${"x".repeat(500)}`;
      const scrubbed = scrubSensitivePatterns(input);

      expect(scrubbed).not.toContain("abc.def.ghi");
      expect(scrubbed).not.toContain("super-secret");
      expect(scrubbed).not.toContain("sk-proj-abcdef123456");
      expect(scrubbed).not.toContain("user:pass");
      expect(scrubbed).not.toContain("token=secret");
      expect(scrubbed).not.toContain("#frag");
      expect(scrubbed).toContain("Bearer [redacted]");
      expect(scrubbed).toContain("https://api.example.com/v1");
      expect(scrubbed).toContain("  ");
      expect(scrubbed.length).toBeGreaterThan(300);
    });

    it("scrubSensitivePatterns scrubs prefixed env-style and camelCase secret names", () => {
      const fakeEnvSecret = "not-a-real-secret-1234567890";
      const input = [
        `HARNESS__LLM__API_KEY=${fakeEnvSecret}`,
        "client_secret: client-secret-value",
        "access_token=access-token-value",
        "refresh_token: refresh-token-value",
        "authToken=auth-token-value",
        "apiKey=api-key-value",
        '{"client_secret":"json-secret-value"}',
        "maxTokens: 42",
        "max_tokens=7",
      ].join(" ");
      const scrubbed = scrubSensitivePatterns(input);

      for (const forbidden of [
        fakeEnvSecret,
        "client-secret-value",
        "access-token-value",
        "refresh-token-value",
        "auth-token-value",
        "api-key-value",
        "json-secret-value",
      ]) {
        expect(scrubbed).not.toContain(forbidden);
      }
      expect(scrubbed).toContain("maxTokens: 42");
      expect(scrubbed).toContain("max_tokens=7");
    });
  });
});
