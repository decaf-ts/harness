import "reflect-metadata";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";

const ENV = [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__LLM__MODEL",
  "HARNESS__LLM__API_KEY",
];
const ADDRESS = "http://llm.example.com/v1";

describe("a stored provider replaces the one of the environment", () => {
  const saved = new Map(ENV.map((key) => [key, process.env[key]]));
  let llm: LlmSelector;
  const disposers: Array<() => void> = [];

  beforeEach(() => {
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__BASE_URL = ADDRESS;
    process.env.HARNESS__LLM__MODEL = "shared";
    process.env.HARNESS__LLM__API_KEY = "environment-key";
    llm = new LlmSelector();
  });

  // `@service` hands the same selector to every test.
  afterEach(() => {
    disposers.splice(0).reverse().forEach((dispose) => dispose());
    llm.setStoredAddress("pdm");
    llm.setDefaultSelection(undefined);
  });

  afterAll(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const listed = () => llm.configuredProviders().map((entry) => entry.id);
  const register = (models: string[] = ["other", "shared"]) => {
    const dispose = llm.registerProvider({
      kind: "llm-provider",
      id: "pdm",
      label: "pdm",
      models,
      defaultModel: models[0],
      baseUrl: ADDRESS,
    });
    disposers.push(dispose);
    return dispose;
  };

  it("changes nothing with no stored provider", () => {
    expect(listed()).toEqual(["custom"]);
    expect(llm.resolveSelection()).toMatchObject({ provider: "custom", model: "shared" });
  });

  it("lists both when the addresses differ", () => {
    register();
    llm.setStoredAddress("pdm", "http://llm.example.com/v2");
    expect(listed().sort()).toEqual(["custom", "pdm"]);
  });

  it("hides it while the stored one is on or off, and brings it back", () => {
    const off = register();
    // The same address, written another way.
    llm.setStoredAddress("pdm", "http://LLM.example.com:80/v1/");
    expect(listed()).toEqual(["pdm"]);
    off();
    expect(listed()).toEqual([]);
    expect(llm.hasProvider("custom")).toBe(false);
    llm.setStoredAddress("pdm", "http://llm.example.com/v2");
    expect(listed()).toEqual(["custom"]);
    llm.setStoredAddress("pdm", ADDRESS);
    llm.setStoredAddress("pdm");
    expect(listed()).toEqual(["custom"]);
  });

  it("reads a default and a selection that name it as the stored provider", () => {
    register();
    llm.setStoredAddress("pdm", ADDRESS);
    expect(llm.replacedSelection({ provider: "custom", model: "shared" })).toEqual({
      provider: "pdm",
      model: "shared",
    });
    expect(llm.replacedSelection({ provider: "custom", model: "gone" })).toEqual({
      provider: "pdm",
      model: "other",
    });
    expect(llm.resolveSelection()).toMatchObject({ provider: "pdm" });
    llm.setDefaultSelection({ provider: "custom", model: "shared" });
    expect(llm.defaultSelectionSnapshot).toEqual({ provider: "pdm", model: "shared" });
    llm.setStoredAddress("pdm");
    expect(llm.defaultSelectionSnapshot).toEqual({ provider: "custom", model: "shared" });
  });

  it("leaves the selection alone while the stored provider is off", () => {
    llm.setStoredAddress("pdm", ADDRESS);
    llm.setDefaultSelection({ provider: "custom", model: "shared" });
    expect(llm.replacedSelection({ provider: "custom" })).toEqual({ provider: "custom" });
    expect(llm.isConfigured("custom")).toBe(false);
  });
});
