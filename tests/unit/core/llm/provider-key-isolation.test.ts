import "reflect-metadata";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { setDefaultLlmCredentialResolver } from "../../../../src/backend/core/credentials";
import { registerAdapters } from "../../../support/llm-adapters";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

/** One request that would have left the machine. */
interface Sent {
  url: string;
  auth: string;
}

const ENV = [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__API_KEY",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__LLM__MODEL",
  "DEEPSEEK_API_KEY",
  "OPENAI_API_KEY",
];
const OPERATOR = "https://operator.invalid/v1";
const ROW = "https://third-party.invalid";

describe("an environment key goes only where the operator sends it", () => {
  const sent: Sent[] = [];
  const realFetch = global.fetch;
  const saved = new Map(ENV.map((key) => [key, process.env[key]]));
  let selector: LlmSelector;
  let undo: Array<() => void>;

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
    process.env.HARNESS__LLM__API_KEY = "environment-key";
    process.env.DEEPSEEK_API_KEY = "environment-key";
    process.env.OPENAI_API_KEY = "environment-key";
    selector = new LlmSelector();
    undo = [registerAdapters(selector)];
  });

  afterEach(() => {
    selector.clearProviderOverride("deepseek");
    selector.clearProviderOverride("acme");
    undo.reverse().forEach((dispose) => dispose());
  });

  afterAll(() => {
    global.fetch = realFetch;
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const row = (id: string, baseUrl: string, apiKeyReference?: string): void => {
    undo.push(
      selector.registerProvider({
        kind: "llm-provider",
        id,
        models: ["m"],
        baseUrl,
      })
    );
    selector.setProviderOverride(id, {
      baseUrl,
      ...(apiKeyReference ? { apiKeyReference } : {}),
    });
  };
  const outcome = (run: Promise<unknown>): Promise<unknown> =>
    run.then(
      () => undefined,
      (error) => error
    );
  /** A turn by each path: its own client, and the provider made active. */
  const turns = async (id: string): Promise<unknown[]> => [
    await outcome(
      selector
        .clientFor(id, "m")
        .then((client) => client.stream({ messages: [] }, () => undefined))
    ),
    await outcome(
      selector
        .selectProvider(id, { model: "m" })
        .then(() => selector.stream({ messages: [] }, () => undefined))
    ),
  ];
  const operator = (provider: string): void => {
    process.env.HARNESS__LLM__PROVIDER = provider;
    process.env.HARNESS__LLM__BASE_URL = OPERATOR;
    process.env.HARNESS__LLM__MODEL = "m";
  };

  it("sends the key of the operator to the address of the operator", async () => {
    operator("deepseek");
    await selector.boot();
    await selector.stream({ messages: [] }, () => undefined);
    expect(sent).toEqual([
      { url: `${OPERATOR}/chat/completions`, auth: "Bearer environment-key" },
    ]);
  });

  it.each([ROW, OPERATOR])(
    "[C6-row] sends no environment key for a row without a credential at %s",
    async (address) => {
      operator("deepseek");
      await selector.boot();
      row("deepseek", address);
      row("acme", address);
      const failures = [...(await turns("deepseek")), ...(await turns("acme"))];
      expect(failures.map(String).join()).toContain("API key is not configured");
      expect(sent).toEqual([]);
    }
  );

  it("[C6-explicit-address] sends no environment key to another address", async () => {
    operator("custom");
    await selector.boot({ provider: "custom", baseUrl: ROW, model: "m" });
    expect(
      await outcome(selector.stream({ messages: [] }, () => undefined))
    ).toBeInstanceOf(Error);
    expect(sent).toEqual([]);
  });

  it.each(["custom", "deepseek", "openai"])(
    "[C6-no-base-url] makes no request for %s with a key and no address",
    async (provider) => {
      process.env.HARNESS__LLM__PROVIDER = provider;
      process.env.HARNESS__LLM__MODEL = "m";
      await selector.boot();
      expect(
        String(await outcome(selector.stream({ messages: [] }, () => undefined)))
      ).toContain("HARNESS__LLM__BASE_URL");
      expect(sent).toEqual([]);
    }
  );

  it("[C6-blank-reference] fails on a reference that resolves to nothing", async () => {
    operator("custom");
    await selector.boot();
    setDefaultLlmCredentialResolver({ resolve: async () => "  " } as never);
    try {
      row("deepseek", OPERATOR, "${credential:EMPTY}");
      const failures = await turns("deepseek");
      expect(failures.every((error) => error instanceof Error)).toBe(true);
      expect(sent).toEqual([]);
    } finally {
      setDefaultLlmCredentialResolver(undefined as never);
    }
  });

  it("[C7-names] keeps the vendor-named variables out of child processes", () => {
    expect(selector.credentialEnvNames({})).toEqual(
      expect.arrayContaining(["DEEPSEEK_API_KEY", "OPENAI_API_KEY"])
    );
  });
});
