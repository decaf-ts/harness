import { afterAll, beforeAll, describe, expect } from "vitest";
import "reflect-metadata";
import {
  getDefaultLlmCredentialResolver,
  setDefaultLlmCredentialResolver,
} from "../../../../src/backend/core/credentials";
import * as core from "../../../../src/backend/core/llm/public";
import { createChatCompletionsAdapter, createSdkAdapter } from "../../src/backend/adapters";
import { FormatServer } from "./formats-server";
import { newSelector } from "./support";

/**
 * A turn takes the address of its provider when it starts and its key when it asks. A save that
 * moves the provider in between must not give the new key to the old address.
 */
describe.each([
  ["openai-completions", () => createChatCompletionsAdapter(core)],
  ["anthropic-messages", () => createSdkAdapter(core, "anthropic-messages")],
] as const)("%s: a provider moved while a turn runs", (_protocol, adapter) => {
  const server = new FormatServer("anthropic-messages");
  const before = getDefaultLlmCredentialResolver();
  let key = "key-A";

  beforeAll(async () => {
    await server.start();
    setDefaultLlmCredentialResolver({ resolve: async () => key });
  });
  afterAll(async () => {
    setDefaultLlmCredentialResolver(before);
    await server.stop();
  });

  it("refuses the request of the old address instead of sending it the new key", async () => {
    const llm = newSelector();
    llm.registerAdapter("row", adapter());
    llm.registerProvider({ kind: "llm-provider", id: "row", models: ["m"], baseUrl: server.url });
    const at = (baseUrl: string): void =>
      llm.setProviderOverride("row", { baseUrl, apiKeyReference: "${credential:ROW}", credentialProvider: "row" });
    at(server.url);
    await llm.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
    const running = await llm.clientFor("row", "m");

    at("http://moved.invalid");
    key = "key-of-the-new-host";
    await expect(
      running.stream({ messages: [{ id: "u", role: "user", content: "hi" }] }, () => undefined)
    ).rejects.toThrow("changed");
    expect(server.requests).toHaveLength(0);
  });
});
