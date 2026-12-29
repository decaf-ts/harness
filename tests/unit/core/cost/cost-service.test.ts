import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  COST_ROW_EVENT_TYPE,
  CostService,
} from "../../../../src/backend/core/cost/CostService";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import type { LlmModelProviderDescriptor } from "../../../../src/backend/core/ai/models";
import { nextTick } from "../helpers";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const DEEPSEEK: LlmModelProviderDescriptor = {
  id: "deepseek",
  models: [
    {
      model: "deepseek-chat",
      pricing: {
        inputPerMillion: 0.27,
        outputPerMillion: 1.1,
        cacheReadPerMillion: 0.07,
        currency: "USD",
      },
    },
  ],
};

function assistantEvent(
  overrides: Record<string, any> = {}
): Record<string, any> {  return {
    type: "assistant/message",
    sessionId: "session-1",
    seq: 1,
    payload: {
      provider: "deepseek",
      message: { id: "msg-1", role: "assistant", content: "hi", model: "deepseek-chat" },
      usage: { inputTokens: 1000, outputTokens: 2000 },
      runId: "run-1",
      agentId: "agent-1",
      projectId: "project-1",
      taskId: "task-1",
      stepId: "step-1",
      ...(overrides.payload ?? {}),
    },
    ...(overrides.event ?? {}),
  };
}

function resetSingleton(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

describe("CostService (unit)", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let frames: CostRow[];
  let service: CostService;

  beforeEach(() => {
    resetSingleton("harness-cost");
    bus = new EventBus();
    bus.clear();
    frames = [];
    bus.register(COST_ROW_EVENT_TYPE, "emit", (row: CostRow) => {
      frames.push(row);
    });
    sessions = { append: vi.fn(async () => undefined) } as unknown as SessionLogService;
    service = new CostService();
    service.initialize({ bus, sessions, providers: [DEEPSEEK] });
  });

  afterEach(() => {
    service.dispose();
    bus.clear();
    resetSingleton("harness-cost");
  });

  describe("fold: one row per model call", () => {
    it("folds each assistant/message event into exactly one cost row", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({ event: { seq: 2 } })
      );
      await nextTick();

      expect(service.rows()).toHaveLength(2);
      expect(frames).toHaveLength(2);
    });

    it("attributes project/task/agent/run/provider/model from the event", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());

      const [row] = service.rows();
      expect(row).toMatchObject({
        projectId: "project-1",
        taskId: "task-1",
        agentId: "agent-1",
        runId: "run-1",
        sessionId: "session-1",
        stepId: "step-1",
        provider: "deepseek",
        model: "deepseek-chat",
        inputTokens: 1000,
        outputTokens: 2000,
        currency: "USD",
        priceKnown: true,
      });
    });

    it("computes the row costs from the registered price", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());

      const [row] = service.rows();
      expect(row.inputCost).toBeCloseTo((1000 * 0.27) / 1_000_000, 12);
      expect(row.outputCost).toBeCloseTo((2000 * 1.1) / 1_000_000, 12);
      expect(row.totalCost).toBeCloseTo(
        (1000 * 0.27) / 1_000_000 + (2000 * 1.1) / 1_000_000,
        12
      );
    });

    it("infers the provider from the registered model when the event omits it", async () => {
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({ payload: { provider: undefined } })
      );

      expect(service.rows()[0].provider).toBe("deepseek");
    });

    it("records a priceKnown=false row when no price is registered", async () => {
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "other",
            message: { model: "other-model" },
          },
        })
      );

      const [row] = service.rows();
      expect(row.provider).toBe("other");
      expect(row.priceKnown).toBe(false);
      expect(row.totalCost).toBe(0);
      expect(row.priceSnapshot).toBeUndefined();
    });

    it("prices a fast call with the fast price row when the cost knows it", async () => {
      service.registerPrice("openai", "gpt-5", {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        currency: "USD",
      });
      service.registerPrice("openai", "gpt-5#fast", {
        inputPerMillion: 2.5,
        outputPerMillion: 20,
        currency: "USD",
      });
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "openai",
            message: { model: "gpt-5" },
            usage: { inputTokens: 1_000_000, outputTokens: 500_000, serviceTier: "priority" },
          },
        })
      );
      const [row] = service.rows();
      expect(row.priceKnown).toBe(true);
      expect(row.serviceTier).toBe("priority");
      expect(row.totalCost).toBeCloseTo(2.5 + 10, 12);
    });

    it("marks a fast call unknown-priced when its fast row lacks a cached-input rate", async () => {
      service.registerPrice("openai", "gpt-5", {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        cacheReadPerMillion: 0.125,
        currency: "USD",
      });
      service.registerPrice("openai", "gpt-5#fast", {
        inputPerMillion: 2.5,
        outputPerMillion: 20,
        currency: "USD",
      });
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "openai",
            message: { model: "gpt-5" },
            usage: {
              inputTokens: 600_000,
              outputTokens: 500_000,
              cacheReadTokens: 400_000,
              serviceTier: "priority",
            },
          },
        })
      );
      const [row] = service.rows();
      expect(row.priceKnown).toBe(false);
      expect(row.cacheReadCost).toBe(0);
      expect(row.totalCost).toBeCloseTo(11.5, 12);
    });

    it("keeps a base call known-priced when its base row lacks a cached-input rate", async () => {
      service.registerPrice("other", "base", {
        inputPerMillion: 1,
        outputPerMillion: 2,
        currency: "USD",
      });
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "other",
            message: { model: "base" },
            usage: {
              inputTokens: 1_000_000,
              outputTokens: 500_000,
              cacheReadTokens: 400_000,
              serviceTier: "default",
            },
          },
        })
      );
      const [row] = service.rows();
      expect(row.priceKnown).toBe(true);
      expect(row.totalCost).toBeCloseTo(2, 12);
    });

    it("charges the base price for a served tier that is not fast or priority", async () => {
      service.registerPrice("openai", "gpt-5", {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        cacheReadPerMillion: 0.125,
        currency: "USD",
      });
      let seq = 10;
      for (const tier of ["flex", "batch", "scale", "unknown-tier"]) {
        await bus.dispatch(
          SESSION_EVENT_CHANNEL,
          assistantEvent({
            event: { seq: ++seq },
            payload: {
              provider: "openai",
              message: { model: "gpt-5" },
              usage: {
                inputTokens: 1_000_000,
                outputTokens: 500_000,
                cacheReadTokens: 400_000,
                serviceTier: tier,
              },
            },
          })
        );
        const row = service.rows().at(-1)!;
        expect(row.serviceTier).toBe(tier);
        expect(row.priceKnown).toBe(true);
        expect(row.totalCost).toBeCloseTo(1.25 + 5 + 0.05, 12);
      }
    });

    it("prices cached tokens with the base row of the OpenAI model", async () => {
      service.registerPrice("openai", "gpt-5", {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        cacheReadPerMillion: 0.125,
        currency: "USD",
      });
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "openai",
            message: { model: "gpt-5" },
            usage: {
              inputTokens: 600_000,
              outputTokens: 500_000,
              cacheReadTokens: 400_000,
              serviceTier: "default",
            },
          },
        })
      );
      const row = service.rows().at(-1)!;
      expect(row.priceKnown).toBe(true);
      expect(row.cacheReadCost).toBeCloseTo(0.05, 12);
      expect(row.totalCost).toBeCloseTo(0.75 + 5 + 0.05, 12);
    });

    it("leaves a fast call unpriced when the cost has no fast price row", async () => {
      service.registerPrice("openai", "gpt-5", {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        currency: "USD",
      });
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "openai",
            message: { model: "gpt-5" },
            usage: { inputTokens: 1_000_000, outputTokens: 500_000, serviceTier: "fast" },
          },
        })
      );
      const [row] = service.rows();
      expect(row.priceKnown).toBe(false);
      expect(row.totalCost).toBe(0);
      expect(row.priceSnapshot).toBeUndefined();
    });

    it("charges the standard price when the provider served the standard tier", async () => {
      service.registerPrice("openai", "gpt-5", {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        currency: "USD",
      });
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          payload: {
            provider: "openai",
            message: { model: "gpt-5" },
            usage: { inputTokens: 1_000_000, outputTokens: 500_000, serviceTier: "default" },
          },
        })
      );
      const [row] = service.rows();
      expect(row.priceKnown).toBe(true);
      expect(row.totalCost).toBeCloseTo(1.25 + 5, 12);
    });

    it("ignores events that are not assistant messages or carry no usage/model", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, {
        type: "user/message",
        sessionId: "session-1",
        payload: { usage: { inputTokens: 10, outputTokens: 10 } },
      });
      await bus.dispatch(SESSION_EVENT_CHANNEL, {
        type: "assistant/message",
        sessionId: "session-1",
        payload: { message: { model: "deepseek-chat" } },
      });
      await bus.dispatch(SESSION_EVENT_CHANNEL, {
        type: "assistant/message",
        sessionId: "session-1",
        payload: { usage: { inputTokens: 10, outputTokens: 10 } },
      });

      expect(service.rows()).toHaveLength(0);
    });
  });

  describe("priceSnapshot projection (F5)", () => {
    it("projects only the rate fields and never extra pricing properties", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());

      const snapshot = service.rows()[0].priceSnapshot!;
      expect(Object.keys(snapshot).sort()).toEqual([
        "cacheReadPerMillion",
        "currency",
        "inputPerMillion",
        "outputPerMillion",
      ]);
      expect(snapshot).toEqual({
        inputPerMillion: 0.27,
        outputPerMillion: 1.1,
        cacheReadPerMillion: 0.07,
        currency: "USD",
      });
    });

    it("does not leak arbitrary properties passed alongside a price", () => {
      const row = service.record({
        provider: "leaky",
        model: "leaky-model",
        usage: { inputTokens: 1, outputTokens: 1 },
        pricing: {
          inputPerMillion: 1,
          outputPerMillion: 1,
          currency: "USD",
          apiKey: "sk-should-never-appear",
          secret: "do-not-publish",
        } as never,
      });

      expect(Object.keys(row.priceSnapshot!).sort()).toEqual([
        "currency",
        "inputPerMillion",
        "outputPerMillion",
      ]);
      expect(JSON.stringify(row.priceSnapshot)).not.toContain("sk-should-never");
      expect(JSON.stringify(row.priceSnapshot)).not.toContain("do-not-publish");
    });
  });

  describe("totals and session scoping", () => {
    it("aggregates totals across rows", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({ event: { seq: 2 } })
      );

      const totals = service.totals();
      expect(totals.calls).toBe(2);
      expect(totals.inputTokens).toBe(2000);
      expect(totals.outputTokens).toBe(4000);
      expect(totals.totalCost).toBeCloseTo(
        (2 * (1000 * 0.27 + 2000 * 1.1)) / 1_000_000,
        12
      );
      expect(totals.currency).toBe("USD");
    });

    it("filters rows and totals by session id", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());
      await bus.dispatch(
        SESSION_EVENT_CHANNEL,
        assistantEvent({
          event: { seq: 2, sessionId: "session-2" },
        })
      );

      expect(service.rows("session-1")).toHaveLength(1);
      expect(service.rows("session-2")).toHaveLength(1);
      expect(service.rows("missing")).toEqual([]);
      expect(service.totals("session-2").calls).toBe(1);
    });

    it("clears recorded rows", async () => {
      await bus.dispatch(SESSION_EVENT_CHANNEL, assistantEvent());
      expect(service.rows()).toHaveLength(1);
      service.clear();
      expect(service.rows()).toEqual([]);
      expect(service.totals().calls).toBe(0);
    });
  });

  describe("composability: disabling cost keeps runs working", () => {
    it("stops folding after dispose without throwing", async () => {
      service.dispose();
      const payload = assistantEvent();

      await expect(
        bus.dispatch(SESSION_EVENT_CHANNEL, payload)
      ).resolves.toBe(payload);
      await nextTick();
      expect(service.rows()).toHaveLength(0);
    });

    it("never throws into the bus when a row cannot be computed", async () => {
      await expect(
        bus.dispatch(
          SESSION_EVENT_CHANNEL,
          assistantEvent({
            payload: { usage: { inputTokens: "not-a-number", outputTokens: 1 } },
          })
        )
      ).resolves.toBeDefined();

      expect(service.rows()).toHaveLength(0);
      expect(service.errorsSeen()).toHaveLength(1);
    });
  });

  it("validates record input", () => {
    expect(() =>
      service.record({ provider: "", model: "m", usage: { inputTokens: 1, outputTokens: 1 } })
    ).toThrow();
    expect(() =>
      service.record({ provider: "p", model: "", usage: { inputTokens: 1, outputTokens: 1 } })
    ).toThrow();
    expect(() =>
      service.record({ provider: "p", model: "m", usage: undefined as never })
    ).toThrow();
  });

  it("rejects a provider without models", () => {
    expect(() =>
      service.registerProvider({ id: "", models: [] } as never)
    ).toThrow();
  });
});

describe("CostService.all (unit)", () => {
  let bus: EventBus;
  let alias: string;

  async function stored(): Promise<{
    sessions: SessionLogService;
    service: CostService;
  }> {
    if (!alias) {
      alias = `cost-all-${randomUUID()}`;
      const adapter = new RamAdapter({ user: "harness" }, alias);
      await adapter.initialize();
    }
    const sessions = {
      append: vi.fn(async () => undefined),
    } as unknown as SessionLogService;
    const service = new CostService();
    service.initialize({ bus, sessions, alias });
    return { sessions, service };
  }

  beforeEach(() => {
    resetSingleton("harness-cost");
    alias = "";
    bus = new EventBus();
    bus.clear();
  });

  afterEach(() => {
    bus.clear();
    resetSingleton("harness-cost");
    if (alias) Adapter.unregister(alias);
  });

  it("all has the stored rows and the new ones, once each", async () => {
    const first = await stored();
    const earlier = first.service.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 1000, outputTokens: 100 },
      pricing: { inputPerMillion: 1, outputPerMillion: 2, currency: "USD" },
      createdAt: new Date(2026, 11, 10, 12, 0).getTime(),
    });
    await first.service.dispose();

    const second = await stored();
    second.service.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 10, outputTokens: 1 },
      pricing: { inputPerMillion: 1, outputPerMillion: 2, currency: "USD" },
      createdAt: new Date(2026, 11, 11, 12, 0).getTime(),
    });
    const rows = await second.service.all();
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
    expect(rows.map((row) => row.id)).toContain(earlier.id);
    await second.service.dispose();
  });

  it("a row recorded while the store is read is there", async () => {
    const first = await stored();
    first.service.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 1000, outputTokens: 100 },
      pricing: { inputPerMillion: 1, outputPerMillion: 2, currency: "USD" },
      createdAt: new Date(2026, 11, 10, 12, 0).getTime(),
    });
    await first.service.dispose();

    const second = await stored();
    let release!: () => void;
    const paused = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = second.service.saved.bind(second.service);
    const spy = vi
      .spyOn(second.service, "saved")
      .mockImplementation(async (...args: any[]) => {
        await paused;
        return original(...(args as [any, any, any]));
      });
    const loading = second.service.all();
    const during = second.service.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 20, outputTokens: 2 },
      pricing: { inputPerMillion: 1, outputPerMillion: 2, currency: "USD" },
      createdAt: new Date(2026, 11, 11, 12, 0).getTime(),
    });
    release();
    const rows = await loading;
    spy.mockRestore();
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
    expect(rows.map((row) => row.id)).toContain(during.id);
    await second.service.dispose();
  });
});
