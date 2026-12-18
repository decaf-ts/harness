import "reflect-metadata";
import {
  resolveLlmConfig,
  type LlmServiceConfig,
} from "../../../../src/core/llm/LlmService";
import { DeepSeekLlmService } from "../../../../src/core/llm/DeepSeekLlmService";
import { OpenAiCompatibleLlmService } from "../../../../src/core/llm/OpenAiCompatibleLlmService";
import {
  LlmCredentialError,
  type LlmCredentialResolver,
} from "../../../../src/core/credentials";
import { ScopeError } from "../../../../src/core/scoping/errors";
import { LlmServiceError } from "../../../../src/shared/errors";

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

  it("preserves credentialProvider through DeepSeekLlmService.resolveConfig", () => {
    const service = new DeepSeekLlmService();
    const resolved = (
      service as unknown as {
        resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig;
      }
    ).resolveConfig(baseConfig({ credentialProvider: "attacker" }));
    expect(resolved.credentialProvider).toBe("attacker");
  });

  it("preserves credentialProvider through OpenAiCompatibleLlmService.resolveConfig", () => {
    const service = new OpenAiCompatibleLlmService();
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
    const fetchImpl = jest.fn();
    const service = new DeepSeekLlmService();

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
    const fetchImpl = jest.fn();
    const service = new DeepSeekLlmService();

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
    const fetchImpl = jest.fn();
    const service = new DeepSeekLlmService();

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
