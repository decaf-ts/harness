import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { HarnessError } from "../../../src/shared/errors";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import {
  normalizePluginCapabilities,
  restrictBundleContext,
  unknownPluginCapabilities,
} from "../../../src/backend/plugins/capabilities";
import { createPluginContext } from "../../../src/backend/plugins/contributions/context";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import {
  cleanupWp2Harness,
  createWp2Harness,
  makeContextFactory,
  uniqueName,
  writeFixturePlugin,
} from "./wp2-support";
import { describe, it, expect, vi } from "vitest";

function capture(action: () => unknown): unknown {
  try {
    action();
  } catch (error: unknown) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

function expectCapabilityDenied(error: unknown, pattern?: RegExp): void {
  expect(error).toBeInstanceOf(HarnessError);
  expect((error as HarnessError).code).toBe(403);
  if (pattern) expect((error as Error).message).toMatch(pattern);
}

function expectRejected(action: () => unknown, pattern?: RegExp): void {
  const error = capture(action);
  expect(error).toBeInstanceOf(HarnessError);
  if (pattern) expect((error as Error).message).toMatch(pattern);
}

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function surfaceContext() {
  const servicesProvide = vi.fn(() => () => undefined);
  const registerService = vi.fn(() => () => undefined);
  const provide = vi.fn(() => () => undefined);
  const mysterySurface = vi.fn(() => "should-not-run");
  const context = {
    plugin: { name: "capability-surface-plugin" },
    config: { endpoint: "https://example.test" },
    effect: vi.fn(() => undefined),
    registerService,
    provide,
    services: { provide: servicesProvide },
    mysterySurface,
  } as unknown as BundleContext;
  return {
    context,
    servicesProvide,
    registerService,
    provide,
    mysterySurface,
  };
}

describe("plugin capability and service-key enforcement (D6)", () => {
  it("denies registerService, provide, and services.provide without the services capability and denies unlisted surfaces by default", () => {
    const { context, servicesProvide, registerService, provide, mysterySurface } =
      surfaceContext();
    const restricted = restrictBundleContext(context, new Set(["panels"]));

    expectCapabilityDenied(
      capture(() => (restricted as any).registerService("d6-service", {})),
      /requires one of the declared/
    );
    expectCapabilityDenied(
      capture(() => (restricted as any).provide("d6-service", {})),
      /requires one of the declared/
    );
    expectCapabilityDenied(
      capture(() => (restricted as any).services.provide("d6-service", {})),
      /requires one of the declared/
    );
    expect(registerService).not.toHaveBeenCalled();
    expect(servicesProvide).not.toHaveBeenCalled();
    expect(provide).not.toHaveBeenCalled();

    expectCapabilityDenied(
      capture(() => (restricted as any).mysterySurface("value")),
      /is not available to capability-restricted plugins/
    );
    expectCapabilityDenied(
      capture(() => (restricted as any).mysterySurface.anything()),
      /is not available to capability-restricted plugins/
    );
    const descriptor = Object.getOwnPropertyDescriptor(
      restricted,
      "mysterySurface"
    );
    expect(descriptor?.value).toBeDefined();
    expectCapabilityDenied(
      capture(() => descriptor!.value("value")),
      /is not available to capability-restricted plugins/
    );
    expect(mysterySurface).not.toHaveBeenCalled();

    expect((restricted as any).plugin).toBe((context as any).plugin);
    expect((restricted as any).config).toBe((context as any).config);
    expect((restricted as any).effect).toBe((context as any).effect);
  });

  it("allows service surfaces and value patterns only when the services capability is granted, while unlisted surfaces stay denied", () => {
    const { context, servicesProvide, registerService, mysterySurface } =
      surfaceContext();
    const restricted = restrictBundleContext(context, new Set(["services"]));

    expect((restricted as any).registerService).toBe(registerService);
    expect((restricted as any).services.provide).toBe(servicesProvide);
    (restricted as any).registerService("allowed-service", { marker: true });
    (restricted as any).services.provide("allowed-service", { marker: true });
    expect(registerService).toHaveBeenCalledTimes(1);
    expect(servicesProvide).toHaveBeenCalledTimes(1);
    expect((restricted as any).mysterySurface).not.toBe(mysterySurface);
    expectCapabilityDenied(
      capture(() => (restricted as any).mysterySurface("value")),
      /is not available to capability-restricted plugins/
    );
  });

  it("gates the control surface behind the control capability, accepts its aliases, and rejects unknown capability names", () => {
    const control = { registerSurface: vi.fn(() => () => undefined) };
    const context = {
      plugin: { name: "control-surface-plugin" },
      control,
      mysterySurface: vi.fn(),
    } as unknown as BundleContext;

    const denied = restrictBundleContext(context, normalizePluginCapabilities([]));
    expect(denied.control).not.toBe(control);
    expectCapabilityDenied(
      capture(() => denied.control!.registerSurface!({ id: "usage" })),
      /"control" requires one of the declared capabilities: control/
    );
    expect(control.registerSurface).not.toHaveBeenCalled();

    const granted = restrictBundleContext(
      context,
      normalizePluginCapabilities(["controls", "control-surface"])
    );
    expect(granted.control).toBe(control);
    granted.control!.registerSurface!({ id: "usage" });
    expect(control.registerSurface).toHaveBeenCalledWith({ id: "usage" });
    expect(
      [...normalizePluginCapabilities(["control", "control-surface"])]
    ).toEqual(["control"]);
    expect(unknownPluginCapabilities(["control", "bogus", "controls"])).toEqual([
      "bogus",
    ]);
  });

  it("HarnessRegistry.provide rejects protected and malformed keys while keeping allowed keys functional", () => {
    const registry = new HarnessRegistry();
    const protectedKeys = [
      "guard",
      "guards",
      "secrets",
      "approval",
      "approval-broker",
      "credentials",
      "plugin-loader",
      "config",
      "Config",
      "audit",
      "creator-policy",
    ];
    for (const key of protectedKeys) {
      expectCapabilityDenied(
        capture(() => registry.provide(key, { marker: key }, "owner")),
        /protected/i
      );
    }

    const malformedKeys = [
      "bad key",
      "bad/key",
      "__proto__",
      "prototype",
      "constructor",
      "x".repeat(129),
      "bad\u0000key",
    ];
    for (const key of malformedKeys) {
      expectCapabilityDenied(
        capture(() => registry.provide(key, { marker: key }, "owner")),
        /namespace/i
      );
    }
    expectRejected(() => registry.provide("", {}, "owner"));
    expectRejected(() => registry.provide("   ", {}, "owner"));

    const key = uniqueName("d6-registry-allowed");
    const dispose = registry.provide(key, { marker: "ok" }, "owner");
    expect(registry.resolveService(key)).toEqual({ marker: "ok" });
    expect(registry.hasService(key)).toBe(true);
    dispose();
    expect(registry.hasService(key)).toBe(false);
  });

  it("plugin contexts reject protected, seam, reserved, harness-, and malformed service keys across registerService/services.provide/scoped/hybrid surfaces", async () => {
    const harness = createWp2Harness();
    try {
      const base = makeContextFactory(harness)({
        name: "d6-plugin",
      } as InstalledPlugin);
      const context = createPluginContext(
        base,
        harness.contributions,
        "d6-plugin"
      ) as unknown as Record<string, any>;

      const protectedKeys = [
        "guard",
        "secrets",
        "approval",
        "credentials",
        "config",
      ];
      const seamKeys = ["tools", "prompts", "llm", "sessions", "agents"];
      const reservedKeys = [
        "plugins",
        "pluginWatcher",
        "bus",
        "registry",
        "commands",
        "services",
        "provide",
        "registerService",
        "scope",
        "contributions",
        "pluginHttp",
        "skillCatalog",
        "skills",
      ];
      const harnessKeys = ["harness-tools", "harness-custom-service"];
      const malformedKeys = [
        "__proto__",
        "prototype",
        "constructor",
        "bad key",
        "bad/key",
        "-leading-dash",
      ];
      const rejected = [
        ...protectedKeys,
        ...seamKeys,
        ...reservedKeys,
        ...harnessKeys,
        ...malformedKeys,
      ];

      const notRejected: string[] = [];
      for (const key of rejected) {
        for (const [surface, action] of [
          ["registerService", () => context.registerService(key, { marker: key })],
          ["services.provide", () => context.services.provide(key, { marker: key })],
        ] as const) {
          try {
            action();
            notRejected.push(`${surface}:${key}`);
          } catch (error: unknown) {
            if (
              !(error instanceof HarnessError) ||
              error.code !== 403 ||
              !/protected|reserved|namespace/i.test(error.message)
            ) {
              notRejected.push(`${surface}:${key}:${String(error)}`);
            }
          }
        }
      }
      expect(notRejected).toEqual([]);

      expectRejected(() => context.registerService("", {}));
      expectCapabilityDenied(
        capture(() => context.extend({}).services.provide("guard", {})),
        /protected/i
      );
      expectCapabilityDenied(
        capture(() => context.extend({}).services.provide("harness-x", {})),
        /reserved/i
      );
      for (const key of ["secrets", "tools", "harness-x", "bad key", "__proto__"]) {
        expectCapabilityDenied(
          capture(() => context.registry.provide(key, { marker: key })),
          /protected|reserved|namespace/i
        );
      }

      const allowedKey = uniqueName("d6-context-service");
      const dispose = context.registerService(allowedKey, { marker: "ok" });
      expect(harness.registry.resolveService(allowedKey)).toEqual({ marker: "ok" });
      dispose();

      const child = context.extend({});
      const scopedKey = uniqueName("d6-scoped-service");
      const disposeScoped = child.services.provide(scopedKey, { marker: "scoped" });
      expect(child.resolve(scopedKey)).toEqual({ marker: "scoped" });
      disposeScoped();

      const hybridKey = uniqueName("d6-hybrid-service");
      const disposeHybrid = context.registry.provide(hybridKey, { marker: "hybrid" });
      expect(harness.registry.resolveService(hybridKey)).toEqual({ marker: "hybrid" });
      expect(harness.registry.serviceProviders(hybridKey)[0]?.owner).toBe("d6-plugin");
      disposeHybrid();
    } finally {
      await cleanupWp2Harness(harness);
    }
  });

  it("a v2 plugin without services capability fails activation when calling ctx.registerService or ctx.services.provide", async () => {
    const base = await tempDir("harness-d6-activation-");
    const pluginsRoot = join(base, "plugins");
    const installRoot = join(base, "install");
    await mkdir(pluginsRoot, { recursive: true });
    await mkdir(installRoot, { recursive: true });
    const harness = createWp2Harness();
    try {
      const registerPlugin = uniqueName("d6-missing-services-register");
      const registerServiceKey = `d6-register-denied-${randomUUID().replace(/-/g, "")}`;
      const providePlugin = uniqueName("d6-missing-services-provide");
      const provideServiceKey = `d6-provide-denied-${randomUUID().replace(/-/g, "")}`;
      await writeFixturePlugin(pluginsRoot, registerPlugin, {
        capabilities: ["tools"],
        bundleSource: `export const bundles = [{
  name: "d6-register-bundle",
  register(ctx) {
    ctx.registerService(${JSON.stringify(registerServiceKey)}, { marker: true });
  },
}];\n`,
      });
      await writeFixturePlugin(pluginsRoot, providePlugin, {
        capabilities: ["tools"],
        bundleSource: `export const bundles = [{
  name: "d6-provide-bundle",
  register(ctx) {
    ctx.services.provide(${JSON.stringify(provideServiceKey)}, { marker: true });
  },
}];\n`,
      });

      harness.loader.initialize(
        {
          roots: [pluginsRoot],
          installRoot,
          enabled: [],
          contributions: harness.contributions,
        },
        makeContextFactory(harness),
        harness.registry
      );
      await harness.loader.status();

      await expect(harness.loader.activate(registerPlugin)).rejects.toBeInstanceOf(
        Error
      );
      await expect(harness.loader.activate(providePlugin)).rejects.toBeInstanceOf(
        Error
      );

      const statuses = await harness.loader.status();
      const registerStatus = statuses.find((entry) => entry.name === registerPlugin);
      const provideStatus = statuses.find((entry) => entry.name === providePlugin);
      expect(registerStatus?.enabled).toBe(false);
      expect(provideStatus?.enabled).toBe(false);
      expect(registerStatus?.error).toMatch(/capabilit/i);
      expect(provideStatus?.error).toMatch(/capabilit/i);
      expect(hasControlCharacters(registerStatus?.error ?? "")).toBe(false);
      expect(hasControlCharacters(provideStatus?.error ?? "")).toBe(false);
      expect(harness.registry.hasService(registerServiceKey)).toBe(false);
      expect(harness.registry.hasService(provideServiceKey)).toBe(false);
      expect(harness.contributions.surfaces(registerPlugin as any)).toEqual([]);
      expect(harness.contributions.surfaces(providePlugin as any)).toEqual([]);
    } finally {
      await cleanupWp2Harness(harness);
      await removeDir(base);
    }
  });
});
