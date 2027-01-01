import "reflect-metadata";
import { HarnessError } from "../../../src/shared/errors";
import { restrictBundleContext } from "../../../src/backend/plugins/capabilities";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { describe, it, expect, vi } from "vitest";

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

function expectCapabilityDenied(error: unknown): void {
  expect(error).toBeInstanceOf(HarnessError);
  expect((error as HarnessError).code).toBe(403);
  expect((error as Error).message).toContain("requires one of the declared");
}

function makeContext() {
  const tools = { register: vi.fn(() => () => undefined) };
  const bus = { register: vi.fn(() => () => undefined) };
  const registerModel = vi.fn(() => () => undefined);
  const registerPanel = vi.fn(() => () => undefined);
  const context = {
    tools,
    bus,
    registerModel,
    registerPanel,
  } as unknown as BundleContext;
  return { context, tools, bus, registerModel, registerPanel };
}

describe("restrictBundleContext: getOwnPropertyDescriptor cannot bypass capabilities (F4)", () => {
  it("returns a throwing tools stub from getOwnPropertyDescriptor", () => {
    const { context, tools } = makeContext();
    const restricted = restrictBundleContext(context, new Set());

    const descriptor = Object.getOwnPropertyDescriptor(restricted, "tools");
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).not.toBe(tools);
    expectCapabilityDenied(capture(() => descriptor!.value.register("x", {})));

    const viaGet = (restricted as any).tools;
    expect(viaGet).not.toBe(tools);
    expectCapabilityDenied(capture(() => viaGet.register("x", {})));
  });

  it("returns a throwing stub for another denied surface (models capability)", () => {
    const { context, registerModel } = makeContext();
    const restricted = restrictBundleContext(context, new Set());

    const descriptor = Object.getOwnPropertyDescriptor(
      restricted,
      "registerModel"
    );
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).not.toBe(registerModel);
    expectCapabilityDenied(capture(() => descriptor!.value({})));

    const viaGet = (restricted as any).registerModel;
    expect(viaGet).not.toBe(registerModel);
    expectCapabilityDenied(capture(() => viaGet({})));
  });

  it("returns a throwing stub for a denied events surface", () => {
    const { context, bus } = makeContext();
    const restricted = restrictBundleContext(context, new Set());

    const descriptor = Object.getOwnPropertyDescriptor(restricted, "bus");
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).not.toBe(bus);
    expectCapabilityDenied(capture(() => descriptor!.value.register("x", "emit", () => undefined)));
  });

  it("returns the real surface for a declared capability through get and descriptor", () => {
    const { context, registerPanel, tools } = makeContext();
    const restricted = restrictBundleContext(context, new Set(["panels"]));

    expect((restricted as any).registerPanel).toBe(registerPanel);

    const descriptor = Object.getOwnPropertyDescriptor(
      restricted,
      "registerPanel"
    );
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).toBe(registerPanel);

    const toolsDescriptor = Object.getOwnPropertyDescriptor(restricted, "tools");
    expect(toolsDescriptor).toBeDefined();
    expect(toolsDescriptor!.value).not.toBe(tools);
    expectCapabilityDenied(capture(() => toolsDescriptor!.value.register("x", {})));
  });

  it("gates the control surface behind the control capability through get and descriptor", () => {
    const control = { registerSurface: vi.fn(() => () => undefined) };
    const context = {
      ...makeContext().context,
      control,
    } as unknown as BundleContext;
    const denied = restrictBundleContext(context, new Set());

    expect((denied as any).control).not.toBe(control);
    expectCapabilityDenied(capture(() =>
      (denied as any).control.registerSurface({ id: "usage" })
    ));

    const deniedDescriptor = Object.getOwnPropertyDescriptor(denied, "control");
    expect(deniedDescriptor).toBeDefined();
    expect(deniedDescriptor!.value).not.toBe(control);
    expectCapabilityDenied(capture(() =>
      deniedDescriptor!.value.registerSurface({ id: "usage" })
    ));
    expect(control.registerSurface).not.toHaveBeenCalled();

    const granted = restrictBundleContext(context, new Set(["control"]));
    expect((granted as any).control).toBe(control);
    const descriptor = Object.getOwnPropertyDescriptor(granted, "control");
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).toBe(control);
    descriptor!.value.registerSurface({ id: "usage" });
    expect(control.registerSurface).toHaveBeenCalledWith({ id: "usage" });
  });
});
