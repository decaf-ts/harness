/**
 * @module harness-core/ui/helpers/settings-tabs.spec
 * @summary The General section of the settings: the Desktop app group is shown only in the page of
 * the desktop application (`HARNESS_DESKTOP` true) and a changed switch saves that field alone.
 */
import { Model } from "@decaf-ts/decorator-validation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessAccountComponent } from "../components/account/account.component";
import { GeneralSettings } from "../../shared/models/GeneralSettings";
import { generalSettingsValues } from "../../shared/settings";
import { isDesktopApplication } from "./desktop";
import {
  ACCOUNT_GROUP,
  GENERAL_SECTION,
  generalSettingsTabs,
  type GeneralSettingsApi,
  type GeneralSettingsStore,
} from "./settings-tabs";

const uiElementOf = (
  Model as unknown as {
    uiElementOf(
      model: unknown,
      field: string
    ): { tag: string; props?: Record<string, unknown> } | undefined;
  }
).uiElementOf.bind(Model);

const desktopGroupOf = (desktop: boolean) =>
  generalSettingsTabs(desktop)
    .find(({ key }) => key === "general")
    ?.blocks.find(({ key }) => key === "desktop");

describe("settings-tabs desktop group", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("desktop group only in the app", async () => {
    vi.stubGlobal("HARNESS_DESKTOP", true);
    expect(isDesktopApplication()).toBe(true);
    const inApp = desktopGroupOf(true);
    expect(inApp).toMatchObject({
      key: "desktop",
      heading: "settings.general.sections.desktop",
      autosave: true,
      fields: ["closeToTray", "startWithComputer", "videoAcceleration"],
    });
    expect(generalSettingsTabs(true).flatMap(({ blocks }) => blocks.map(({ key }) => key))).toEqual([
      "account",
      "desktop",
      "branding",
      "texts",
    ]);
    expect(
      generalSettingsTabs(true)
        .find(({ key }) => key === "theme")!
        .blocks.map(({ key }) => key)
    ).not.toContain("desktop");

    vi.stubGlobal("HARNESS_DESKTOP", false);
    expect(isDesktopApplication()).toBe(false);
    expect(desktopGroupOf(false)).toBeUndefined();
    vi.unstubAllGlobals();
    expect(isDesktopApplication()).toBe(false);
    expect(desktopGroupOf(false)).toBeUndefined();
    expect(
      GENERAL_SECTION.tabs.map(({ key, blocks }) => [key, blocks.map(({ key: block }) => block)])
    ).toEqual([
      ["general", ["account"]],
      ["theme", ["branding", "texts"]],
    ]);
    expect(ACCOUNT_GROUP).toMatchObject({
      key: "account",
      heading: "settings.general.sections.account",
      autosave: true,
      fields: ["sessionDays"],
    });
    expect(ACCOUNT_GROUP.above).toBe(DcfHarnessAccountComponent);
    const sessionDays = uiElementOf(GeneralSettings, "sessionDays");
    expect(sessionDays?.tag).toBe("ngx-decaf-harness-settings-item");
    expect(sessionDays?.props).toMatchObject({
      label: "settings.preferences.sessionDays.label",
      helperText: "settings.preferences.sessionDays.description",
    });
    const loaded = await ACCOUNT_GROUP.load({
      generalSettings: vi.fn(async () => generalSettingsValues({ sessionDays: "7" })),
    });
    expect(loaded["sessionDays"]).toBe("7");
    const store: GeneralSettingsStore = { saveGeneral: vi.fn(async () => undefined) };
    await ACCOUNT_GROUP.save({}, { ...loaded, sessionDays: "1" }, store, ["sessionDays"]);
    expect(store.saveGeneral).toHaveBeenLastCalledWith({ sessionDays: "1" });

    const model = new GeneralSettings();
    expect(model.closeToTray).toBe(true);
    expect(model.startWithComputer).toBe(false);
    expect(model.videoAcceleration).toBe(false);
    for (const field of ["closeToTray", "startWithComputer"]) {
      const element = uiElementOf(GeneralSettings, field);
      expect(element?.tag).toBe("ngx-decaf-harness-settings-item");
      expect(element?.props).toMatchObject({ switcher: true });
      expect(String(element?.props?.["label"])).toMatch(/^settings\.desktop\./);
    }
    const video = uiElementOf(GeneralSettings, "videoAcceleration");
    expect(video?.tag).toBe("ngx-decaf-harness-settings-video-acceleration");
    expect(String(video?.props?.["label"])).toBe("settings.desktop.videoAcceleration.label");
    expect(String(video?.props?.["helperText"])).toBe(
      "settings.desktop.videoAcceleration.description"
    );
  });

  it("loads the desktop choices and saves only the changed switch", async () => {
    vi.stubGlobal("HARNESS_DESKTOP", true);
    const group = desktopGroupOf(isDesktopApplication())!;
    const api: GeneralSettingsApi = {
      generalSettings: vi.fn(async () => generalSettingsValues()),
    };
    const values = await group.load(api);
    expect(values).toMatchObject({
      closeToTray: true,
      startWithComputer: false,
      videoAcceleration: false,
    });

    const store: GeneralSettingsStore = { saveGeneral: vi.fn(async () => undefined) };
    await group.save(api, { ...values, closeToTray: false }, store, ["closeToTray"]);
    expect(store.saveGeneral).toHaveBeenLastCalledWith({ closeToTray: false });
    await group.save(api, { ...values, startWithComputer: true }, store, ["startWithComputer"]);
    expect(store.saveGeneral).toHaveBeenLastCalledWith({ startWithComputer: true });
    expect(store.saveGeneral).toHaveBeenCalledTimes(2);
  });
});
