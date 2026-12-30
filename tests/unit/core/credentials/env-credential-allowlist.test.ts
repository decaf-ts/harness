import "reflect-metadata";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessCredentialStore } from "../../../../src/backend/core/credentials/secretStore";
import {
  scopedCredentialResolver,
  type EffectiveCredentialSource,
} from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ALLOWLIST_ENV = "HARNESS__PROVIDERS__ENV_CREDENTIALS";
const ENV_NAME = "PAPERCLIP_API_KEY";
const ENV_SECRET = "sk-test-env-canary-do-not-leak";
const BASE_URL = "https://api.deepseek.invalid";

interface SecretRetrieverLike {
  retrieve(name: string): Promise<string>;
  store(name: string, value: string): Promise<void>;
  exists(name: string): Promise<boolean>;
  delete(name: string): Promise<void>;
}

function failingStore(error: unknown): SecretRetrieverLike {
  return {
    async retrieve(): Promise<string> {
      throw error;
    },
    async store(): Promise<void> {
      /* unused */
    },
    async exists(): Promise<boolean> {
      return false;
    },
    async delete(): Promise<void> {
      /* unused */
    },
  };
}

function bindingSource(name: string): EffectiveCredentialSource {
  return {
    async resolveCredential(): Promise<{
      binding: { id: string; secretRef: string };
      effectiveScope: string;
      sourceId: string;
    }> {
      return {
        binding: { id: "binding-1", secretRef: `secretRef:${name}` },
        effectiveScope: "organization",
        sourceId: "organization",
      };
    },
  };
}

interface RecordedCall {
  url: string;
  init: RequestInit;
}

function recordingFetch(calls: RecordedCall[]): typeof fetch {
  return (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return new Response("data: [DONE]\n\n", {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  }) as typeof fetch;
}

describe("F2 - environment credential fallback honours the operator allowlist", () => {
  beforeEach(() => {
    delete process.env[ALLOWLIST_ENV];
    delete process.env[ENV_NAME];
  });

  afterEach(() => {
    delete process.env[ALLOWLIST_ENV];
    delete process.env[ENV_NAME];
  });

  it("refuses a non-allowlisted env name when the allowlist is unset", async () => {
    process.env[ENV_NAME] = ENV_SECRET;
    const store = new HarnessCredentialStore(
      failingStore(new NotFoundError("credential not found"))
    );

    await expect(store.retrieve(ENV_NAME)).rejects.toBeDefined();
  });

  it("resolves an allowlisted env name", async () => {
    process.env[ALLOWLIST_ENV] = ENV_NAME;
    process.env[ENV_NAME] = ENV_SECRET;
    const store = new HarnessCredentialStore(
      failingStore(new NotFoundError("credential not found"))
    );

    await expect(store.retrieve(ENV_NAME)).resolves.toBe(ENV_SECRET);
  });

  it("does not fall back to the environment on a non-not-found store error", async () => {
    process.env[ALLOWLIST_ENV] = ENV_NAME;
    process.env[ENV_NAME] = ENV_SECRET;
    const store = new HarnessCredentialStore(
      failingStore(new Error("secret decryption failed"))
    );

    await expect(store.retrieve(ENV_NAME)).rejects.toThrow(/decryption/);
  });

  it("fails the LLM path closed without egress when the bound env name is not allowlisted", async () => {
    process.env[ENV_NAME] = ENV_SECRET;
    const calls: RecordedCall[] = [];
    const resolver = scopedCredentialResolver(
      bindingSource(ENV_NAME),
      new HarnessCredentialStore(
        failingStore(new NotFoundError("credential not found"))
      )
    );
    const service = new ChatCompletionsLlmService();

    let bootError: unknown;
    try {
      await service.boot({
        provider: "deepseek",
        baseUrl: BASE_URL,
        apiKey: `\${credential:${ENV_NAME}}`,
        credentialProvider: "acme",
        model: "deepseek-chat",
        credentialResolver: resolver,
        fetch: recordingFetch(calls),
      });
    } catch (error: unknown) {
      bootError = error;
    }

    if (!bootError) {
      await expect(
        service.stream(
          {
            messages: [{ id: "user-1", role: "user", content: "hi" }],
          },
          () => undefined
        )
      ).rejects.toBeDefined();
    }

    expect(calls).toHaveLength(0);
    expect(JSON.stringify(calls)).not.toContain(ENV_SECRET);
  });

  it("resolves the bound env name on the LLM path once it is allowlisted", async () => {
    process.env[ALLOWLIST_ENV] = ENV_NAME;
    process.env[ENV_NAME] = ENV_SECRET;
    const calls: RecordedCall[] = [];
    const resolver = scopedCredentialResolver(
      bindingSource(ENV_NAME),
      new HarnessCredentialStore(
        failingStore(new NotFoundError("credential not found"))
      )
    );
    const service = new ChatCompletionsLlmService();

    await service.boot({
      provider: "deepseek",
      baseUrl: BASE_URL,
      apiKey: `\${credential:${ENV_NAME}}`,
      credentialProvider: "acme",
      model: "deepseek-chat",
      credentialResolver: resolver,
      fetch: recordingFetch(calls),
    });

    await service.stream(
      { messages: [{ id: "user-1", role: "user", content: "hi" }] },
      () => undefined
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].init.headers).toMatchObject({
      authorization: `Bearer ${ENV_SECRET}`,
    });
  });
});
