import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  OPEN_SKY_DEFAULT_MODELS,
  OPEN_SKY_PROVIDER_ENV,
  OPEN_SKY_PROVIDERS,
  credentialState,
  isLiveConnection,
  isLoopback,
  isPrivateHost,
  normalizeBaseUrl,
  providerDescriptors,
  providerName,
  recognizeProviderKey,
  redactProviderSecrets,
  takeProviderEnvironment,
} from "../../src/shared/providers.js";

describe("OpenSky provider descriptors and key recognition", () => {
  it("recognizes provider key formats and ambiguous sk- keys", () => {
    expect(recognizeProviderKey("sk-proj-123456")).toEqual({ service: "OpenAI" });
    expect(recognizeProviderKey("  sk-svcacct-abc  ")).toEqual({ service: "OpenAI" });
    expect(recognizeProviderKey("sk-admin-abc")).toEqual({ service: "OpenAI" });
    expect(recognizeProviderKey("AIzaSyABCDEF")).toEqual({ service: "Google" });
    expect(recognizeProviderKey("AQ.abcdef")).toEqual({ service: "Google" });
    expect(recognizeProviderKey("sk-or-v1-abcdef")).toEqual({
      service: "OpenRouter",
    });
    expect(recognizeProviderKey("vck_abcdefgh")).toEqual({ service: "Vercel" });
    expect(recognizeProviderKey("sk-tr-v1-abcdef")).toEqual({
      service: "TrustedRouter",
    });
    expect(recognizeProviderKey("sk-123456789")).toEqual({
      ask: ["OpenAI", "DeepSeek"],
    });
    expect(recognizeProviderKey("sk-123")).toEqual({ unknown: false });
    expect(recognizeProviderKey("abcdefghij")).toEqual({ unknown: true });
    expect(recognizeProviderKey("abc")).toEqual({ unknown: false });
  });

  it("maps model connections to provider names and live flags", () => {
    expect(OPEN_SKY_PROVIDERS.map((provider) => provider.id)).toEqual([
      "openai",
      "google",
      "openrouter",
      "vercel",
      "deepseek",
      "trustedrouter",
    ]);
    expect(providerName("openai")).toBe("OpenAI");
    expect(providerName("routerlive")).toBe("OpenRouter");
    expect(providerName("vercel")).toBe("Vercel");
    expect(providerName("unknown-connection")).toBe("unknown-connection");
    for (const connection of ["api", "gemini", "routerlive", "minicpm"]) {
      expect(isLiveConnection(connection), connection).toBe(true);
    }
    for (const connection of ["openai", "vercel", "deepseek", "custom"]) {
      expect(isLiveConnection(connection), connection).toBe(false);
    }
  });

  it("exposes descriptor metadata without secrets", () => {
    const descriptors = providerDescriptors();
    expect(descriptors).toHaveLength(6);
    const openai = descriptors.find((provider) => provider.id === "openai")!;
    expect(openai).toMatchObject({
      id: "openai",
      name: "OpenAI",
      keyPage: "api",
      defaultModel: OPEN_SKY_DEFAULT_MODELS.openai,
      requiresKey: true,
    });
    expect(openai.defaultModel).toBe("gpt-6.1-terra");
    expect(openai.models).toEqual(
      expect.arrayContaining([
        {
          id: "gpt-6.1-terra",
          name: "GPT-6.1 Terra",
          live: false,
          connection: "openai",
        },
        {
          id: "gpt-realtime-2.1",
          name: "GPT Realtime 2.1",
          live: true,
          connection: "api",
        },
      ])
    );
    const google = descriptors.find((provider) => provider.id === "google")!;
    expect(google.requiresKey).toBe(false);
    expect(google.keyPage).toBe("gemini");
    expect(google.defaultModel).toBe("gemini-4-neon");
    expect(google.models?.some((model) => model.live)).toBe(true);
    const deepseek = descriptors.find((provider) => provider.id === "deepseek")!;
    expect(deepseek).toMatchObject({
      keyPage: "deepseek",
      defaultModel: "deepseek-flash",
      requiresKey: true,
    });
    const serialized = JSON.stringify(descriptors);
    expect(serialized).not.toMatch(/keyPattern|Secret|apiKey|sk-/);
  });
});

describe("OpenSky gateway URL policy", () => {
  it("normalizes https and loopback/private http base URLs", () => {
    expect(normalizeBaseUrl("https://gateway.example.com/v1/")).toBe(
      "https://gateway.example.com/v1"
    );
    expect(normalizeBaseUrl("  https://gateway.example.com/v1  ")).toBe(
      "https://gateway.example.com/v1"
    );
    expect(normalizeBaseUrl("https://gateway.example.com/v1/chat/completions")).toBe(
      "https://gateway.example.com/v1"
    );
    expect(normalizeBaseUrl("https://gateway.example.com/chat/completions")).toBe(
      "https://gateway.example.com"
    );
    expect(normalizeBaseUrl("http://localhost:11434/v1")).toBe(
      "http://localhost:11434/v1"
    );
    expect(normalizeBaseUrl("http://127.0.0.1:1234")).toBe(
      "http://127.0.0.1:1234"
    );
    expect(normalizeBaseUrl("http://[::1]:8080/v1")).toBe("http://[::1]:8080/v1");
    expect(normalizeBaseUrl("http://10.1.2.3:8080/v1")).toBe(
      "http://10.1.2.3:8080/v1"
    );
    expect(normalizeBaseUrl("http://172.16.0.5/v1")).toBe(
      "http://172.16.0.5/v1"
    );
    expect(normalizeBaseUrl("http://192.168.1.20/v1")).toBe(
      "http://192.168.1.20/v1"
    );
    expect(normalizeBaseUrl("http://[fd00::1]/v1")).toBe("http://[fd00::1]/v1");
    expect(normalizeBaseUrl("http://[fe80::1]/v1")).toBe("http://[fe80::1]/v1");
    expect(normalizeBaseUrl("http://printer.local/v1")).toBe(
      "http://printer.local/v1"
    );
  });

  it("rejects plain http, credentials, queries, sections and repeated paths", () => {
    expect(() => normalizeBaseUrl("http://example.com/v1")).toThrow(
      /Use an address that starts with https:\/\//
    );
    expect(() => normalizeBaseUrl("http://172.15.0.1/v1")).toThrow(
      /Use an address that starts with https:\/\//
    );
    expect(() => normalizeBaseUrl("http://172.32.0.1/v1")).toThrow(
      /Use an address that starts with https:\/\//
    );
    expect(() => normalizeBaseUrl("https://user:pass@example.com/v1")).toThrow(
      /without credentials, a query or a fragment/
    );
    expect(() => normalizeBaseUrl("https://example.com/v1?x=1")).toThrow(
      /without credentials, a query or a fragment/
    );
    expect(() => normalizeBaseUrl("https://example.com/v1#frag")).toThrow(
      /without credentials, a query or a fragment/
    );
    expect(() => normalizeBaseUrl("https:\u005c\u005cexample.com")).toThrow(
      /without credentials, a query or a fragment/
    );
    expect(() => normalizeBaseUrl("ftp://example.com/v1")).toThrow(
      /without credentials, a query or a fragment/
    );
    expect(() => normalizeBaseUrl("not a url")).toThrow(
      /without credentials, a query or a fragment/
    );
    expect(() =>
      normalizeBaseUrl("https://example.com/v1/chat/completions/chat/completions")
    ).toThrow(/repeated \/chat\/completions/);
  });

  it("identifies loopback and private hosts", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(isLoopback(host), host).toBe(true);
    }
    for (const host of ["example.com", "::1", "127.0.0.2"]) {
      expect(isLoopback(host), host).toBe(false);
    }
    for (const host of [
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "[fc00::1]",
      "[fd12::1]",
      "[fe80::1]",
      "[febf::1]",
      "device.local",
    ]) {
      expect(isPrivateHost(host), host).toBe(true);
    }
    for (const host of [
      "8.8.8.8",
      "172.15.0.1",
      "172.32.0.1",
      "example.com",
      "[fe00::1]",
      "[fec0::1]",
      "device.local.example.com",
    ]) {
      expect(isPrivateHost(host), host).toBe(false);
    }
  });
});

describe("OpenSky provider secret handling", () => {
  it("redacts provider keys and bearer headers", () => {
    expect(redactProviderSecrets("key sk-abcdefghi123 end")).toBe(
      "key [redacted] end"
    );
    expect(redactProviderSecrets("vck_abcdefghij")).toBe("[redacted]");
    expect(redactProviderSecrets("AIzaSyABCDEFG123")).toBe("[redacted]");
    expect(redactProviderSecrets("AQ.Ab8RN6_abc-def")).toBe("[redacted]");
    expect(
      redactProviderSecrets("Authorization: Bearer abc.def-123")
    ).toBe("Authorization: Bearer [redacted]");
    expect(redactProviderSecrets("hello world")).toBe("hello world");
    expect(redactProviderSecrets("sk-abc")).toBe("sk-abc");
  });

  it("strips provider credentials and base/model overrides from the environment", () => {
    expect(OPEN_SKY_PROVIDER_ENV.openai).toBe("OPENAI_API_KEY");
    expect(OPEN_SKY_PROVIDER_ENV.google).toBe("GEMINI_API_KEY");
    const env: Record<string, string | undefined> = {
      OPENAI_API_KEY: "sk-1",
      GEMINI_API_KEY: "g-1",
      OPENSKY_CUSTOM_BASE_URL: "http://localhost:1/v1",
      OPENSKY_MODEL: "model-x",
      CUSTOM_API_KEY: "custom-secret",
      openai_api_key: "lowercase-secret",
      GITHUB_TOKEN: "ghp-secret",
      SERVICE_TOKEN: "token-value",
      MY_SECRET: "secret-value",
      other_secret: "lowercase-value",
      FOO: "bar",
    };
    const settings = takeProviderEnvironment(env);
    expect(settings).toEqual({
      OPENAI_API_KEY: "sk-1",
      GEMINI_API_KEY: "g-1",
      OPENSKY_CUSTOM_BASE_URL: "http://localhost:1/v1",
      OPENSKY_MODEL: "model-x",
    });
    expect(env).toEqual({ FOO: "bar" });
  });

  it("reports credential state per connection from saved config and env", () => {
    const state = credentialState(
      { openaiSecret: "saved", secret: "generic" },
      { OPENAI_API_KEY: "sk-1", GEMINI_API_KEY: "g-1" }
    );
    expect(state.openai).toEqual({ saved: true, env: "OPENAI_API_KEY" });
    expect(state.api).toEqual({ saved: true, env: "OPENAI_API_KEY" });
    expect(state.google).toEqual({ saved: true, env: "GEMINI_API_KEY" });
    expect(state.deepseek).toEqual({ saved: true, env: null });
    expect(state.custom).toEqual({ saved: true, env: null });
    expect(Object.keys(state).sort()).toEqual(
      Object.keys(OPEN_SKY_DEFAULT_MODELS).sort()
    );
    const empty = credentialState({}, {});
    expect(empty.openai).toEqual({ saved: false, env: null });
    expect(empty.deepseek).toEqual({ saved: false, env: null });
  });
});
