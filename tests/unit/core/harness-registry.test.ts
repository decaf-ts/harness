import "reflect-metadata";
import {
  HARNESS_CAPABILITY_REGISTERED_EVENT,
  HarnessRegistry,
  type CapabilityRegisteredPayload,
  type HarnessCapability,
} from "../../../src/backend/core/registry/HarnessRegistry";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { HarnessError } from "../../../src/shared/errors";
import { nextTick } from "./helpers";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("HarnessRegistry", () => {
  let bus: EventBus;
  let registry: HarnessRegistry;
  const disposers: Array<() => void> = [];

  const bind = <T>(capability: HarnessCapability, instance: T): (() => void) => {
    const dispose = registry.register(capability, instance);
    disposers.push(dispose);
    return dispose;
  };

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
    registry = new HarnessRegistry();
  });

  afterEach(() => {
    while (disposers.length) disposers.pop()!();
    bus.clear();
  });

  it("is the shared harness-registry singleton", () => {
    expect(new HarnessRegistry()).toBe(registry);
  });

  it("resolves sessions() to the shared SessionLogService instance", () => {
    const sessions = registry.sessions<SessionLogService>();

    expect(sessions).toBe(new SessionLogService());
    expect(registry.resolve("sessions")).toBe(sessions);
    expect(registry.has("sessions")).toBe(true);
  });

  it("resolves every typed getter from an explicit registration", () => {
    const mocks = {
      tools: { kind: "tools" },
      llm: { kind: "llm" },
      skills: { kind: "skills" },
      prompts: { kind: "prompts" },
      agents: { kind: "agents" },
    } as const;

    for (const [capability, instance] of Object.entries(mocks)) {
      bind(capability as HarnessCapability, instance);
    }

    expect(registry.tools()).toBe(mocks.tools);
    expect(registry.llm()).toBe(mocks.llm);
    expect(registry.skills()).toBe(mocks.skills);
    expect(registry.prompts()).toBe(mocks.prompts);
    expect(registry.agents()).toBe(mocks.agents);
    expect(registry.has("tools")).toBe(true);
  });

  it("disposing an explicit registration restores the previous binding", () => {
    const injected = registry.sessions<SessionLogService>();
    const first = { kind: "first" };
    const second = { kind: "second" };

    const disposeFirst = bind("sessions", first);
    expect(registry.sessions()).toBe(first);

    const disposeSecond = bind("sessions", second);
    expect(registry.sessions()).toBe(second);

    disposeSecond();
    expect(registry.sessions()).toBe(first);

    disposeFirst();
    expect(registry.sessions()).toBe(injected);
  });

  it("disposing an explicit registration removes a capability with no injectable backing", () => {
    expect(registry.has("agents")).toBe(false);
    expect(() => registry.agents()).toThrow(HarnessError);

    const instance = { kind: "agents" };
    const dispose = bind("agents", instance);

    expect(registry.has("agents")).toBe(true);
    expect(registry.agents()).toBe(instance);

    dispose();
    expect(registry.has("agents")).toBe(false);
    expect(() => registry.agents()).toThrow(HarnessError);
  });

  it("throws a HarnessError for a missing capability before any injectable exists", () => {
    expect(registry.has("tools")).toBe(false);
    expect(() => registry.tools()).toThrow(HarnessError);

    let captured: unknown;
    try {
      registry.resolve("tools");
    } catch (error: unknown) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(HarnessError);
    expect((captured as Error).message).toContain("harness-tools");
  });

  it("rejects unknown capabilities", () => {
    const bogus = "bogus" as unknown as HarnessCapability;

    expect(registry.has(bogus)).toBe(false);
    expect(() => registry.register(bogus, {})).toThrow(HarnessError);
    expect(() => registry.resolve(bogus)).toThrow(HarnessError);
  });

  it("rejects an empty implementation", () => {
    expect(() => registry.register("skills", undefined)).toThrow(HarnessError);
    expect(registry.has("skills")).toBe(false);
  });

  it("publishes registry/capability-registered on the event bus", async () => {
    const received: CapabilityRegisteredPayload[] = [];
    const subscription = bus
      .observable<CapabilityRegisteredPayload>(HARNESS_CAPABILITY_REGISTERED_EVENT)
      .subscribe((payload) => received.push(payload));
    const instance = { kind: "skills" };

    const dispose = bind("skills", instance);
    await nextTick();

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({ capability: "skills", instance });
    expect(received[0].instance).toBe(instance);

    dispose();
    subscription.unsubscribe();
  });

  it("bus is the shared harness-event-bus service", () => {
    expect((registry as unknown as { bus: EventBus }).bus).toBe(bus);
  });
});
