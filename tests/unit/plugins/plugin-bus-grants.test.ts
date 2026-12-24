import "reflect-metadata";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../src/shared/errors";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { createPluginContext } from "../../../src/backend/plugins/contributions/context";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { describe, it, expect } from "vitest";

const PLUGIN_ID = "demo";

function createContextWithBus(): {
  ctx: ReturnType<typeof createPluginContext>;
  bus: EventBus;
} {
  const bus = new EventBus();
  const contributions = new ContributionRegistry();
  const base = {
    bus,
    registry: {} as any,
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
    effect: () => undefined,
  } as unknown as BundleContext;
  return {
    ctx: createPluginContext(base, contributions, PLUGIN_ID),
    bus,
  };
}

function createContext(): ReturnType<typeof createPluginContext> {
  return createContextWithBus().ctx;
}

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

describe("createPluginContext: plugin event bus grants", () => {
  it("does not expose the core bus clear() escape hatch", () => {
    const ctx = createContext();
    expect((ctx.bus as any).clear).toBeUndefined();
  });

  it("denies dispatching core channels with a 403 PluginChannelError", () => {
    const ctx = createContext();
    const error = capture(() => ctx.bus.dispatch("agent/request", {}));
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(403);
    expect((error as Error).message).toContain("plugin:demo");
    expect((error as Error).message).toContain("own channel namespace");
  });

  it("denies observing core channels with a 403 PluginChannelError", () => {
    const ctx = createContext();
    const error = capture(() => ctx.bus.observable("session/event"));
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(403);
  });

  it("denies emitting on core channels", () => {
    const ctx = createContext();
    const error = capture(() => ctx.bus.emit("agent/request", {}));
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(403);
  });

  it("allows dispatch and observation inside its own plugin channel namespace", async () => {
    const ctx = createContext();
    const received: unknown[] = [];
    const dispose = ctx.bus.register("plugin:demo/custom", "emit", (payload) => {
      received.push(payload);
    });
    try {
      await ctx.bus.dispatch("plugin:demo/custom", { hello: "world" });
      expect(received).toEqual([{ hello: "world" }]);
      expect(ctx.bus.observable("plugin:demo/custom")).toBeDefined();
    } finally {
      dispose();
    }
  });

  it("still allows register listeners on core channels and disposal removes them", async () => {
    const { ctx, bus } = createContextWithBus();
    const received: unknown[] = [];
    const dispose = ctx.bus.register("agent/request", "emit", (payload) => {
      received.push(payload);
    });
    expect(typeof dispose).toBe("function");
    await bus.dispatch("agent/request", { hello: "core" });
    expect(received).toEqual([{ hello: "core" }]);
    dispose();
    await bus.dispatch("agent/request", { hello: "after" });
    expect(received).toEqual([{ hello: "core" }]);
  });

  it("allows on() on core channels and removes the listener when disposed", async () => {
    const { ctx, bus } = createContextWithBus();
    const received: unknown[] = [];
    const dispose = ctx.bus.on("step/start", (payload) => {
      received.push(payload);
    });
    expect(typeof dispose).toBe("function");
    await bus.dispatch("step/start", { step: 1 });
    expect(received).toEqual([{ step: 1 }]);
    dispose();
    await bus.dispatch("step/start", { step: 2 });
    expect(received).toEqual([{ step: 1 }]);
  });
});
