import "reflect-metadata";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../../src/shared/errors";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  LLM_FALLBACK_CHANNEL,
  LLM_FALLBACK_EVENT_TYPE,
  LlmRoutingService,
} from "../../../../src/backend/core/ai/routing/LlmRoutingService";
import type {
  LlmModelProviderDescriptor,
  LlmSelection,
} from "../../../../src/backend/core/ai/models";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const provider = (
  id: string,
  models: string[],
  defaultModel?: string
): LlmModelProviderDescriptor => ({
  id,
  models: models.map((model) => ({ model })),
  ...(defaultModel ? { defaultModel } : {}),
});

function selection(sel: LlmSelection): string {
  return `${sel.role}:${sel.provider}/${sel.model}`;
}

function resetRoutingService(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for("harness-ai-routing")];
  if (entry) entry.instance = undefined;
}

describe("LlmRoutingService (unit)", () => {
  let bus: EventBus;
  let frames: Array<Record<string, any>>;
  let appended: Array<{ sessionId: string; type: string; payload: any }>;
  let sessions: SessionLogService;
  let service: LlmRoutingService;
  let disposeRouting: () => void;

  beforeEach(() => {
    resetRoutingService();
    bus = new EventBus();
    bus.clear();
    frames = [];
    appended = [];
    bus.register(LLM_FALLBACK_CHANNEL, "emit", (payload: any) => {
      frames.push(payload);
    });
    sessions = {
      append: vi.fn(
        async (sessionId: string, type: string, payload: any) => {
          appended.push({ sessionId, type, payload });
          return payload;
        }
      ),
    } as unknown as SessionLogService;
    service = new LlmRoutingService();
    disposeRouting = service.initialize({ bus, sessions });
    service.registerProvider(provider("global", ["g1", "g2"], "g1"));
    service.registerProvider(provider("agent", ["a1", "a2"], "a1"));
    service.registerProvider(provider("blockprovider", ["b1"], "b1"));
  });

  afterEach(() => {
    disposeRouting();
    service.dispose();
    bus.clear();
    resetRoutingService();
  });

  describe("global -> agent -> block precedence merge", () => {
    it("uses the global policy when no scopes are supplied", () => {
      service.setGlobalPolicy({ primary: { provider: "global", model: "g2" } });

      expect(service.resolve("primary")).toEqual({
        provider: "global",
        model: "g2",
        role: "primary",
      });
    });

    it("lets agent and block layers override provider and model field-by-field", () => {
      service.setGlobalPolicy({ primary: { provider: "global", model: "g1" } });
      service.registerAgentPolicy("agent-1", {
        primary: { provider: "agent" },
      });
      service.registerBlockPolicy("block-1", { primary: { model: "b1" } });

      expect(
        service.resolve("primary", { agentId: "agent-1", blockId: "block-1" })
      ).toEqual({ provider: "agent", model: "b1", role: "primary" });
    });

    it("keeps the global model when the agent layer overrides only the provider", () => {
      service.setGlobalPolicy({ primary: { provider: "global", model: "g1" } });
      service.registerAgentPolicy("agent-1", {
        primary: { provider: "agent" },
      });

      expect(service.resolve("primary", { agentId: "agent-1" })).toEqual({
        provider: "agent",
        model: "g1",
        role: "primary",
      });
    });

    it("falls back to the provider default model when no layer sets a model", () => {
      service.setGlobalPolicy({ primary: { provider: "agent" } });

      expect(service.resolve("primary")).toEqual({
        provider: "agent",
        model: "a1",
        role: "primary",
      });
    });

    it("ignores an unknown agent or block scope", () => {
      service.setGlobalPolicy({ primary: { provider: "global", model: "g1" } });

      expect(
        service.resolve("primary", {
          agentId: "missing",
          blockId: "missing",
        })
      ).toMatchObject({ provider: "global", model: "g1" });
    });

    it("stops applying a scoped policy once its disposer runs", () => {
      service.setGlobalPolicy({ primary: { provider: "global", model: "g1" } });
      const off = service.registerAgentPolicy("agent-1", {
        primary: { provider: "agent" },
      });
      expect(service.resolve("primary", { agentId: "agent-1" }).provider).toBe(
        "agent"
      );

      off();
      expect(service.resolve("primary", { agentId: "agent-1" }).provider).toBe(
        "global"
      );
    });

    it("rejects an unknown model role", () => {
      expect(() => service.resolve("turbo" as never)).toThrow(HarnessError);
    });
  });

  describe("primary -> cheap -> fallback chain", () => {
    beforeEach(() => {
      service.setGlobalPolicy({
        primary: { provider: "global", model: "g1" },
        cheap: { provider: "agent", model: "a1" },
        fallback: { provider: "blockprovider", model: "b1" },
      });
    });

    it("walks the full chain from primary", () => {
      expect(service.chain("primary").map(selection)).toEqual([
        "primary:global/g1",
        "cheap:agent/a1",
        "fallback:blockprovider/b1",
      ]);
    });

    it("starts from the requested role", () => {
      expect(service.chain("cheap").map(selection)).toEqual([
        "cheap:agent/a1",
        "fallback:blockprovider/b1",
      ]);
      expect(service.chain("fallback").map(selection)).toEqual([
        "fallback:blockprovider/b1",
      ]);
    });

    it("deduplicates candidates that resolve to the same provider/model", () => {
      service.setGlobalPolicy({
        primary: { provider: "global", model: "g1" },
        cheap: { provider: "global", model: "g1" },
        fallback: { provider: "blockprovider", model: "b1" },
      });

      expect(service.chain("primary").map(selection)).toEqual([
        "primary:global/g1",
        "fallback:blockprovider/b1",
      ]);
    });

    it("omits unconfigured roles from the plan but requires a primary", () => {
      service.setGlobalPolicy({ primary: { provider: "global", model: "g1" } });

      expect(service.plan()).toEqual({
        primary: { provider: "global", model: "g1", role: "primary" },
      });

      service.setGlobalPolicy({});
      expect(() => service.plan()).toThrow(HarnessError);
    });

    it("throws when no candidate is available for the chain", () => {
      service.setGlobalPolicy({});
      expect(() => service.chain("cheap")).toThrow(HarnessError);
    });
  });

  describe("executeWithFallback", () => {
    beforeEach(() => {
      service.setGlobalPolicy({
        primary: { provider: "global", model: "g1" },
        cheap: { provider: "agent", model: "a1" },
        fallback: { provider: "blockprovider", model: "b1" },
      });
    });

    it("forces a rate-limit fallback and records the trigger, session event, and bus frame", async () => {
      const attempted: string[] = [];
      const rawError =
        "429 rate limit exceeded for Bearer sk-live-abc.def.ghi with key sk-proj-abcdef123456 at https://user:pass@api.example.com/v1?api_key=super-secret#frag";

      const result = await service.executeWithFallback({
        requestedRole: "primary",
        sessionId: "session-1",
        agentId: "agent-1",
        blockId: "block-1",
        execute: async (sel) => {
          attempted.push(selection(sel));
          if (sel.role === "primary") throw new Error(rawError);
          return `served:${sel.role}`;
        },
      });

      expect(result.result).toBe("served:cheap");
      expect(result.selection).toMatchObject({
        provider: "agent",
        model: "a1",
        role: "cheap",
      });
      expect(attempted).toEqual([
        "primary:global/g1",
        "cheap:agent/a1",
      ]);

      expect(result.triggers).toHaveLength(1);
      const trigger = result.triggers[0];
      expect(trigger).toMatchObject({
        sessionId: "session-1",
        agentId: "agent-1",
        blockId: "block-1",
        requestedRole: "primary",
        reason: "rate-limit",
        from: { provider: "global", model: "g1", role: "primary" },
        to: { provider: "agent", model: "a1", role: "cheap" },
      });
      expect(trigger.detail).toBeDefined();
      expectRedacted(trigger.detail);

      expect(appended).toHaveLength(1);
      expect(appended[0].sessionId).toBe("session-1");
      expect(appended[0].type).toBe(LLM_FALLBACK_EVENT_TYPE);
      expect(appended[0].payload).toMatchObject({
        requestedRole: "primary",
        reason: "rate-limit",
        agentId: "agent-1",
        blockId: "block-1",
      });
      expectRedacted(appended[0].payload.detail);

      expect(frames).toHaveLength(1);
      expect(frames[0]).toMatchObject({
        requestedRole: "primary",
        reason: "rate-limit",
        from: { provider: "global", model: "g1" },
        to: { provider: "agent", model: "a1" },
      });
      expectRedacted(frames[0].detail);
    });

    it("classifies a 503/timeout as unavailable and an unknown error as error", async () => {
      const run = (message: string) =>
        service.executeWithFallback({
          requestedRole: "primary",
          execute: async (sel) => {
            if (sel.role === "primary") throw new Error(message);
            return sel.role;
          },
        });

      expect((await run("503 upstream unavailable")).triggers[0].reason).toBe(
        "unavailable"
      );
      expect((await run("timeout after 30s")).triggers[0].reason).toBe(
        "unavailable"
      );
      expect((await run("boom")).triggers[0].reason).toBe("error");
    });

    it("honours an explicit fallback reason override", async () => {
      const result = await service.executeWithFallback({
        requestedRole: "primary",
        reason: "manual",
        execute: async (sel) => {
          if (sel.role === "primary") throw new Error("429 rate limit");
          return sel.role;
        },
      });

      expect(result.triggers[0].reason).toBe("manual");
    });

    it("never records a session event when no session id is supplied", async () => {
      await service.executeWithFallback({
        requestedRole: "primary",
        execute: async (sel) => {
          if (sel.role === "primary") throw new Error("429 rate limit");
          return sel.role;
        },
      });

      expect(appended).toHaveLength(0);
      expect(frames).toHaveLength(1);
    });

    it("throws a HarnessError when every candidate fails", async () => {
      const error = await service
        .executeWithFallback({
          requestedRole: "primary",
          execute: async () => {
            throw new Error("429 rate limit everywhere");
          },
        })
        .catch((err) => err);

      expect(error).toBeInstanceOf(HarnessError);
      expect((error as HarnessError).message).toMatch(
        /All LLM routing candidates failed/
      );
      expect(frames).toHaveLength(2);
    });

    it("returns the requested selection when primary succeeds with no fallback", async () => {
      const result = await service.executeWithFallback({
        requestedRole: "primary",
        execute: async (sel) => selection(sel),
      });

      expect(result.result).toBe("primary:global/g1");
      expect(result.triggers).toEqual([]);
      expect(appended).toHaveLength(0);
      expect(frames).toHaveLength(0);
    });
  });

  describe("executeWithFallback with reserves", () => {
    it("tries the primary selection, then each reserve in order without repeats", async () => {
      service.setGlobalPolicy({});
      const attempted: string[] = [];
      const result = await service.executeWithFallback({
        selection: { provider: "global", model: "g1", role: "primary" },
        reserves: [
          { provider: "global", model: "g1" },
          { provider: "agent", model: "a1" },
          { provider: "agent", model: "a1" },
          { provider: "global", model: "g2" },
        ],
        execute: async (sel) => {
          attempted.push(selection(sel));
          if (sel.model !== "g2") throw new Error("provider unavailable");
          return "served";
        },
      });

      expect(attempted).toEqual([
        "primary:global/g1",
        "cheap:agent/a1",
        "fallback:global/g2",
      ]);
      expect(result.result).toBe("served");
      expect(result.selection).toMatchObject({
        provider: "global",
        model: "g2",
      });
      expect(result.triggers).toHaveLength(2);
      expect(result.triggers[0].from).toMatchObject({
        provider: "global",
        model: "g1",
      });
      expect(result.triggers[1].to).toMatchObject({
        provider: "global",
        model: "g2",
      });
    });

    it("replaces the role chain when reserves are supplied", async () => {
      expect(() => service.chain("primary")).toThrow(HarnessError);
      const attempted: string[] = [];
      const result = await service.executeWithFallback({
        selection: { provider: "global", model: "g1", role: "primary" },
        reserves: [{ provider: "agent", model: "a1" }],
        execute: async (sel) => {
          attempted.push(selection(sel));
          if (sel.role === "primary") throw new Error("provider unavailable");
          return "served";
        },
      });

      expect(attempted).toEqual(["primary:global/g1", "cheap:agent/a1"]);
      expect(result.result).toBe("served");
      expect(result.triggers).toHaveLength(1);
    });
  });

  it("validates registered providers", () => {
    expect(() =>
      service.registerProvider({ id: "", models: [] } as never)
    ).toThrow(HarnessError);
    expect(() =>
      service.registerProvider({ id: "x", models: undefined } as never)
    ).toThrow(HarnessError);
  });

  it("validates agent and block scope ids", () => {
    expect(() => service.registerAgentPolicy("", {})).toThrow(HarnessError);
    expect(() => service.registerBlockPolicy("", {})).toThrow(HarnessError);
  });
});

const FORBIDDEN = [
  "sk-live-abc",
  "sk-proj-abcdef123456",
  "user:pass",
  "api_key=super-secret",
  "super-secret",
  "#frag",
];

function expectRedacted(detail: string | undefined): void {
  expect(typeof detail).toBe("string");
  for (const token of FORBIDDEN) {
    expect(detail).not.toContain(token);
  }
  expect(detail).toContain("api.example.com");
}
