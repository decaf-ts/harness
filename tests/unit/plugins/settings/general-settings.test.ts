import "reflect-metadata";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { validationFieldForMessage } from "../../../../src/shared/settings";
import { GeneralSettingsService } from "../../../../plugins/settings/src/backend/services/GeneralSettingsService";
import { GeneralSettingsValidationError } from "../../../../plugins/settings/src/shared/errors";
import { GeneralSettings } from "../../../../plugins/settings/src/shared/models/GeneralSettings";
import {
  generalSettingsPatch,
  generalSettingsValues,
} from "../../../../plugins/settings/src/shared/settings";

describe("general settings rules", () => {
  test("fills what is missing and keeps what is valid", () => {
    expect(generalSettingsValues()).toEqual({
      sessionPermission: "",
      language: "",
      workDetail: "standard",
      busySend: "queue",
      fontSize: 14,
      heroHeadline: "",
      heroBadge: "",
      harnessName: "",
      appTitle: "",
    });
    expect(generalSettingsPatch({ fontSize: "18", busySend: null, harnessName: "  ", other: 1 })).toEqual({
      fontSize: 18,
      busySend: "queue",
      harnessName: "",
    });
    expect(generalSettingsPatch({ heroHeadline: "a".repeat(80) }).heroHeadline).toHaveLength(80);
  });

  test.each([
    ["fontSize", 9],
    ["fontSize", 25],
    ["fontSize", 14.5],
    ["language", "xx"],
    ["workDetail", "all"],
    ["busySend", "steer"],
    ["sessionPermission", "root"],
    ["heroHeadline", "a".repeat(81)],
    ["heroBadge", 1],
    ["harnessName", 1],
    ["appTitle", 1],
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
  let host: jest.Mock;
  let service: GeneralSettingsService;
  let lookup: jest.SpyInstance;

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "general-settings");
    Adapter.setCurrent("general-settings");
  });
  beforeEach(() => {
    host = jest.fn(async () => ({ values: {} }));
    lookup = jest.spyOn(Service, "get").mockReturnValue({ get: host } as never);
    service = new GeneralSettingsService();
  });
  afterEach(async () => {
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
});
