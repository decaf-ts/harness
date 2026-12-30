import "reflect-metadata";
import { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { restrictBundleContext } from "../../../../src/backend/plugins/capabilities";
import type { BundleContext } from "../../../../src/backend/plugins/types";
import { describe, expect, it, vi } from "vitest";
import {
  HookBridgeService,
  type HookBridgeDependencies,
} from "../../../../plugins/hooks/src/backend/services/HookBridgeService";

function dependencies(
  registry: { register: ReturnType<typeof vi.fn> }
): HookBridgeDependencies {
  return {
    bus: { register: () => () => undefined },
    sessions: {
      history: async () => [],
      getSession: async () => undefined,
      append: async () => undefined,
    },
    tools: { settings: () => ({}) },
    subprocess: {} as never,
    redaction: { scrub: (text: string) => text },
    trustStore: { isTrusted: () => false },
    sessionEventTypes: registry as never,
    getSettings: () => ({}) as never,
    workspaceRoot: () => "/tmp",
  };
}

describe("HookBridgeService session event type registration", () => {
  it("registers hook/invoked and hook/result on the host registry", async () => {
    const registry = { register: vi.fn(() => () => undefined) };
    const bridge = new HookBridgeService();
    const dispose = await bridge.initialize(
      dependencies(registry),
      new Context().accumulate({ logger: Logging.get() })
    );
    expect(registry.register).toHaveBeenCalledWith(
      expect.objectContaining({ type: "hook/invoked" })
    );
    expect(registry.register).toHaveBeenCalledWith(
      expect.objectContaining({ type: "hook/result" })
    );
    await dispose();
  });

  it("is exposed to a bundled context under the events capability", () => {
    const registry = { register: vi.fn(() => () => undefined) };
    const context = { sessionEventTypes: registry } as unknown as BundleContext;
    const allowed = restrictBundleContext(context, new Set(["events"]));
    expect(allowed.sessionEventTypes).toBe(registry);
    const denied = restrictBundleContext(context, new Set(["tools"]));
    expect(() => denied.sessionEventTypes?.register({ type: "x" })).toThrow(
      /PluginCapabilityError|not available|requires one of the declared/
    );
  });
});
