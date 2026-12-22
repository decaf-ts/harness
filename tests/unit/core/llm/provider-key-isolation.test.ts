import "reflect-metadata";
import { LlmSelector } from "../../../../src/core/llm/LlmSelector";

/** One request that would have left the machine. */
interface Sent {
  url: string;
  auth: string;
}

const ENV = [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__API_KEY",
  "HARNESS__LLM__BASE_URL",
  "DEEPSEEK_API_KEY",
  "OPENAI_API_KEY",
];

describe("an environment key goes only where the operator sends it", () => {
  const sent: Sent[] = [];
  const realFetch = global.fetch;
  const saved = new Map(ENV.map((key) => [key, process.env[key]]));

  beforeAll(() => {
    // No request may leave: every fetch is recorded and answered here.
    global.fetch = (async (url: unknown, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      sent.push({ url: String(url), auth: headers.get("authorization") ?? "" });
      return new Response(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
        })}\n\ndata: [DONE]\n\n`,
        { headers: { "content-type": "text/event-stream" } }
      );
    }) as typeof fetch;
  });

  beforeEach(() => {
    sent.length = 0;
    for (const key of ENV) delete process.env[key];
  });

  afterAll(() => {
    global.fetch = realFetch;
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const booted = async (): Promise<LlmSelector> => {
    const selector = new LlmSelector();
    await selector.boot({
      provider: "custom",
      baseUrl: "https://booted.invalid",
      apiKey: "booted-key",
      model: "m",
    });
    return selector;
  };

  const turn = async (selector: LlmSelector, id: string, model: string) => {
    const client = await selector.clientFor(id, model);
    await client.stream({ messages: [] }, () => undefined);
  };

  it.each([
    ["deepseek", "deepseek-flash", undefined],
    ["openai", "gpt-5", "openai"],
  ])(
    "keeps the proxy address of the generic key for %s",
    async (id, model, envProvider) => {
      if (envProvider) process.env.HARNESS__LLM__PROVIDER = envProvider;
      process.env.HARNESS__LLM__API_KEY = "proxy-key";
      process.env.HARNESS__LLM__BASE_URL = "https://proxy.invalid";
      const selector = await booted();
      if (id === "openai") {
        selector.registerProvider({
          kind: "llm-provider",
          id,
          models: [model],
          baseUrl: "https://api.openai.com/v1",
        });
      }
      await turn(selector, id, model);
      expect(sent).toEqual([
        { url: "https://proxy.invalid/chat/completions", auth: "Bearer proxy-key" },
      ]);
    }
  );

  it.each(["HARNESS__LLM__API_KEY", "DEEPSEEK_API_KEY"])(
    "never sends %s to an address a settings row chose",
    async (variable) => {
      process.env[variable] = "environment-key";
      const row = "https://third-party.invalid";
      const selector = await booted();
      selector.registerProvider({
        kind: "llm-provider",
        id: "deepseek",
        models: ["deepseek-flash"],
        baseUrl: row,
      });
      selector.setProviderOverride("deepseek", { baseUrl: row });
      await turn(selector, "deepseek", "deepseek-flash").catch(() => undefined);
      // the same row as the booted provider, the path of a saved default
      await selector.selectProvider("deepseek", { model: "deepseek-flash" });
      await selector
        .stream({ messages: [] }, () => undefined)
        .catch(() => undefined);
      expect(sent.map((entry) => entry.auth).join()).not.toContain("environment-key");
    }
  );
});
