import "reflect-metadata";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { validationFieldForMessage } from "../../../../src/shared/settings";
import { CONNECTION_TYPE } from "../../../../src/shared/updates";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { GeneralSettingsController } from "../../../../plugins/core/src/backend/http/GeneralSettingsController";
import { GeneralSettingsService } from "../../../../plugins/core/src/backend/services/GeneralSettingsService";
import { GeneralSettingsValidationError } from "../../../../plugins/core/src/shared/errors";
import { GeneralSettings } from "../../../../plugins/core/src/shared/models/GeneralSettings";
import {
  COMMAND_ENV_FILTER_MAX_LENGTH,
  COMMAND_ENV_FILTER_MAX_PIECE_LENGTH,
  DEFAULT_GENERAL_SETTINGS,
  commandEnvFilterText,
  commandEnvFilterWarning,
  generalSettingsPatch,
  generalSettingsValues,
} from "../../../../plugins/core/src/shared/settings";
import {
  DEFAULT_COMMAND_ENV_FILTER,
  childEnvironment,
  configureCommandEnvironmentFilter,
} from "../../../../src/backend/core/tools/childEnvironment";
import { describe, test, expect, beforeEach, afterEach, beforeAll, vi, type Mock, type MockInstance } from "vitest";

describe("general settings rules", () => {
  test("fills what is missing and keeps what is valid", () => {
    expect(generalSettingsValues()).toEqual({
      sessionPermission: "",
      language: "",
      workDetail: "standard",
      busySend: "queue",
      sideMenu: "button",
      connection: CONNECTION_TYPE.SSE,
      fontSize: 14,
      wideFontSize: 16,
      onboarding: "",
      heroHeadline: "",
      heroBadge: "",
      harnessName: "",
      appTitle: "",
      commandEnvFilter: [...DEFAULT_COMMAND_ENV_FILTER],
      closeToTray: true,
      startWithComputer: false,
      videoAcceleration: false,
      sessionDays: "",
    });
    expect(generalSettingsPatch({ fontSize: "18", busySend: null, harnessName: "  ", other: 1 })).toEqual({
      fontSize: 18,
      busySend: "queue",
      harnessName: "",
    });
    expect(generalSettingsPatch({ heroHeadline: "a".repeat(80) }).heroHeadline).toHaveLength(80);
  });

  test("sessionDays accepts an empty value or a whole number from 0 to 3650 and refuses anything else", () => {
    expect(generalSettingsPatch({ sessionDays: "" }).sessionDays).toBe("");
    expect(generalSettingsPatch({ sessionDays: "0" }).sessionDays).toBe("0");
    expect(generalSettingsPatch({ sessionDays: " 3650 " }).sessionDays).toBe("3650");
    for (const value of ["abc", "-1", "3651", "1.5", 7]) {
      expect(() => generalSettingsPatch({ sessionDays: value })).toThrow("sessionDays");
    }
  });

  test("C23 an unknown connection is refused with 400 naming it, and a row without the field reads sse", () => {
    let error: any;
    try {
      generalSettingsPatch({ connection: "carrier-pigeon" });
    } catch (caught) {
      error = caught;
    }
    expect(error.code).toBe(400);
    expect(error.message.replace(/^(\[[^\]]+\])+\s*/, "")).toMatch(/^connection/);
    expect(generalSettingsValues({ id: "general", language: "pt" }).connection).toBe(CONNECTION_TYPE.SSE);
    expect(generalSettingsPatch({ connection: CONNECTION_TYPE.WEBSOCKET })).toEqual({
      connection: CONNECTION_TYPE.WEBSOCKET,
    });
  });

  test("the command environment filter is a list of names, edited as text", () => {
    expect(DEFAULT_GENERAL_SETTINGS.commandEnvFilter).toEqual(DEFAULT_COMMAND_ENV_FILTER);
    expect(commandEnvFilterText(DEFAULT_COMMAND_ENV_FILTER)).toBe("KEY, PASSWORD, SECRET, TOKEN");
    expect(generalSettingsPatch({ commandEnvFilter: "KEY, Custom , , " })).toEqual({
      commandEnvFilter: ["KEY", "Custom"],
    });
    expect(generalSettingsPatch({ commandEnvFilter: "" })).toEqual({ commandEnvFilter: [] });
    expect(generalSettingsPatch({ commandEnvFilter: [] })).toEqual({ commandEnvFilter: [] });
    expect(generalSettingsPatch({ commandEnvFilter: [" ONE ", "", "Tail"] })).toEqual({
      commandEnvFilter: ["ONE", "Tail"],
    });
    // Spaces and semicolons split names too; duplicates ignore case and keep the first.
    expect(generalSettingsPatch({ commandEnvFilter: "KEY PASSWORD;SECRET\nTOKEN" })).toEqual({
      commandEnvFilter: ["KEY", "PASSWORD", "SECRET", "TOKEN"],
    });
    expect(generalSettingsPatch({ commandEnvFilter: "key, token, KEY, Token, CUSTOM" })).toEqual({
      commandEnvFilter: ["key", "token", "CUSTOM"],
    });
    expect(generalSettingsPatch({ commandEnvFilter: ["KEY", "key", "TOKEN"] })).toEqual({
      commandEnvFilter: ["KEY", "TOKEN"],
    });
    // A missing field keeps the default; an emptied one stays empty.
    expect(generalSettingsValues({}).commandEnvFilter).toEqual([...DEFAULT_COMMAND_ENV_FILTER]);
    expect(generalSettingsValues({ commandEnvFilter: [] }).commandEnvFilter).toEqual([]);
  });

  test("the command environment filter refuses pieces that match nothing, long text and huge names", () => {
    for (const invalid of [
      "*KEY*",
      '"KEY", "TOKEN"',
      "-KEY",
      "KEY.TOKEN",
      `KEY, ${"A".repeat(COMMAND_ENV_FILTER_MAX_PIECE_LENGTH + 1)}`,
    ]) {
      let error: any;
      try {
        generalSettingsPatch({ commandEnvFilter: invalid });
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(GeneralSettingsValidationError);
      expect(error.code).toBe(400);
      expect(validationFieldForMessage(error.message.replace(/^(\[[^\]]+\])+\s*/, ""))).toBe(
        "commandEnvFilter"
      );
    }
    const huge = "A".repeat(COMMAND_ENV_FILTER_MAX_LENGTH + 1);
    expect(() => generalSettingsPatch({ commandEnvFilter: huge })).toThrow(/commandEnvFilter/);
    expect(() => generalSettingsPatch({ commandEnvFilter: [huge] })).toThrow(/commandEnvFilter/);
    expect(commandEnvFilterWarning(["A"])).toContain("PATH");
    expect(commandEnvFilterWarning(["HOME"])).toContain("HOME");
    expect(commandEnvFilterWarning(["KEY", "TOKEN"])).toBeUndefined();
  });

  test.each([
    ["fontSize", 9],
    ["fontSize", 25],
    ["fontSize", 14.5],
    ["wideFontSize", 9],
    ["wideFontSize", 25],
    ["wideFontSize", 14.5],
    ["language", "xx"],
    ["workDetail", "all"],
    ["busySend", "steer"],
    ["sideMenu", "left"],
    ["connection", "carrier-pigeon"],
    ["sessionPermission", "root"],
    ["heroHeadline", "a".repeat(81)],
    ["heroBadge", 1],
    ["harnessName", 1],
    ["appTitle", 1],
    ["commandEnvFilter", 42],
    ["commandEnvFilter", [1]],
    ["onboarding", "Step 2"],
    ["onboarding", "../x"],
    ["onboarding", "a".repeat(65)],
    ["onboarding", 3],
    ["closeToTray", "yes"],
    ["closeToTray", 1],
    ["closeToTray", null],
    ["startWithComputer", "true"],
    ["startWithComputer", 0],
    ["sessionDays", "abc"],
    ["sessionDays", "4000"],
    ["sessionDays", "-1"],
  ])("refuses %s = %s and names the field", (field, value) => {
    let error: any;
    try {
      generalSettingsPatch({ [field]: value });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(GeneralSettingsValidationError);
    expect(error.code).toBe(400);
    expect(validationFieldForMessage(error.message.replace(/^(\[[^\]]+\])+\s*/, ""))).toBe(field);
  });
});

describe("GeneralSettingsService", () => {
  let host: Mock;
  let service: GeneralSettingsService;
  let lookup: MockInstance;

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "general-settings");
    Adapter.setCurrent("general-settings");
  });
  beforeEach(() => {
    host = vi.fn(async () => ({ values: {} }));
    lookup = vi.spyOn(Service, "get").mockReturnValue({ get: host } as never);
    service = new GeneralSettingsService();
  });
  afterEach(async () => {
    service.detachCommandEnvironmentFilter();
    configureCommandEnvironmentFilter(undefined);
    lookup.mockRestore();
    await ModelService.forModel(GeneralSettings).delete("general").catch(() => undefined);
  });

  const stored = () => ModelService.forModel(GeneralSettings).read("general");

  test("answers the defaults and stores nothing until the first save", async () => {
    expect(await service.get()).toEqual(generalSettingsValues());
    await expect(stored()).rejects.toThrow();
    expect(await service.save({ language: "pt" })).toMatchObject({ language: "pt", fontSize: 14 });
    expect((await stored()).language).toBe("pt");
  });

  test("copies the old groups once, and an invalid old value does not hold the others", async () => {
    host.mockResolvedValue({
      values: { preferences: { fontSize: 99, language: "pt" }, branding: { appTitle: "Old", logoVersion: 3 } },
    });
    const reads = await Promise.all([service.get(), service.get()]);
    for (const read of reads) expect(read).toMatchObject({ language: "pt", appTitle: "Old", fontSize: 14 });
    host.mockResolvedValue({ values: { preferences: { language: "en" } } });
    expect((await service.get()).language).toBe("pt");
    expect(host).toHaveBeenCalledTimes(1);
  });

  test("a first save keeps the old values it does not change", async () => {
    host.mockResolvedValue({ values: { branding: { appTitle: "Old" } } });
    expect(await service.save({ language: "pt" })).toMatchObject({ language: "pt", appTitle: "Old" });
  });

  test("stores nothing when the old groups cannot be read", async () => {
    host.mockRejectedValueOnce(new Error("unreadable"));
    await expect(service.save({ language: "pt" })).rejects.toThrow("unreadable");
    await expect(stored()).rejects.toThrow();
    host.mockResolvedValue({ values: { branding: { appTitle: "Old" } } });
    expect((await service.get()).appTitle).toBe("Old");
  });

  test("two saves at once keep both fields, and a refused one changes nothing", async () => {
    await Promise.all([service.save({ language: "pt" }), service.save({ fontSize: 18 })]);
    await expect(service.save({ language: "en", fontSize: 99 })).rejects.toThrow("fontSize");
    expect(await service.get()).toMatchObject({ language: "pt", fontSize: 18 });
  });

  test("an old row without the command filter reads the default, and an emptied list stays empty", async () => {
    expect((await service.get()).commandEnvFilter).toEqual([...DEFAULT_COMMAND_ENV_FILTER]);
    await service.save({ commandEnvFilter: [] });
    expect((await stored()).commandEnvFilter).toEqual([]);
    expect((await service.get()).commandEnvFilter).toEqual([]);
    await service.save({ fontSize: 18 });
    expect((await service.get()).commandEnvFilter).toEqual([]);
  });

  test("a saved filter is used by the next command without a restart, and the old row means the default", async () => {
    const applied: Array<readonly string[] | undefined> = [];
    const apply = (filter: readonly string[] | undefined): void => {
      applied.push(filter);
      configureCommandEnvironmentFilter(filter);
    };
    const source: NodeJS.ProcessEnv = {
      PATH: "/usr/bin",
      FAKE_API_KEY: "fake-key",
      FAKE_TOKEN: "fake-token",
      HTTPS_PROXY: "http://proxy.test:3128",
      HARNESS__X: "fake-internal",
    };
    await service.attachCommandEnvironmentFilter(apply);
    expect(applied.at(-1)).toEqual([...DEFAULT_COMMAND_ENV_FILTER]);
    expect(childEnvironment({}, { source })).toEqual({
      PATH: "/usr/bin",
      HTTPS_PROXY: "http://proxy.test:3128",
    });

    await service.save({ commandEnvFilter: ["FAKE_TOKEN"] });
    expect(applied.at(-1)).toEqual(["FAKE_TOKEN"]);
    expect(childEnvironment({}, { source })).toEqual({
      PATH: "/usr/bin",
      FAKE_API_KEY: "fake-key",
      HTTPS_PROXY: "http://proxy.test:3128",
    });

    await service.save({ commandEnvFilter: [] });
    expect(childEnvironment({}, { source })).toEqual({
      PATH: "/usr/bin",
      FAKE_API_KEY: "fake-key",
      FAKE_TOKEN: "fake-token",
      HTTPS_PROXY: "http://proxy.test:3128",
    });
  });

  test("C23 progress of the onboarding", async () => {
    // An old row without the field reads empty.
    expect((await service.get()).onboarding).toBe("");
    // "" stays empty; "done" and a step id are stored and read back by a fresh service (a restart).
    for (const value of ["", "done", "workspaces.onboarding"]) {
      expect((await service.save({ onboarding: value })).onboarding).toBe(value);
      expect((await new GeneralSettingsService().get()).onboarding).toBe(value);
      expect((await stored()).onboarding).toBe(value);
    }
    // An invalid value is refused with 400 and stores nothing.
    const before = (await service.get()).onboarding;
    for (const invalid of ["Step 2", "../x", "a".repeat(65), 12]) {
      await expect(service.save({ onboarding: invalid })).rejects.toMatchObject({ code: 400 });
      expect((await service.get()).onboarding).toBe(before);
    }
    // A device with limited access is refused with 403 and stores nothing.
    const controller = new GeneralSettingsController({} as never);
    const headers = withRemoteVisitor({}, { id: "device", label: "Phone", terminal: false, access: "limited" });
    await expect(controller.save({ onboarding: "done" }, headers)).rejects.toMatchObject({ code: 403 });
    expect((await service.get()).onboarding).toBe(before);
  });

  test("the row is applied on read and on command-start refresh, without an observer", async () => {
    const observe = vi.spyOn(ModelService.prototype as any, "observe");
    const applied: Array<readonly string[] | undefined> = [];
    await service.attachCommandEnvironmentFilter((filter) => applied.push([...(filter ?? [])]));
    expect(observe).not.toHaveBeenCalled();
    expect(applied.at(-1)).toEqual([...DEFAULT_COMMAND_ENV_FILTER]);

    const repo = ModelService.forModel(GeneralSettings);
    await repo.create(
      new GeneralSettings({ id: "general", commandEnvFilter: ["CUSTOM"], updatedAt: 1 })
    );
    // A row change from another server or process is applied when read or before a command.
    await service.refreshCommandEnvironmentFilter();
    expect(applied.at(-1)).toEqual(["CUSTOM"]);
    expect((await service.get()).commandEnvFilter).toEqual(["CUSTOM"]);
    expect(applied.at(-1)).toEqual(["CUSTOM"]);

    service.detachCommandEnvironmentFilter();
    await repo.update(
      new GeneralSettings({ id: "general", commandEnvFilter: ["TOKEN"], updatedAt: 2 })
    );
    const applyRead = (filter: readonly string[] | undefined): void => {
      applied.push([...(filter ?? [])]);
    };
    service = new GeneralSettingsService();
    await service.attachCommandEnvironmentFilter(applyRead);
    expect(applied.at(-1)).toEqual(["TOKEN"]);
    observe.mockRestore();
  });

  test("the first desktop read waits for a save in flight", async () => {
    const seen: Array<{ closeToTray: boolean; startWithComputer: boolean }> = [];
    let release!: () => void;
    const inFlight = new Promise<void>((done) => (release = done));
    const originalWrites = (service as unknown as { writes: Promise<unknown> }).writes;
    (service as unknown as { writes: Promise<unknown> }).writes = inFlight;
    (service as unknown as { row: () => Promise<unknown> }).row = vi.fn(async () => ({
      closeToTray: false,
      startWithComputer: true,
    }));
    const attached = service.attachDesktopSettings((value) => seen.push(value));
    await new Promise((done) => setTimeout(done, 20));
    expect(seen).toEqual([]);
    release();
    await attached;
    expect(seen).toEqual([{ closeToTray: false, startWithComputer: true }]);
    delete (service as unknown as { row?: unknown }).row;
    (service as unknown as { writes: Promise<unknown> }).writes = originalWrites;
  });

  test("desktop choices of the general settings", async () => {
    // A row stored before the fields existed reads their defaults.
    expect(generalSettingsValues({ id: "general", updatedAt: 1 })).toMatchObject({
      closeToTray: true,
      startWithComputer: false,
      videoAcceleration: false,
    });
    const previous = new GeneralSettingsService();
    await expect(previous.save({ closeToTray: "yes" })).rejects.toThrow("closeToTray");
    await expect(previous.save({ startWithComputer: 1 })).rejects.toThrow("startWithComputer");
    await expect(previous.save({ videoAcceleration: "on" })).rejects.toThrow("videoAcceleration");
    expect(validationFieldForMessage("videoAcceleration must be true or false")).toBe(
      "videoAcceleration"
    );
    await expect(stored()).rejects.toThrow();

    const seen: Array<{ closeToTray: boolean; startWithComputer: boolean }> = [];
    await service.attachDesktopSettings((value) => seen.push(value));
    expect(seen).toEqual([{ closeToTray: true, startWithComputer: false }]);

    await service.save({ closeToTray: false });
    expect(seen.at(-1)).toEqual({ closeToTray: false, startWithComputer: false });
    await service.save({ startWithComputer: true });
    expect(seen.at(-1)).toEqual({ closeToTray: false, startWithComputer: true });
    expect(seen).toHaveLength(3);

    service.detachDesktopSettings();
    await service.save({ startWithComputer: false });
    expect(seen).toHaveLength(3);
    await service.save({ videoAcceleration: true });
    expect((await service.get()).videoAcceleration).toBe(true);

    const controller = new GeneralSettingsController({} as never);
    const saved = vi.fn(async (patch: unknown) => ({ ...(await service.get()), ...(patch as object) }));
    const serviceLookup = vi.spyOn(Service, "get").mockReturnValue({ get: () => service.get(), save: saved } as never);
    try {
      const limited = withRemoteVisitor({}, { id: "phone", label: "Phone", terminal: false, access: "limited" });
      await expect(
        controller.save({ closeToTray: true }, limited as never)
      ).rejects.toMatchObject({ code: 403, message: expect.stringContaining("ComputerOnlyError") });
      expect(saved).not.toHaveBeenCalled();
      const full = withRemoteVisitor({}, { id: "laptop", label: "Laptop", terminal: false, access: "full" });
      await expect(controller.save({ closeToTray: true }, full as never)).resolves.toMatchObject({ closeToTray: true });
      expect(saved).toHaveBeenCalledWith({ closeToTray: true }, expect.anything());
    } finally {
      serviceLookup.mockRestore();
    }
  });

});

describe("GeneralSettings model", () => {
  test("a new one holds every default, and what is given wins over them", () => {
    expect(new GeneralSettings()).toMatchObject(DEFAULT_GENERAL_SETTINGS);
    expect(new GeneralSettings({ fontSize: 20, language: undefined })).toMatchObject({
      ...DEFAULT_GENERAL_SETTINGS,
      fontSize: 20,
    });
    // The empty values of the route are named in the row.
    const { sessionPermission, language, ...shared } = generalSettingsValues();
    expect(DEFAULT_GENERAL_SETTINGS).toMatchObject(shared);
    expect([sessionPermission, language]).toEqual(["", ""]);
  });

  test("a row saved by an earlier version is read back unchanged", async () => {
    new RamAdapter({ user: "harness" }, "general-settings-model");
    Adapter.setCurrent("general-settings-model");
    const saved = {
      sessionPermission: "auto",
      language: "pt",
      workDetail: "verbose",
      busySend: "interrupt",
      fontSize: 18,
      wideFontSize: 20,
      heroHeadline: "Hi",
      heroBadge: "beta",
      harnessName: "Mine",
      appTitle: "Tab",
    } as const;
    await ModelService.forModel(GeneralSettings).create(
      new GeneralSettings({ id: "general", ...saved, updatedAt: 1 })
    );
    expect(await new GeneralSettingsService().get()).toEqual({
      ...saved,
      sideMenu: "button",
      connection: CONNECTION_TYPE.SSE,
      onboarding: "",
      commandEnvFilter: [...DEFAULT_COMMAND_ENV_FILTER],
      closeToTray: true,
      startWithComputer: false,
      videoAcceleration: false,
      sessionDays: "",
    });
    await ModelService.forModel(GeneralSettings).delete("general");
  });
});
