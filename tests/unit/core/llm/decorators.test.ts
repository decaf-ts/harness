import "reflect-metadata";
import {
  collectLlmProviderContributions,
  isLlmProviderDecorated,
  llmProvider,
  LLM_PROVIDER_CONTRIBUTION_KIND,
  type LlmProviderContribution,
} from "../../../../src/shared/llm/decorators";
import { LlmServiceError } from "../../../../src/shared/errors";
import { describe, it, expect } from "vitest";

class UndecoratedProvider {}

class FixtureProvider {}

const fixtureContribution: LlmProviderContribution = {
  kind: "llm-provider",
  id: "fixture",
  label: "Fixture Provider",
  models: ["fixture-mini", "fixture-large"],
  defaultModel: "fixture-mini",
  baseUrl: "https://fixture.example/v1",
  order: 42,
  settings: {
    fields: [
      {
        key: "apiKey",
        label: "API key",
        type: "secret",
        required: true,
        envVar: "FIXTURE_API_KEY",
        description: "Fixture API credential",
      },
      {
        key: "model",
        label: "Model",
        type: "select",
        default: "fixture-mini",
        options: [
          { value: "fixture-mini", label: "Fixture Mini" },
          { value: "fixture-large" },
        ],
      },
    ],
  },
};

llmProvider(fixtureContribution)(FixtureProvider);

class HostToolsProvider {}

llmProvider({ id: "host-tools", models: ["m"], hostTools: true })(
  HostToolsProvider
);

describe("@llmProvider decorator metadata", () => {
  it("exports the contribution kind literal", () => {
    expect(LLM_PROVIDER_CONTRIBUTION_KIND).toBe("llm-provider");
  });

  it("forwards hostTools to the contribution", () => {
    const [contribution] = collectLlmProviderContributions(HostToolsProvider);

    expect(contribution.hostTools).toBe(true);
  });

  it("stores a well-formed contribution bound to the decorated constructor", () => {
    const [contribution] = collectLlmProviderContributions(FixtureProvider);

    expect(contribution).toMatchObject(fixtureContribution);
    expect(contribution.kind).toBe(LLM_PROVIDER_CONTRIBUTION_KIND);
    expect(contribution.models).toEqual(["fixture-mini", "fixture-large"]);
    expect(contribution.service).toBe(FixtureProvider);
    expect(contribution.settings?.fields).toHaveLength(2);
    expect(contribution.settings?.fields[0]).toMatchObject({
      key: "apiKey",
      label: "API key",
      type: "secret",
      required: true,
      envVar: "FIXTURE_API_KEY",
      description: "Fixture API credential",
    });
    expect(contribution.settings?.fields[1]).toMatchObject({
      key: "model",
      label: "Model",
      type: "select",
      default: "fixture-mini",
      options: [
        { value: "fixture-mini", label: "Fixture Mini" },
        { value: "fixture-large" },
      ],
    });
  });

  it("resolves the same contribution from a class instance", () => {
    const [contribution] = collectLlmProviderContributions(
      new FixtureProvider()
    );
    expect(contribution.id).toBe("fixture");
    expect(contribution.service).toBe(FixtureProvider);
  });

  it("reports decoration through isLlmProviderDecorated", () => {
    expect(isLlmProviderDecorated(FixtureProvider)).toBe(true);
    expect(isLlmProviderDecorated(new FixtureProvider())).toBe(true);
    expect(isLlmProviderDecorated(UndecoratedProvider)).toBe(false);
    expect(isLlmProviderDecorated({})).toBe(false);
  });

  it("returns a defensive copy so callers cannot mutate stored metadata", () => {
    const [first] = collectLlmProviderContributions(FixtureProvider);
    first.id = "mutated";
    first.models.push("mutated-model");

    const [second] = collectLlmProviderContributions(FixtureProvider);
    expect(second.id).toBe("fixture");
    expect(second.models).toEqual(["fixture-mini", "fixture-large"]);
  });

  it("defaults an omitted settings field type to string and drops absent optionals", () => {
    class DefaultedProvider {}
    llmProvider({
      id: "defaulted",
      models: ["defaulted-model"],
      settings: {
        fields: [{ key: "endpoint", label: "Endpoint" }],
      },
    })(DefaultedProvider);

    const [contribution] =
      collectLlmProviderContributions(DefaultedProvider);
    expect(contribution.settings?.fields).toEqual([
      { key: "endpoint", label: "Endpoint", type: "string" },
    ]);
  });

  it("omits optional descriptor fields that were not supplied", () => {
    class MinimalProvider {}
    llmProvider({ id: "minimal", models: ["minimal-model"] })(
      MinimalProvider
    );

    const [contribution] =
      collectLlmProviderContributions(MinimalProvider);
    expect(contribution).toEqual({
      kind: "llm-provider",
      id: "minimal",
      models: ["minimal-model"],
      service: MinimalProvider,
    });
  });
});

describe("@llmProvider invalid input rejection", () => {
  it("rejects a missing, empty, or whitespace-only id", () => {
    expect(() =>
      llmProvider({ models: ["fixture-mini"] } as never)
    ).toThrow(LlmServiceError);
    expect(() => llmProvider({ id: "", models: ["fixture-mini"] })).toThrow(
      LlmServiceError
    );
    expect(() => llmProvider({ id: "   ", models: ["fixture-mini"] })).toThrow(
      LlmServiceError
    );
  });

  it("rejects a missing, empty, or non-array models list", () => {
    expect(() => llmProvider({ id: "fixture" } as never)).toThrow(
      LlmServiceError
    );
    expect(() => llmProvider({ id: "fixture", models: [] })).toThrow(
      LlmServiceError
    );
    expect(() =>
      llmProvider({ id: "fixture", models: "fixture-mini" } as never)
    ).toThrow(LlmServiceError);
  });

  it("rejects a non-string or empty model entry", () => {
    expect(() =>
      llmProvider({ id: "fixture", models: ["fixture-mini", ""] })
    ).toThrow(LlmServiceError);
    expect(() =>
      llmProvider({ id: "fixture", models: ["fixture-mini", 7] } as never)
    ).toThrow(LlmServiceError);
  });

  it("rejects duplicate models", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini", "fixture-mini"],
      })
    ).toThrow(/declared more than once/);
  });

  it("rejects a defaultModel that is not declared in models", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        defaultModel: "fixture-other",
      })
    ).toThrow(/must be one of the declared models/);
  });

  it("rejects a non-object settings block or empty fields list", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: [] as never,
      })
    ).toThrow(LlmServiceError);
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: { fields: [] },
      })
    ).toThrow(LlmServiceError);
  });

  it("rejects an unknown settings field type", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: {
          fields: [{ key: "mode", label: "Mode", type: "json" as never }],
        },
      })
    ).toThrow(/unknown type "json"/);
  });

  it("rejects duplicate settings keys", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: {
          fields: [
            { key: "apiKey", label: "API key" },
            { key: "apiKey", label: "API key again" },
          ],
        },
      })
    ).toThrow(/declared more than once/);
  });

  it("rejects a settings field without a key or label", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: {
          fields: [{ key: "", label: "Missing key" }],
        },
      })
    ).toThrow(LlmServiceError);
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: {
          fields: [{ key: "endpoint" } as never],
        },
      })
    ).toThrow(LlmServiceError);
  });

  it("rejects a select option without a value", () => {
    expect(() =>
      llmProvider({
        id: "fixture",
        models: ["fixture-mini"],
        settings: {
          fields: [
            {
              key: "model",
              label: "Model",
              type: "select",
              options: [{ label: "No value" } as never],
            },
          ],
        },
      })
    ).toThrow(LlmServiceError);
  });
});
