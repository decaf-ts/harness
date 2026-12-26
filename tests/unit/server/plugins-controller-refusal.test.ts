import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { PluginsController } from "../../../src/backend/server/controllers/plugins.controller";
import { PluginLoadError } from "../../../src/shared/errors";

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

    expect(refused.message).toContain('Failed to register plugin "@decaf-ts/x": Cannot find module \'<path>\'');
    expect(refused.message).not.toMatch(/someone|\/opt\/| at load/);
    expect(refused.code).toBe(500);
  });
});
