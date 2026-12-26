import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { PluginsController } from "../../../src/backend/server/controllers/plugins.controller";
import {
  PluginDisabledByConfigError,
  PluginLoadError,
  PluginMissingDependencyError,
  PluginNotInstalledError,
  PluginNotTrustedError,
  PluginToggleRefusedError,
} from "../../../src/shared/errors";

describe("POST /plugins/:id/enable refused", () => {
  it("gives the reason without a path of the computer or a stack", async () => {
    const failure = new PluginLoadError(
      "Failed to register plugin \"@decaf-ts/x\": Cannot find module '/home/someone/x/bundle.mjs' imported from file:///opt/app/y.js\n    at load (/opt/app/z.js:1:1)"
    );
    const controller = new PluginsController(
      {} as never,
      { setEnabled: () => Promise.reject(failure) } as never,
      {} as never
    );

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBeInstanceOf(PluginLoadError);
    expect(refused.message).toContain('Failed to register plugin "@decaf-ts/x": Cannot find module \'<path>\'');
    expect(refused.message).not.toMatch(/someone|\/opt\/| at load/);
    expect(refused.code).toBe(500);
  });

  it.each([
    [
      "PluginDisabledByConfigError",
      409,
      () =>
        new PluginDisabledByConfigError(
          'Plugin "x" was not changed: it is turned off by the configuration of the server'
        ),
      "it is turned off by the configuration of the server",
    ],
    [
      "PluginNotTrustedError",
      409,
      () => new PluginNotTrustedError('Plugin "x" was not changed: the server does not trust it'),
      "the server does not trust it",
    ],
    [
      "PluginNotInstalledError",
      409,
      () => new PluginNotInstalledError('Plugin "x" was not changed: it is not installed'),
      "it is not installed",
    ],
    [
      "PluginMissingDependencyError",
      409,
      () => new PluginMissingDependencyError('Plugin "x" was not changed: it waits for: dep'),
      "it waits for: dep",
    ],
    [
      "PluginToggleRefusedError",
      409,
      () => new PluginToggleRefusedError('Plugin "x" was not changed: it is still on'),
      "it is still on",
    ],
    [
      "PluginLoadError",
      500,
      () => new PluginLoadError('Failed to register plugin "x": boom'),
      'Failed to register plugin "x": boom',
    ],
  ])("keeps the class and a single head for %s", async (name, code, make, reason) => {
    const controller = new PluginsController(
      {} as never,
      { setEnabled: () => Promise.reject(make()) } as never,
      {} as never
    );

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused.constructor.name).toBe(name);
    expect(refused.code).toBe(code);
    // What the server masks in production is the class name: `[Name][code]`.
    expect(`[${refused.constructor.name}][${refused.code}]`).toBe(`[${name}][${code}]`);
    // Development sends the message after one head, never nested inside HarnessError.
    expect(refused.message.match(/\[[^\]]+\]\[\d+\]/g)).toHaveLength(1);
    expect(refused.message).toContain(reason);
    expect(refused.message).not.toContain("HarnessError");
  });

  it.each([
    [
      "a quoted path with a space",
      "Failed to register plugin \"x\": Cannot find module '/home/some one/My Plugins/broken/bundle.mjs' imported from file:///opt/app/y.js",
      "Failed to register plugin \"x\": Cannot find module '<path>' imported from <path>",
      /some one|My Plugins|Plugins\/|\/opt\//,
    ],
    [
      "an unquoted path with a space",
      "Failed to register plugin \"x\": Cannot find module /home/My Plugins/broken/bundle.mjs imported from /opt/app/y.js",
      "Failed to register plugin \"x\": Cannot find module <path> imported from <path>",
      /My Plugins|Plugins\/|\/opt\//,
    ],
    [
      "a quoted Windows path",
      "Failed to register plugin \"x\": Cannot find module 'C:\\Users\\some one\\My Plugins\\bundle.mjs'",
      "Failed to register plugin \"x\": Cannot find module '<path>'",
      /C:\\|Users|My Plugins/,
    ],
    [
      "an unquoted Windows path",
      "Failed to register plugin \"x\": Cannot find module C:\\Users\\someone\\Plugins\\bundle.mjs",
      "Failed to register plugin \"x\": Cannot find module <path>",
      /C:\\|Users|Plugins/,
    ],
    [
      "a file URL",
      "Failed to register plugin \"x\": Cannot find module 'file:///opt/app/My%20Plugins/bundle.mjs'",
      "Failed to register plugin \"x\": Cannot find module '<path>'",
      /file:|opt|My%20Plugins/,
    ],
    [
      "an unquoted file URL with a space",
      "Failed to register plugin \"x\": Cannot find module file:///opt/app/My Plugins/bundle.mjs imported from /opt/y.js",
      "Failed to register plugin \"x\": Cannot find module <path> imported from <path>",
      /file:|opt|My Plugins/,
    ],
  ])("gives no part of %s", async (_why, message, expected, leaks) => {
    const controller = new PluginsController(
      {} as never,
      { setEnabled: () => Promise.reject(new PluginLoadError(message)) } as never,
      {} as never
    );

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error;

    expect(refused.message).toContain(expected);
    expect(refused.message).not.toMatch(leaks);
  });

  it("keeps the status code of a plugin that is not installed", async () => {
    const failure = new PluginLoadError('No installed harness plugin named "x"', { code: 404 });
    const controller = new PluginsController(
      {} as never,
      { setEnabled: () => Promise.reject(failure) } as never,
      {} as never
    );

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBeInstanceOf(PluginLoadError);
    expect(refused.code).toBe(404);
    expect(refused.message).toContain('No installed harness plugin named "x"');
  });
});
