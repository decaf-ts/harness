import "reflect-metadata";
import { inspect } from "node:util";
import { CredentialResolver } from "@decaf-ts/integrations/secrets";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LLM_STREAM_CHANNEL } from "../../../../src/backend/core/llm/constants";
import { type LlmStreamChunk } from "../../../../src/backend/core/llm/types";
import { LlmCredentialError } from "../../../../src/backend/core/credentials";
import { LlmServiceError } from "../../../../src/shared/errors";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PROVIDER = "deepseek";
const MODEL = "deepseek-chat";
const BASE_URL = "https://api.deepseek.invalid";
const SECRET = "sk-resolved-secret-value";

function sseResponse(frames: string[]): Response {
  return new Response(frames.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

interface RecordedCall {
  url: string;
  init: RequestInit;
}

function recordingFetch(
  calls: RecordedCall[],
  frames: string[] = ["data: [DONE]\n\n"]
): typeof fetch {
  return (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return sseResponse(frames);
  }) as typeof fetch;
}

function credentialStore(value: string): {
  retrieve: (...args: any[]) => Promise<string>;
} {
  return {
    async retrieve(): Promise<string> {
      return value;
    },
  };
}

function captureConsole(): { messages: string[]; restore: () => void } {
  const messages: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      messages.push(
        args
          .map((entry) =>
            typeof entry === "string"
              ? entry
              : inspect(entry, { depth: 6, breakLength: Infinity })
          )
          .join(" ")
      );
    })
  );
  return {
    messages,
    restore: () => spies.forEach((spy) => spy.mockRestore()),
  };
}

function oneMessageRequest(): {
  messages: Array<{ id: string; role: "user"; content: string }>;
} {
  return { messages: [{ id: "user-1", role: "user", content: "hello" }] };
}

describe("LLM credentials seam (DeepSeek provider)", () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
  });

  afterEach(() => {
    bus.clear();
  });

  it("uses the resolved credential without exposing it in headers, logs, or stream chunks", async () => {
    const calls: RecordedCall[] = [];
    const resolver = new CredentialResolver(credentialStore(SECRET));
    const service = new ChatCompletionsLlmService();
    const captured = captureConsole();
    const busChunks: LlmStreamChunk[] = [];
    const subscription = bus
      .observable<LlmStreamChunk>(LLM_STREAM_CHANNEL)
      .subscribe((chunk) => busChunks.push(chunk));

    try {
      await service.boot({
        provider: PROVIDER,
        baseUrl: BASE_URL,
        apiKey: "${credential:LLM_KEY}",
        model: MODEL,
        credentialResolver: resolver,
        fetch: recordingFetch(calls),
      });

      await service.stream(oneMessageRequest(), () => undefined);
    } finally {
      subscription.unsubscribe();
      captured.restore();
    }

    expect(calls).toHaveLength(1);
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${SECRET}`);

    expect(captured.messages.join("\n")).not.toContain(SECRET);
    expect(busChunks.length).toBeGreaterThan(0);
    expect(JSON.stringify(busChunks)).not.toContain(SECRET);
  });

  it("fails closed without issuing a request when a reference has no resolver", async () => {
    const calls: RecordedCall[] = [];
    const service = new ChatCompletionsLlmService();

    let error: unknown;
    try {
      await service.boot({
        provider: PROVIDER,
        baseUrl: BASE_URL,
        apiKey: "${credential:LLM_KEY}",
        model: MODEL,
        fetch: recordingFetch(calls),
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(LlmCredentialError);
    expect(error).toBeInstanceOf(LlmServiceError);
    expect((error as LlmCredentialError).credentialCode).toBe(
      "CREDENTIAL_RESOLVER_MISSING"
    );
    expect(calls).toHaveLength(0);
  });

  it("fails closed without issuing a request when resolution throws", async () => {
    const calls: RecordedCall[] = [];
    const service = new ChatCompletionsLlmService();
    const resolver: {
      resolve: () => Promise<string>;
    } = {
      async resolve() {
        throw new Error("resolver exploded");
      },
    };

    let error: unknown;
    try {
      await service.boot({
        provider: PROVIDER,
        baseUrl: BASE_URL,
        apiKey: "${credential:LLM_KEY}",
        model: MODEL,
        credentialResolver: resolver,
        fetch: recordingFetch(calls),
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(LlmCredentialError);
    expect((error as LlmCredentialError).credentialCode).toBe(
      "CREDENTIAL_RESOLUTION_FAILED"
    );
    expect(calls).toHaveLength(0);
  });

  it("fails closed without issuing a request when resolution returns an empty value", async () => {
    const calls: RecordedCall[] = [];
    const service = new ChatCompletionsLlmService();
    const resolver = new CredentialResolver(credentialStore("   "));

    let error: unknown;
    try {
      await service.boot({
        provider: PROVIDER,
        baseUrl: BASE_URL,
        apiKey: "${credential:LLM_KEY}",
        model: MODEL,
        credentialResolver: resolver,
        fetch: recordingFetch(calls),
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(LlmCredentialError);
    expect((error as LlmCredentialError).credentialCode).toBe(
      "CREDENTIAL_REFERENCE_UNRESOLVED"
    );
    expect(calls).toHaveLength(0);
  });

  it("sends the new credential after refreshCredential re-resolves the reference", async () => {
    const calls: RecordedCall[] = [];
    const state = { value: "sk-first-secret" };
    const resolver = new CredentialResolver(
      {
        async retrieve(): Promise<string> {
          return state.value;
        },
      },
      { cacheTtlMs: 60_000 }
    );
    const service = new ChatCompletionsLlmService();

    await service.boot({
      provider: PROVIDER,
      baseUrl: BASE_URL,
      apiKey: "${credential:LLM_KEY}",
      model: MODEL,
      credentialResolver: resolver,
      fetch: recordingFetch(calls),
    });

    await service.stream(oneMessageRequest(), () => undefined);
    expect(
      (calls[0].init.headers as Record<string, string>).authorization
    ).toBe("Bearer sk-first-secret");

    state.value = "sk-second-secret";
    await expect(service.refreshCredential()).resolves.toBe(true);

    await service.stream(oneMessageRequest(), () => undefined);
    expect(calls).toHaveLength(2);
    expect(
      (calls[1].init.headers as Record<string, string>).authorization
    ).toBe("Bearer sk-second-secret");
  });
});
