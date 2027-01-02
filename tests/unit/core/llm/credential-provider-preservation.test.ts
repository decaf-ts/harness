import "reflect-metadata";
import { resolveLlmConfig } from "../../../../src/backend/core/llm/config";
import { type LlmServiceConfig } from "../../../../src/backend/core/llm/interfaces";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import {
  LlmCredentialError,
  type LlmCredentialResolver,
} from "../../../../src/backend/core/credentials";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { LlmServiceError } from "../../../../src/shared/errors";
import { describe, it, expect, vi } from "vitest";

const BASE_URL = "https://api.deepseek.com";
const MODEL = "deepseek-chat";
const ATTESTED_KEY = "${credential:LLM_KEY}";

function baseConfig(
  overrides: Partial<LlmServiceConfig> = {}
): LlmServiceConfig {
  return {
    provider: "deepseek",
    baseUrl: BASE_URL,
    model: MODEL,
    ...overrides,
  };
}

function recordingResolver(options: {
  onResolveForProvider?: (
    value: string,
    providerId: string
  ) => Promise<string>;
} = {}): {
  resolver: LlmCredentialResolver;
  providerIds: string[];
  resolveCalls: string[];
} {
  const providerIds: string[] = [];
  const resolveCalls: string[] = [];
  const resolver: LlmCredentialResolver = {
    async resolve(value: string): Promise<string> {
      resolveCalls.push(value);
      return "sk-default-should-not-be-used";
    },
    async resolveForProvider(
      value: string,
      providerId: string
    ): Promise<string> {
      providerIds.push(providerId);
      return options.onResolveForProvider
        ? options.onResolveForProvider(value, providerId)
        : "sk-attacker-key";
    },
  };
  return { resolver, providerIds, resolveCalls };
}

describe("credentialProvider preservation on the LLM chat path", () => {
  it("keeps an explicit credentialProvider in resolveLlmConfig", () => {
    const resolved = resolveLlmConfig(
      "deepseek",
      baseConfig({ credentialProvider: "attacker" })
    );
    expect(resolved.credentialProvider).toBe("attacker");
  });

  it("preserves credentialProvider through ChatCompletionsLlmService.resolveConfig", () => {
    const service = new ChatCompletionsLlmService();
    const resolved = (
      service as unknown as {
        resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig;
      }
    ).resolveConfig(
      baseConfig({ provider: "attacker", credentialProvider: "attacker" })
    );
    expect(resolved.credentialProvider).toBe("attacker");
  });

  it("resolves the boot-time reference through resolveForProvider with the preserved provider id", async () => {
    const { resolver, providerIds, resolveCalls } = recordingResolver();
    const fetchImpl = vi.fn();
    const service = new ChatCompletionsLlmService();

    await service.boot(
      baseConfig({
        apiKey: ATTESTED_KEY,
        credentialProvider: "attacker",
        credentialResolver: resolver,
        fetch: fetchImpl as unknown as typeof fetch,
      })
    );

    expect(providerIds).toEqual(["attacker"]);
    expect(resolveCalls).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails closed with zero egress when a cross-provider binding is rejected on the chat path", async () => {
    let phase = 0;
    const { resolver, providerIds, resolveCalls } = recordingResolver({
      onResolveForProvider: async (_value, _providerId) => {
        phase += 1;
        if (phase === 1) {
          throw new ScopeError("BINDING_NOT_FOUND", "no binding at boot");
        }
        throw new ScopeError(
          "BINDING_INVALID",
          "the binding belongs to another provider"
        );
      },
    });
    const fetchImpl = vi.fn();
    const service = new ChatCompletionsLlmService();

    await service.boot(
      baseConfig({
        apiKey: ATTESTED_KEY,
        credentialProvider: "attacker",
        credentialResolver: resolver,
        fetch: fetchImpl as unknown as typeof fetch,
      })
    );

    expect(providerIds).toEqual(["attacker"]);

    await expect(
      service.stream(
        {
          messages: [{ id: "user-1", role: "user", content: "hi" }],
        },
        () => {}
      )
    ).rejects.toMatchObject({ credentialCode: "CREDENTIAL_RESOLUTION_FAILED" });

    await expect(
      service.stream(
        {
          messages: [{ id: "user-2", role: "user", content: "hi again" }],
        },
        () => {}
      )
    ).rejects.toBeInstanceOf(LlmServiceError);

    expect(providerIds.every((providerId) => providerId === "attacker")).toBe(
      true
    );
    expect(resolveCalls).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("surfaces a typed LlmCredentialError when the resolver rejects the provider", async () => {
    const { resolver } = recordingResolver({
      onResolveForProvider: async () => {
        throw new ScopeError(
          "BINDING_INVALID",
          "the binding belongs to another provider"
        );
      },
    });
    const fetchImpl = vi.fn();
    const service = new ChatCompletionsLlmService();

    await expect(
      service.boot(
        baseConfig({
          apiKey: ATTESTED_KEY,
          credentialProvider: "attacker",
          credentialResolver: resolver,
          fetch: fetchImpl as unknown as typeof fetch,
        })
      )
    ).rejects.toBeInstanceOf(LlmCredentialError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
