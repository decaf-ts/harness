/**
 * Verification tests for SAA-2785 (Phase 6.9 UI-09) — pure settings helpers.
 *
 * Scope: `settings.support.ts` provider/model projection, the account summary,
 * the secret redaction pass used before values reach Angular signals, and the
 * defensive read helpers. This imports the client module directly; Jest
 * excludes `src/frontend/src/app/**` from coverage but still executes pure logic
 * without loading the Angular runtime or the DOM.
 */
import {
  LLM_MODEL_CATALOG,
  type LlmProviderDescriptor,
} from "@decaf-ts/harness/shared";
import {
  SECRET_MASK,
  buildAccountSummary,
  collectModelOptions,
  findModelOption,
  isSecretKey,
  providerList,
  providerSecretFields,
  readBoolean,
  readNestedString,
  readString,
  redactSettings,
} from "./settings.support";

const DEEPSEEK_FALLBACK_MODELS = LLM_MODEL_CATALOG.map((model) => model.id);

function openai(overrides: Partial<LlmProviderDescriptor> = {}): LlmProviderDescriptor {
  return {
    id: "openai",
    label: "OpenAI",
    models: ["gpt-4o", "gpt-4o-mini"],
    defaultModel: "gpt-4o",
    order: 10,
    baseUrl: "https://api.openai.com/v1",
    ...overrides,
  };
}

describe("providerList", () => {
  it("returns the DeepSeek fallback when no providers are declared", () => {
    const list = providerList([]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: "deepseek",
      label: "DeepSeek",
      models: DEEPSEEK_FALLBACK_MODELS,
    });
  });

  it("merges the DeepSeek fallback with declared providers sorted by order", () => {
    const list = providerList([openai()]);
    expect(list.map((provider) => provider.id)).toEqual(["deepseek", "openai"]);
    expect(list[0].models).toEqual(DEEPSEEK_FALLBACK_MODELS);
    expect(list[1].models).toEqual(["gpt-4o", "gpt-4o-mini"]);
  });

  it("honours an earlier provider order by placing it before DeepSeek", () => {
    const list = providerList([openai({ order: -1 })]);
    expect(list.map((provider) => provider.id)).toEqual(["openai", "deepseek"]);
  });

  it("does not prepend the fallback when a declared provider already covers DeepSeek", () => {
    const covering = openai({ models: ["deepseek-flash", "gpt-4o"] });
    const list = providerList([covering]);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("openai");
  });

  it("drops providers with no declared models", () => {
    const empty = openai({ id: "empty", models: [] });
    const list = providerList([empty, openai()]);
    expect(list.map((provider) => provider.id)).toEqual(["deepseek", "openai"]);
  });
});

describe("collectModelOptions", () => {
  it("returns stable unique ids with provider labels", () => {
    const providers = [openai()];
    const options = collectModelOptions(providers);
    const ids = options.map((option) => option.id);
    expect(ids).toEqual([
      "deepseek-flash",
      "deepseek-v4-pro",
      "gpt-4o",
      "gpt-4o-mini",
    ]);
    expect(new Set(ids).size).toBe(ids.length);

    const byId = new Map(options.map((option) => [option.id, option]));
    expect(byId.get("deepseek-flash")).toMatchObject({
      name: "DeepSeek-V4.1-Flash",
      provider: "deepseek",
      providerLabel: "DeepSeek",
    });
    expect(byId.get("gpt-4o")).toMatchObject({
      provider: "openai",
      providerLabel: "OpenAI",
    });
  });

  it("dedupes a model declared by more than one provider", () => {
    const first = openai({ id: "alpha", label: "Alpha", models: ["shared", "a-only"], order: 1 });
    const second = openai({ id: "beta", label: "Beta", models: ["shared", "b-only"], order: 2 });
    const options = collectModelOptions([first, second]);
    const shared = options.filter((option) => option.id === "shared");
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({ provider: "alpha", providerLabel: "Alpha" });
    expect(new Set(options.map((option) => option.id)).size).toBe(options.length);
  });

  it("includes a current model that is not declared exactly once", () => {
    const providers = [openai()];
    const options = collectModelOptions(providers, "custom-model-x");
    const matches = options.filter((option) => option.id === "custom-model-x");
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      provider: "custom",
      providerLabel: "Custom",
    });

    // Re-collecting with the same custom model must not duplicate it.
    const again = collectModelOptions(providers, "custom-model-x");
    expect(again.filter((option) => option.id === "custom-model-x")).toHaveLength(1);
  });

  it("does not duplicate a current model that is already declared", () => {
    const options = collectModelOptions([openai()], "gpt-4o");
    expect(options.filter((option) => option.id === "gpt-4o")).toHaveLength(1);
  });
});

describe("findModelOption", () => {
  it("resolves a declared current model to its provider descriptor", () => {
    expect(findModelOption([openai()], "gpt-4o")).toMatchObject({
      id: "gpt-4o",
      provider: "openai",
      providerLabel: "OpenAI",
    });
  });

  it("resolves an undeclared current model as a custom option", () => {
    expect(findModelOption([openai()], "mystery-model")).toMatchObject({
      id: "mystery-model",
      provider: "custom",
      providerLabel: "Custom",
    });
  });

  it("returns undefined for a nullish model", () => {
    expect(findModelOption([openai()], null)).toBeUndefined();
    expect(findModelOption([openai()], undefined)).toBeUndefined();
    expect(findModelOption([openai()], "")).toBeUndefined();
  });
});

describe("buildAccountSummary", () => {
  it("returns the matching provider label and base URL", () => {
    const summary = buildAccountSummary([openai()], "gpt-4o");
    expect(summary).toEqual({
      providerId: "openai",
      providerLabel: "OpenAI",
      baseUrl: "https://api.openai.com/v1",
    });
  });

  it("falls back to the first provider when no model is selected", () => {
    const summary = buildAccountSummary([openai()], undefined);
    expect(summary.providerId).toBe("deepseek");
    expect(summary.providerLabel).toBe("DeepSeek");
    expect(summary.baseUrl).toBe("");
  });

  it("reports a custom provider without a base URL for an undeclared model", () => {
    const summary = buildAccountSummary([openai()], "mystery-model");
    expect(summary).toEqual({
      providerId: "custom",
      providerLabel: "Custom",
      baseUrl: "",
    });
  });
});

describe("providerSecretFields", () => {
  it("keeps only the secret-typed provider settings", () => {
    const provider = openai({
      settings: {
        fields: [
          { key: "baseUrl", label: "Base URL", type: "string" },
          { key: "apiKey", label: "API key", type: "secret", envVar: "OPENAI_API_KEY" },
          { key: "token", label: "Token", type: "secret" },
        ],
      },
    });
    expect(providerSecretFields(provider).map((field) => field.key)).toEqual([
      "apiKey",
      "token",
    ]);
    expect(providerSecretFields(null)).toEqual([]);
    expect(providerSecretFields(undefined)).toEqual([]);
  });
});

describe("redactSettings", () => {
  const SECRETS = {
    apiKey: "sk-LEAK-TOP-1",
    token: "tok-LEAK-TOP-2",
    password: "pw-LEAK-TOP-3",
    secret: "secret-LEAK-TOP-4",
    credential: "cred-LEAK-TOP-5",
    private_key: "pk-LEAK-TOP-6",
    accessKey: "ak-LEAK-TOP-7",
  };

  it("uses a fixed mask", () => {
    expect(SECRET_MASK).toBe("••••••••");
  });

  it("preserves non-secret nesting while removing secret keys at any depth", () => {
    const { values } = redactSettings({
      model: "deepseek-chat",
      ...SECRETS,
      llm: {
        provider: "openai",
        model: "gpt-4o",
        apiKey: "sk-LEAK-NESTED-8",
        nested: { password: "pw-LEAK-NESTED-9", temperature: 0.2 },
      },
    });

    expect(values.model).toBe("deepseek-chat");
    expect(values).not.toHaveProperty("apiKey");
    expect(values).not.toHaveProperty("token");
    expect(values).not.toHaveProperty("password");
    expect(values).not.toHaveProperty("secret");
    expect(values).not.toHaveProperty("credential");
    expect(values).not.toHaveProperty("private_key");
    expect(values).not.toHaveProperty("accessKey");

    const llm = values.llm as Record<string, unknown>;
    expect(llm.provider).toBe("openai");
    expect(llm.model).toBe("gpt-4o");
    expect(llm).not.toHaveProperty("apiKey");
    const nested = llm.nested as Record<string, unknown>;
    expect(nested.temperature).toBe(0.2);
    expect(nested).not.toHaveProperty("password");
  });

  it("never lets a secret value survive anywhere in the returned values", () => {
    const { values } = redactSettings({
      ...SECRETS,
      llm: {
        provider: "openai",
        apiKey: "sk-LEAK-NESTED-8",
        nested: { password: "pw-LEAK-NESTED-9" },
      },
    });
    const serialized = JSON.stringify(values);
    for (const secret of [
      ...Object.values(SECRETS),
      "sk-LEAK-NESTED-8",
      "pw-LEAK-NESTED-9",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("reports secret locations as dotted paths only", () => {
    const { secrets } = redactSettings({
      apiKey: "a",
      llm: { apiKey: "b", nested: { password: "c" } },
      token: "d",
    });
    expect(secrets.map((entry) => entry.path)).toEqual([
      "apiKey",
      "llm.apiKey",
      "llm.nested.password",
      "token",
    ]);
    for (const entry of secrets) {
      expect(entry.path).toMatch(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/);
      expect(entry.path).not.toContain(SECRET_MASK);
    }
    // Only the path is recorded — never the value.
    expect(secrets).toEqual([
      { path: "apiKey" },
      { path: "llm.apiKey" },
      { path: "llm.nested.password" },
      { path: "token" },
    ]);
  });

  it("redacts secret keys nested inside arrays too", () => {
    const { values, secrets } = redactSettings({
      providers: [
        { id: "openai", apiKey: "sk-LEAK-ARRAY-1" },
        { id: "azure", nested: [{ credential: "cred-LEAK-ARRAY-2" }] },
      ],
      token: "tok-LEAK-ARRAY-3",
    });

    const providers = values.providers as Array<Record<string, unknown>>;
    expect(providers).toHaveLength(2);
    expect(providers[0]).toEqual({ id: "openai" });
    const nested = (providers[1].nested as Array<Record<string, unknown>>)[0];
    expect(nested).toEqual({});

    const serialized = JSON.stringify(values);
    for (const secret of [
      "sk-LEAK-ARRAY-1",
      "cred-LEAK-ARRAY-2",
      "tok-LEAK-ARRAY-3",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(secrets.map((entry) => entry.path)).toEqual([
      "providers[].apiKey",
      "providers[].nested[].credential",
      "token",
    ]);
  });

  it("redacts camelCase secret keys and reports their dotted paths only", () => {
    const { values, secrets } = redactSettings({
      model: "deepseek-chat",
      sshKey: "-----BEGIN OPENSSH PRIVATE KEY-----SENTINEL",
      nested: {
        seedPhrase: "SENTINEL-SEED",
        pinCode: "SENTINEL-PIN",
        label: "safe",
      },
    });

    expect(values.model).toBe("deepseek-chat");
    expect(values).not.toHaveProperty("sshKey");
    const nested = values.nested as Record<string, unknown>;
    expect(nested.label).toBe("safe");
    expect(nested).not.toHaveProperty("seedPhrase");
    expect(nested).not.toHaveProperty("pinCode");
    const serialized = JSON.stringify(values);
    for (const secret of [
      "-----BEGIN OPENSSH PRIVATE KEY-----SENTINEL",
      "SENTINEL-SEED",
      "SENTINEL-PIN",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(secrets).toEqual([
      { path: "sshKey" },
      { path: "nested.seedPhrase" },
      { path: "nested.pinCode" },
    ]);
  });

  it("treats an empty or nullish document as empty values", () => {
    expect(redactSettings(null)).toEqual({ values: {}, secrets: [] });
    expect(redactSettings(undefined)).toEqual({ values: {}, secrets: [] });
    expect(redactSettings({})).toEqual({ values: {}, secrets: [] });
  });
});

describe("isSecretKey", () => {
  it("matches the documented secret markers case-insensitively", () => {
    for (const key of [
      "apiKey",
      "API_KEY",
      "ApiKey",
      "token",
      "TOKEN",
      "password",
      "passwd",
      "secret",
      "clientSecret",
      "credential",
      "private_key",
      "privateKey",
      "accessKey",
      "ACCESS_KEY",
      "llm.apiKey",
      "llm_api_key",
    ]) {
      expect(isSecretKey(key)).toBe(true);
    }
  });

  it("matches camelCase and embedded secret key segments", () => {
    for (const key of [
      "sshKey",
      "pinCode",
      "seedPhrase",
      "encryptionKey",
      "signingKey",
    ]) {
      expect(isSecretKey(key)).toBe(true);
    }
  });

  it("leaves ordinary configuration keys alone", () => {
    for (const key of [
      "model",
      "provider",
      "guard",
      "theme",
      "language",
      "selfUpdate",
      "baseUrl",
      "monkey",
      "keyboard",
    ]) {
      expect(isSecretKey(key)).toBe(false);
    }
  });
});

describe("readString", () => {
  const values = { model: "gpt-4o", count: 3, empty: "", nested: { value: "x" } };

  it("returns a non-empty string value", () => {
    expect(readString(values, "model", "fallback")).toBe("gpt-4o");
  });

  it("falls back for missing, empty, and wrong-typed values", () => {
    expect(readString(values, "missing", "fallback")).toBe("fallback");
    expect(readString(values, "empty", "fallback")).toBe("fallback");
    expect(readString(values, "count", "fallback")).toBe("fallback");
    expect(readString(values, "nested", "fallback")).toBe("fallback");
  });
});

describe("readNestedString", () => {
  const values = { llm: { provider: "openai", model: "gpt-4o", empty: "" }, flat: "x" };

  it("walks a dotted path to a string value", () => {
    expect(readNestedString(values, ["llm", "provider"], "fallback")).toBe("openai");
  });

  it("falls back for a missing path, a non-object hop, and wrong types", () => {
    expect(readNestedString(values, ["llm", "missing"], "fallback")).toBe("fallback");
    expect(readNestedString(values, ["missing", "value"], "fallback")).toBe("fallback");
    expect(readNestedString(values, ["flat", "value"], "fallback")).toBe("fallback");
    expect(readNestedString(values, ["llm", "empty"], "fallback")).toBe("fallback");
  });
});

describe("readBoolean", () => {
  const values = { enabled: true, disabled: false, text: "true", count: 0 };

  it("returns real boolean values", () => {
    expect(readBoolean(values, "enabled", false)).toBe(true);
    expect(readBoolean(values, "disabled", true)).toBe(false);
  });

  it("falls back for missing and non-boolean values", () => {
    expect(readBoolean(values, "missing", true)).toBe(true);
    expect(readBoolean(values, "text", false)).toBe(false);
    expect(readBoolean(values, "count", true)).toBe(true);
  });
});
