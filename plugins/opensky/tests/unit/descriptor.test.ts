import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_DESKTOP_RUNNER,
  DESKTOP_EVENT_NAMES,
  DESKTOP_GUARD_EFFECTS,
  DESKTOP_GUARD_REQUIRES_APPROVAL,
  DESKTOP_GUARD_RISKS,
  DESKTOP_OP_NAMES,
  DESKTOP_PRIVILEGE_MODE,
  DESKTOP_SURFACE_DESCRIPTOR,
  OPENSKY_DEPENDS_ON,
  OPENSKY_PLUGIN_ID,
  OPENSKY_PROVIDER_ID,
  UnavailableDesktopRunner,
  assertDesktopHostGates,
  createDesktopSurfaceDescriptor,
  createDesktopGuardAdapter,
  desktopGuardEffectFor,
  desktopGuardRequiresApproval,
  desktopGuardRiskFor,
  registerOpenSkySurface,
} from "../../src/index.js";
import {
  captureRejection,
  captureThrow,
  createFakeControl,
  createRecordingRunner,
} from "./support.js";

describe("OpenSky desktop surface descriptor", () => {
  it("registers only the desktop surface with the OpenSky provider metadata", () => {
    const descriptor = createDesktopSurfaceDescriptor();
    expect(descriptor.id).toBe("desktop");
    expect(descriptor.title).toBe("Desktop");
    expect(descriptor.version).toBe(1);
    expect(descriptor.provider).toBe(OPENSKY_PROVIDER_ID);
    expect(descriptor.provider).toBe("opensky");
    expect(descriptor.tier).toBe("os");
    expect(descriptor.localDeploymentOnly).toBe(true);
    expect(descriptor.requiresDesktopSession).toBe(true);
    expect(descriptor.tags).toEqual(["control", "os", "desktop"]);
    expect(DESKTOP_SURFACE_DESCRIPTOR).toEqual(descriptor);
    expect(OPENSKY_PLUGIN_ID).toBe("opensky");
    expect(OPENSKY_DEPENDS_ON).toEqual({ control: "^1.0.1-0" });
    expect(Object.isFrozen(OPENSKY_DEPENDS_ON)).toBe(true);
  });

  it("exposes exactly the required desktop ops and events", () => {
    const descriptor = createDesktopSurfaceDescriptor();
    expect(Object.keys(descriptor.ops).sort()).toEqual([...DESKTOP_OP_NAMES].sort());
    expect(DESKTOP_OP_NAMES).toEqual([
      "desktop.window.list",
      "desktop.window.focus",
      "desktop.window.switch",
      "desktop.window.open",
      "desktop.app.open",
      "desktop.screen.observe",
      "desktop.input.batch",
    ]);
    expect(Object.keys(descriptor.events).sort()).toEqual(
      [...DESKTOP_EVENT_NAMES].sort()
    );
    expect(DESKTOP_EVENT_NAMES).toEqual(["window.changed", "approval.requested"]);

    for (const op of DESKTOP_OP_NAMES) {
      const entry = descriptor.ops[op];
      expect(entry).toBeDefined();
      expect(entry.version, `${op} version`).toBe(1);
      expect(entry.tier, `${op} tier`).toBe("os");
      expect(entry.backing, `${op} backing`).toEqual({
        type: "provider",
        provider: "opensky",
      });
      expect(entry.command, `${op} command`).toBe(false);
      expect(entry.tags, `${op} tags`).toEqual(["os", "desktop"]);
      expect(entry.args.type, `${op} args schema`).toBe("object");
    }

    const list = descriptor.ops["desktop.window.list"];
    expect(list.kind).toBe("query");
    expect(list.risk).toBe("read");
    expect(list.requiresApproval).toBeUndefined();

    for (const op of [
      "desktop.window.focus",
      "desktop.window.switch",
      "desktop.window.open",
      "desktop.app.open",
      "desktop.input.batch",
    ]) {
      const entry = descriptor.ops[op];
      expect(entry.kind, `${op} kind`).toBe("execute");
      expect(entry.risk, `${op} risk`).toBe("os");
      expect(entry.requiresApproval, `${op} requiresApproval`).toBe(true);
    }

    const observe = descriptor.ops["desktop.screen.observe"];
    expect(observe.kind).toBe("query");
    expect(observe.risk).toBe("guarded");
    expect(observe.fallback).toBe(true);
    expect(observe.requiresApproval).toBe(true);

    const input = descriptor.ops["desktop.input.batch"];
    expect(input.risk).toBe("os");
    expect(input.args.properties.actions).toMatchObject({
      type: "array",
      minItems: 1,
      maxItems: 100,
    });

    expect(descriptor.events["window.changed"].risk).toBe("read");
    expect(descriptor.events["approval.requested"].risk).toBe("guarded");
  });

  it("maps every desktop op to its guard effect, risk and approval requirement", () => {
    expect(DESKTOP_GUARD_EFFECTS).toEqual({
      "desktop.window.list": "read",
      "desktop.screen.observe": "observe",
      "desktop.window.focus": "actuate",
      "desktop.window.switch": "actuate",
      "desktop.window.open": "actuate",
      "desktop.app.open": "actuate",
      "desktop.input.batch": "input",
    });
    expect(DESKTOP_GUARD_RISKS).toEqual({
      "desktop.window.list": "read",
      "desktop.screen.observe": "guarded",
      "desktop.window.focus": "os",
      "desktop.window.switch": "os",
      "desktop.window.open": "os",
      "desktop.app.open": "os",
      "desktop.input.batch": "os",
    });
    expect(DESKTOP_GUARD_REQUIRES_APPROVAL).toEqual({
      "desktop.window.list": false,
      "desktop.screen.observe": true,
      "desktop.window.focus": true,
      "desktop.window.switch": true,
      "desktop.window.open": true,
      "desktop.app.open": true,
      "desktop.input.batch": true,
    });

    const adapter = createDesktopGuardAdapter();
    for (const op of DESKTOP_OP_NAMES) {
      expect(desktopGuardEffectFor(op)).toBe(DESKTOP_GUARD_EFFECTS[op]);
      expect(desktopGuardRiskFor(op)).toBe(DESKTOP_GUARD_RISKS[op]);
      expect(desktopGuardRequiresApproval(op)).toBe(
        DESKTOP_GUARD_REQUIRES_APPROVAL[op]
      );
      expect(adapter.effectFor(op)).toBe(DESKTOP_GUARD_EFFECTS[op]);
      expect(adapter.riskFor(op)).toBe(DESKTOP_GUARD_RISKS[op]);
      expect(adapter.requiresApproval(op)).toBe(
        DESKTOP_GUARD_REQUIRES_APPROVAL[op]
      );
    }
  });

  it("keeps privileged elevation out of the privilege mode and public surface", async () => {
    expect(DESKTOP_PRIVILEGE_MODE).toBe("same-user");
    const module = await import("../../src/index.js");
    const elevationExports = Object.keys(module).filter((name) =>
      /(elevat|runAsAdmin|requireAdmin|sudo|escalat|administrator)/i.test(name)
    );
    expect(elevationExports).toEqual([]);
  });
});

describe("registerOpenSkySurface registration seam", () => {
  it("registers only the desktop surface and unregisters it on dispose", () => {
    const control = createFakeControl();
    const runner = createRecordingRunner();
    const dispose = registerOpenSkySurface(control, {
      deployment: "local",
      environment: {},
      runner,
      recheckTarget: async () => true,
    });

    expect(control.registerSurface).toHaveBeenCalledTimes(1);
    expect(control.listSurfaces()).toEqual(["desktop"]);
    const descriptor = control.surfaces.get("desktop")?.descriptor;
    expect(descriptor).toMatchObject({
      id: "desktop",
      provider: "opensky",
      tier: "os",
      localDeploymentOnly: true,
      requiresDesktopSession: true,
    });
    expect(Object.keys(descriptor.ops).sort()).toEqual([...DESKTOP_OP_NAMES].sort());
    expect(Object.keys(descriptor.events).sort()).toEqual(
      [...DESKTOP_EVENT_NAMES].sort()
    );
    expect(typeof control.surfaces.get("desktop")?.handlers.ops["desktop.window.list"]).toBe(
      "function"
    );

    dispose();
    expect(control.hasSurface("desktop")).toBe(false);
    expect(control.listSurfaces()).toEqual([]);
    expect(runner.dispose).toHaveBeenCalledTimes(1);
    dispose();
    expect(runner.dispose).toHaveBeenCalledTimes(1);
  });

  it("applies descriptorVersion only when explicitly requested", () => {
    const control = createFakeControl();
    const dispose = registerOpenSkySurface(control, {
      deployment: "local",
      environment: {},
      descriptorVersion: 7,
    });
    expect(control.surfaces.get("desktop")?.descriptor.version).toBe(7);
    dispose();
  });

  it("fails closed with CAPABILITY_UNAVAILABLE when the control seam is absent", async () => {
    const failure = captureThrow(() =>
      registerOpenSkySurface(undefined as any, {
        deployment: "local",
        environment: {},
      })
    );
    expect(failure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    expect(failure.name).toBe("ControlError");
    expect(failure.details).toMatchObject({
      plugin: "opensky",
      required: "control",
    });

    const incomplete = captureThrow(() =>
      registerOpenSkySurface({} as any, {
        deployment: "local",
        environment: {},
      })
    );
    expect(incomplete.controlCode).toBe("CAPABILITY_UNAVAILABLE");
  });
});

describe("UnavailableDesktopRunner default provider", () => {
  it("probes unavailable and refuses every desktop operation with CAPABILITY_UNAVAILABLE", async () => {
    const runner = new UnavailableDesktopRunner();
    expect(DEFAULT_DESKTOP_RUNNER).toBeInstanceOf(UnavailableDesktopRunner);
    await expect(runner.probe()).resolves.toEqual({
      available: false,
      desktopSession: false,
      deployment: "unavailable",
    });
    const calls: Array<[string, () => Promise<unknown>]> = [
      ["desktop.window.list", () => runner.listWindows()],
      ["desktop.window.focus", () => runner.focusWindow()],
      ["desktop.window.switch", () => runner.switchWindow()],
      ["desktop.window.open", () => runner.openWindow()],
      ["desktop.app.open", () => runner.openApp()],
      ["desktop.screen.observe", () => runner.observeScreen()],
      ["desktop.input.batch", () => runner.inputBatch()],
    ];
    for (const [op, call] of calls) {
      const failure = await captureRejection(call);
      expect(failure.controlCode, `${op} code`).toBe("CAPABILITY_UNAVAILABLE");
      expect(failure.details, `${op} details`).toMatchObject({
        provider: "opensky",
        op,
      });
    }
    const gateFailure = captureThrow(() =>
      assertDesktopHostGates({
        deployment: "local",
        available: false,
        desktopSession: false,
      })
    );
    expect(gateFailure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
  });
});
