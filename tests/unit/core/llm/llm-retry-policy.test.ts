import "reflect-metadata";
import {
  DEFAULT_RETRYABLE_CODES,
  RETRY_CODE_CHOICES,
  classifyRetryFailure,
  localRetryDelay,
  resolveRetryPolicy,
  retryWithPolicy,
  shouldRetry,
  type RetryPolicyConfig,
} from "../../../../src/backend/core/llm/LlmRetryPolicy";
import { HarnessError } from "../../../../src/shared/errors";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { describe, it, expect } from "vitest";

describe("resolveRetryPolicy", () => {
  it("resolves immutable normal defaults", () => {
    const policy = resolveRetryPolicy(undefined, "provider.retryPolicy");

    expect(policy).toEqual({
      mode: "normal",
      maxRetries: 5,
      retryableCodes: [...DEFAULT_RETRYABLE_CODES],
      initialDelayMs: 500,
      maxDelayMs: 10_000,
      jitterRatio: 0.1,
    });
    expect(Object.isFrozen(policy)).toBe(true);
    if (policy.mode !== "normal") throw new Error("expected normal policy");
    expect(Object.isFrozen(policy.retryableCodes)).toBe(true);
  });

  it("resolves and detaches a configured normal policy", () => {
    const retryableCodes = ["TRANSPORT"];
    const config: RetryPolicyConfig = {
      mode: "normal",
      maxRetries: 4,
      retryableCodes,
      backoff: { initialDelayMs: 25, maxDelayMs: 100, jitterRatio: 0 },
    };

    const policy = resolveRetryPolicy(config, "provider.retryPolicy");
    retryableCodes.push("SERVER");

    expect(policy).toEqual({
      mode: "normal",
      maxRetries: 4,
      retryableCodes: ["TRANSPORT"],
      initialDelayMs: 25,
      maxDelayMs: 100,
      jitterRatio: 0,
    });
  });

  it("resolves always mode with default backoff and ignores normal-only fields", () => {
    const layered = {
      mode: "always",
      maxRetries: 5,
      retryableCodes: ["SERVER"],
    } as unknown as RetryPolicyConfig;

    expect(resolveRetryPolicy(layered, "provider.retryPolicy")).toEqual({
      mode: "always",
      initialDelayMs: 500,
      maxDelayMs: 10_000,
      jitterRatio: 0.1,
    });
  });

  it("publishes retry choices but keeps the default set narrower", () => {
    expect(RETRY_CODE_CHOICES).toContain("STREAM_CLOSED");
    expect(RETRY_CODE_CHOICES).toContain("QUOTA");
    expect(DEFAULT_RETRYABLE_CODES).not.toContain("STREAM_CLOSED");
    expect(DEFAULT_RETRYABLE_CODES).not.toContain("QUOTA");
  });

  it.each([
    [{ mode: "normal", maxRetries: -1 }, /maxRetries/],
    [{ mode: "normal", maxRetries: 1.5 }, /maxRetries/],
    [{ mode: "always", backoff: { initialDelayMs: 0 } }, /initialDelayMs/],
    [
      { mode: "normal", backoff: { maxDelayMs: Number.POSITIVE_INFINITY } },
      /maxDelayMs/,
    ],
    [
      { mode: "normal", backoff: { initialDelayMs: 20, maxDelayMs: 10 } },
      /less than or equal/,
    ],
    [{ mode: "always", backoff: { jitterRatio: 1.1 } }, /jitterRatio/],
    [{ mode: "normal", retryableCodes: [] }, /must not be empty/],
    [{ mode: "normal", retryableCodes: ["SERVER", "SERVER"] }, /duplicates/],
    [{ mode: "normal", retryableCodes: [""] }, /non-empty strings/],
    [{ mode: "normal", maxRetires: 1 }, /unknown key "maxRetires"/],
    [{ mode: "normal", retryableCodes: ["SERVER"], backoff: { initialDelay: 1 } }, /unknown key "initialDelay"/],
    [{ mode: "sometimes" }, /mode must be "normal" or "always"/],
  ] as const)("rejects invalid policy %#", (config, message) => {
    expect(() =>
      resolveRetryPolicy(config as unknown as RetryPolicyConfig, "provider.retryPolicy")
    ).toThrow(HarnessError);
    expect(() =>
      resolveRetryPolicy(config as unknown as RetryPolicyConfig, "provider.retryPolicy")
    ).toThrow(message);
  });
});

describe("localRetryDelay", () => {
  it("grows exponentially, caps at maxDelayMs, and respects jitter bounds", () => {
    const policy = resolveRetryPolicy(
      {
        mode: "normal",
        maxRetries: 10,
        retryableCodes: ["TRANSPORT"],
        backoff: { initialDelayMs: 100, maxDelayMs: 250, jitterRatio: 0 },
      },
      "retry"
    );

    expect(localRetryDelay(policy, 1, () => 0.5)).toBe(100);
    expect(localRetryDelay(policy, 2, () => 0.5)).toBe(200);
    expect(localRetryDelay(policy, 3, () => 0.5)).toBe(250);

    const jittered = resolveRetryPolicy(
      {
        mode: "normal",
        retryableCodes: ["TRANSPORT"],
        backoff: { initialDelayMs: 100, maxDelayMs: 10_000, jitterRatio: 0.5 },
      },
      "retry"
    );
    expect(localRetryDelay(jittered, 1, () => 0)).toBe(50);
    expect(localRetryDelay(jittered, 1, () => 1)).toBe(150);
    expect(localRetryDelay(jittered, 1, () => 0.5)).toBe(100);
  });

  it("rejects a non-positive retry number", () => {
    const policy = resolveRetryPolicy(undefined);
    expect(() => localRetryDelay(policy, 0)).toThrow(HarnessError);
    expect(() => localRetryDelay(policy, 1.5)).toThrow(HarnessError);
  });
});

describe("shouldRetry", () => {
  const normal = resolveRetryPolicy(
    {
      mode: "normal",
      maxRetries: 2,
      retryableCodes: ["TRANSPORT", "SERVER"],
      backoff: { initialDelayMs: 1, maxDelayMs: 2, jitterRatio: 0 },
    },
    "retry"
  );
  const always = resolveRetryPolicy(
    { mode: "always", backoff: { initialDelayMs: 1, maxDelayMs: 2, jitterRatio: 0 } },
    "retry"
  );

  it("caps normal retries and requires an eligible code", () => {
    expect(shouldRetry(normal, "TRANSPORT", 0)).toBe(true);
    expect(shouldRetry(normal, "TRANSPORT", 1)).toBe(true);
    expect(shouldRetry(normal, "TRANSPORT", 2)).toBe(false);
    expect(shouldRetry(normal, "QUOTA", 0)).toBe(false);
    expect(shouldRetry(normal, undefined, 0)).toBe(false);
  });

  it("retries every classified failure in always mode", () => {
    expect(shouldRetry(always, "QUOTA", 0)).toBe(true);
    expect(shouldRetry(always, undefined, 100)).toBe(true);
  });

  it("classifies common transient failures", () => {
    expect(classifyRetryFailure({ code: "RATE_LIMIT" })).toBe("RATE_LIMIT");
    expect(classifyRetryFailure({ code: 429 })).toBe("RATE_LIMIT");
    expect(classifyRetryFailure({ code: 503 })).toBe("SERVER");
    expect(classifyRetryFailure(new Error("socket hang up"))).toBe("TRANSPORT");
    expect(classifyRetryFailure(new Error("request timed out"))).toBe("TIMEOUT");
    expect(classifyRetryFailure(new Error("invalid request"))).toBeUndefined();
  });
});

describe("retryWithPolicy", () => {
  it("recovers a transient failure and applies capped backoff", async () => {
    const policy = resolveRetryPolicy(
      {
        mode: "normal",
        maxRetries: 3,
        retryableCodes: ["TRANSPORT"],
        backoff: { initialDelayMs: 10, maxDelayMs: 15, jitterRatio: 0 },
      },
      "retry"
    );
    const delays: number[] = [];
    let calls = 0;

    const value = await retryWithPolicy(
      policy,
      async ({ attempt }) => {
        calls += 1;
        if (attempt < 2) {
          const error = new Error("network reset");
          (error as { code?: string }).code = "TRANSPORT";
          throw error;
        }
        return "ok";
      },
      {
        random: () => 0.5,
        sleep: async (delayMs) => {
          delays.push(delayMs);
          return true;
        },
      }
    );

    expect(value).toBe("ok");
    expect(calls).toBe(3);
    expect(delays).toEqual([10, 15]);
  });

  it("stops at the retry cap and rethrows the last failure", async () => {
    const policy = resolveRetryPolicy(
      {
        mode: "normal",
        maxRetries: 2,
        retryableCodes: ["SERVER"],
        backoff: { initialDelayMs: 1, maxDelayMs: 1, jitterRatio: 0 },
      },
      "retry"
    );
    let calls = 0;
    const failure = () => {
      calls += 1;
      const error = new Error(`server ${calls}`);
      (error as { code?: string }).code = "SERVER";
      return error;
    };

    await expect(
      retryWithPolicy(policy, async () => {
        throw failure();
      }, { sleep: async () => true })
    ).rejects.toThrow("server 3");
    expect(calls).toBe(3);
  });

  it("does not retry a non-retryable failure", async () => {
    const policy = resolveRetryPolicy(
      {
        mode: "normal",
        maxRetries: 5,
        retryableCodes: ["TRANSPORT"],
        backoff: { initialDelayMs: 1, maxDelayMs: 1, jitterRatio: 0 },
      },
      "retry"
    );
    let calls = 0;

    await expect(
      retryWithPolicy(policy, async () => {
        calls += 1;
        throw new Error("invalid request");
      })
    ).rejects.toThrow("invalid request");
    expect(calls).toBe(1);
  });

  it("retries every failure in always mode", async () => {
    const policy = resolveRetryPolicy(
      { mode: "always", backoff: { initialDelayMs: 1, maxDelayMs: 1, jitterRatio: 0 } },
      "retry"
    );
    let calls = 0;

    const value = await retryWithPolicy(
      policy,
      async () => {
        calls += 1;
        if (calls < 2) throw new Error("invalid request");
        return calls;
      },
      { sleep: async () => true }
    );

    expect(value).toBe(2);
  });

  it("reports each scheduled retry before sleeping", async () => {
    const policy = resolveRetryPolicy(
      {
        mode: "normal",
        maxRetries: 1,
        retryableCodes: ["TIMEOUT"],
        backoff: { initialDelayMs: 5, maxDelayMs: 5, jitterRatio: 0 },
      },
      "retry"
    );
    const events: Array<{ retry: number; delayMs: number; code?: string }> = [];

    await retryWithPolicy(
      policy,
      async ({ attempt }) => {
        if (attempt === 0) {
          const error = new Error("timed out");
          (error as { code?: string }).code = "TIMEOUT";
          throw error;
        }
        return "done";
      },
      {
        sleep: async () => true,
        onRetry: (info) => {
          events.push({ retry: info.retry, delayMs: info.delayMs, code: info.code });
        },
      }
    );

    expect(events).toEqual([{ retry: 1, delayMs: 5, code: "TIMEOUT" }]);
  });

  it("recovers a transient provider transport failure through the DeepSeek service", async () => {
    const sseBody = [
      `data: ${JSON.stringify({
        id: "1",
        model: "deepseek-chat",
        choices: [{ index: 0, delta: { content: "recovered" } }],
      })}\n\n`,
      `data: ${JSON.stringify({
        id: "1",
        model: "deepseek-chat",
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      })}\n\n`,
      "data: [DONE]\n\n",
    ].join("");

    let fetchCalls = 0;
    const fetchImpl = (async () => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        const error = new Error("read ECONNRESET");
        (error as { code?: string }).code = "ECONNRESET";
        throw error;
      }
      return new Response(sseBody, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    }) as unknown as typeof fetch;

    const service = new ChatCompletionsLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl: "https://api.deepseek.test",
      apiKey: "sk-integration-secret",
      model: "deepseek-chat",
      fetch: fetchImpl,
    });

    const policy = resolveRetryPolicy(
      {
        mode: "normal",
        maxRetries: 3,
        retryableCodes: ["SERVER", "TRANSPORT"],
        backoff: { initialDelayMs: 1, maxDelayMs: 2, jitterRatio: 0 },
      },
      "retry"
    );
    const delays: number[] = [];

    const response = await retryWithPolicy(
      policy,
      async () =>
        service.stream(
          { messages: [{ id: "u1", role: "user", content: "hello" }] },
          () => undefined
        ),
      {
        onRetry: (info) => {
          delays.push(info.delayMs);
        },
      }
    );

    expect(response.message.content).toBe("recovered");
    expect(fetchCalls).toBe(2);
    expect(delays).toEqual([1]);
    expect(delays.every((delay) => delay <= 2)).toBe(true);
  });
});
