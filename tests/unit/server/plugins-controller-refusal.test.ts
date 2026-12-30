import "reflect-metadata";
import { Logging } from "@decaf-ts/logging";
import { describe, expect, it, vi } from "vitest";
import { PluginsController } from "../../../src/backend/server/controllers/plugins.controller";
import {
  HarnessError,
  PluginDisabledByConfigError,
  PluginLoadError,
  PluginManagementError,
  PluginMissingDependencyError,
  PluginNotInstalledError,
  PluginNotTrustedError,
  PluginToggleRefusedError,
} from "../../../src/shared/errors";

/** One fixed sentence for a failure that is not one of our refusals; the detail stays in the log. */
const FAILED = "The plugin failed to start; see the log of the server.";

function controllerFor(make: () => unknown): PluginsController {
  return new PluginsController(
    {} as never,
    { setEnabled: () => Promise.reject(make()) } as never,
    {} as never
  );
}

describe("POST /plugins/:id/enable refused", () => {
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
  ])("passes our refusal %s through unchanged", async (name, code, make, reason) => {
    const failure = make();
    const controller = new PluginsController(
      {} as never,
      { setEnabled: () => Promise.reject(failure) } as never,
      {} as never
    );

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBe(failure);
    expect(refused.constructor.name).toBe(name);
    expect(refused.code).toBe(code);
    // What the server masks in production is the class name: `[Name][code]`.
    expect(`[${refused.constructor.name}][${refused.code}]`).toBe(`[${name}][${code}]`);
    // Development sends the message after one head, never nested inside HarnessError.
    expect(refused.message.match(/\[[^\]]+\]\[\d+\]/g)).toHaveLength(1);
    expect(refused.message).toContain(reason);
    expect(refused.message).not.toContain(FAILED);
  });

  it("answers a failed activation with its class and status and one fixed sentence", async () => {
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
    expect(refused.code).toBe(500);
    expect(refused.message).toBe(`[PluginLoadError][500] ${FAILED}`);
    expect(refused.message).not.toMatch(/someone|\/opt\/| at load/);
  });

  it.each([
    ["a last segment with a space", "Cannot find module /home/user/Alice Smith", /Alice Smith|user/],
    [
      "a last segment with a space and an extension",
      "Cannot find module /home/My Plugins/broken file.mjs",
      /file\.mjs|My Plugins/,
    ],
    [
      "a file URL whose last segment has a space",
      "Cannot find module file:///opt/app/My Plugins/bundle file.mjs",
      /file\.mjs|file:|opt/,
    ],
    [
      "a Windows path whose last segment has a space",
      "Cannot find module C:\\Users\\some one\\My Plugins\\bundle file.mjs",
      /file\.mjs|Users|My Plugins/,
    ],
    [
      "a double-quoted Windows path with an apostrophe",
      "Cannot find module \"C:\\Users\\O'Brien\\bundle.mjs\"",
      /O'Brien|bundle\.mjs|Users/,
    ],
    [
      "a single-quoted Windows path with an escaped apostrophe",
      "Cannot find module 'C:\\Users\\O\\'Brien\\bundle.mjs'",
      /O'Brien|bundle\.mjs|Users/,
    ],
    ["an unquoted path with an apostrophe", "Cannot find module /home/user/O'Brien/bundle.mjs", /O'Brien|bundle\.mjs/],
    [
      "a double-quoted path with a space",
      "Cannot find module \"C:\\Users\\some one\\bundle.mjs\"",
      /some one|bundle\.mjs|Users/,
    ],
  ])("gives no part of %s", async (_why, message, leaks) => {
    const controller = controllerFor(() => new PluginLoadError(message));

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBeInstanceOf(PluginLoadError);
    expect(refused.code).toBe(500);
    expect(refused.message).toBe(`[PluginLoadError][500] ${FAILED}`);
    expect(refused.message).not.toMatch(leaks);
  });

  it("keeps the status code of an unknown plugin and hides its detail", async () => {
    const failure = new PluginLoadError('No installed harness plugin named "x"', { code: 404 });
    const controller = new PluginsController(
      {} as never,
      { setEnabled: () => Promise.reject(failure) } as never,
      {} as never
    );

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBeInstanceOf(PluginLoadError);
    expect(refused.code).toBe(404);
    expect(refused.message).toBe(`[PluginLoadError][404] ${FAILED}`);
    expect(refused.message).not.toContain("No installed");
  });

  it("wraps an unknown error with its status and one fixed sentence", async () => {
    const failure = Object.assign(new Error("boom at /home/user/Alice Smith"), { code: 503 });
    const controller = controllerFor(() => failure);

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBeInstanceOf(HarnessError);
    expect(refused.code).toBe(503);
    expect(refused.message).toContain(FAILED);
    expect(refused.message).not.toContain("Alice Smith");
    expect(refused.message.match(/\[[^\]]+\]\[\d+\]/g)).toHaveLength(1);
  });

  it("keeps the class and status of a management failure with one fixed sentence", async () => {
    const failure = new PluginManagementError(
      'Failed to persist the enabled state for plugin "x": disk full at /home/user/Alice Smith'
    );
    const controller = controllerFor(() => failure);

    const refused = (await controller.enable("x").catch((error: unknown) => error)) as Error & { code: number };

    expect(refused).toBeInstanceOf(PluginManagementError);
    expect(refused.code).toBe(500);
    expect(refused.message).toBe(`[PluginManagementError][500] ${FAILED}`);
    expect(refused.message).not.toContain("Alice Smith");
  });

  it("puts the full detail in the server log with secrets hidden", async () => {
    const error = vi.fn();
    const spy = vi.spyOn(Logging, "for").mockReturnValue({ error } as never);
    try {
      const failure = new PluginLoadError(
        "Cannot find module /home/user/Alice Smith: api_key=supersecret123456"
      );
      const controller = controllerFor(() => failure);

      const refused = (await controller.enable("x").catch((caught: unknown) => caught)) as Error;

      expect(refused.message).toBe(`[PluginLoadError][500] ${FAILED}`);
      expect(error).toHaveBeenCalledTimes(1);
      const logged = String(error.mock.calls[0][0]);
      expect(logged).toContain("/home/user/Alice Smith");
      expect(logged).toContain("api_key=[REDACTED]");
      expect(logged).not.toContain("supersecret123456");
      expect(logged).not.toContain(FAILED);
    } finally {
      spy.mockRestore();
    }
  });
});
