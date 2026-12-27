/**
 * @module tests/unit/plugins/core/desktop-settings-entry
 * @summary The exact call `desktop/server/start.mjs` makes to write the `settings` line of door 3:
 * at the start and after every save, through the listener of `GeneralSettingsService`.
 */
import "reflect-metadata";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GeneralSettingsService } from "../../../../plugins/core/src/backend/services/GeneralSettingsService";
import { GeneralSettings } from "../../../../plugins/core/src/shared/models/GeneralSettings";

describe("desktop settings line of start.mjs", () => {
  let stdout: string[];
  let write: ReturnType<typeof vi.spyOn>;
  let lookup: ReturnType<typeof vi.spyOn>;
  let settings: GeneralSettingsService;

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "desktop-settings-entry");
    Adapter.setCurrent("desktop-settings-entry");
  });

  beforeEach(() => {
    stdout = [];
    const host = { get: vi.fn(async () => ({ values: {} })) };
    const original = Service.get.bind(Service);
    lookup = vi.spyOn(Service, "get").mockImplementation(((key: unknown, ...args: unknown[]) =>
      key === "harness-settings"
        ? host
        : (original as (...items: unknown[]) => unknown)(key, ...args)) as never);
    write = vi.spyOn(process.stdout, "write").mockImplementation(((chunk: string | Uint8Array) => {
      stdout.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
      return true;
    }) as never);
    settings = Service.get<GeneralSettingsService>("harness-general-settings");
  });

  afterEach(async () => {
    settings.detachDesktopSettings();
    write.mockRestore();
    lookup.mockRestore();
    await ModelService.forModel(GeneralSettings).delete("general").catch(() => undefined);
  });

  const lines = (): Array<Record<string, unknown>> =>
    stdout.map((line) => JSON.parse(line) as Record<string, unknown>);

  it("resolves the general settings service from the packed modules", () => {
    expect(settings).toBeInstanceOf(GeneralSettingsService);
    expect(Service.get<GeneralSettingsService>("harness-general-settings")).toBe(settings);
  });

  it("writes the settings line at start and after each save", async () => {
    // The lines of start.mjs, after `ready`.
    await settings.attachDesktopSettings(({ closeToTray, startWithComputer }) => {
      process.stdout.write(`${JSON.stringify({ event: "settings", closeToTray, startWithComputer })}\n`);
    });
    expect(lines()).toEqual([{ event: "settings", closeToTray: true, startWithComputer: false }]);
    await settings.save({ startWithComputer: true });
    await settings.save({ closeToTray: false });
    expect(lines()).toEqual([
      { event: "settings", closeToTray: true, startWithComputer: false },
      { event: "settings", closeToTray: true, startWithComputer: true },
      { event: "settings", closeToTray: false, startWithComputer: true },
    ]);
  });
});
