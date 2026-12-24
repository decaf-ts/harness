import "reflect-metadata";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { OperationKeys } from "@decaf-ts/db-decorators";
import { Metadata } from "@decaf-ts/decoration";
import { UIKeys, getUIAttributeKey } from "@decaf-ts/ui-decorators";
import { BrowserSettingsService } from "../../../../plugins/browser/src/backend/services/BrowserSettingsService";
import {
  DEFAULT_BROWSER_SETTINGS,
  isAbsoluteBrowserPath,
  isBrowserPathInside,
  normalizeBrowserPath,
  validateBrowserSettingsPatch,
} from "../../../../plugins/browser/src/shared/settings";
import { BrowserSettings } from "../../../../plugins/browser/src/shared/models/BrowserSettings";
import { BrowserError, BrowserValidationError, BrowserUrlBlockedError, asBrowserError } from "../../../../plugins/browser/src/shared/errors";
import { describe, it, expect } from "vitest";

describe("browser settings validator", () => {
  it("exports the defaults", () => {
    expect(DEFAULT_BROWSER_SETTINGS).toMatchObject({
      enabled: true,
      headless: true,
      noSandbox: false,
      approvalMode: "mutating",
      viewportWidth: 1280,
      viewportHeight: 900,
      toolTimeoutMs: 120000,
      maxWaitSeconds: 300,
      scriptMaxLines: 100,
      scriptMaxBytes: 8192,
      maxContextDeltas: 8,
    });
  });

  it("accepts an empty patch and a valid full patch", () => {
    expect(validateBrowserSettingsPatch({})).toEqual({ ok: true, valid: {} });
    const result = validateBrowserSettingsPatch({
      enabled: false,
      headless: false,
      noSandbox: true,
      approvalMode: "always",
      viewportWidth: 1440,
      viewportHeight: 900,
      toolTimeoutMs: 1000,
      maxWaitSeconds: 5,
      scriptMaxLines: 10,
      scriptMaxBytes: 100,
      maxContextDeltas: 2,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.valid).toMatchObject({ enabled: false, headless: false, approvalMode: "always", viewportWidth: 1440 });
    }
  });

  it("rejects non-object payloads and wrong field types", () => {
    expect(validateBrowserSettingsPatch(null)).toEqual({
      ok: false,
      field: "settings",
      error: "Settings payload must be an object",
    });
    expect(validateBrowserSettingsPatch({ enabled: "yes" })).toMatchObject({ ok: false, field: "enabled" });
    expect(validateBrowserSettingsPatch({ headless: 1 })).toMatchObject({ ok: false, field: "headless" });
    expect(validateBrowserSettingsPatch({ approvalMode: "sometimes" })).toMatchObject({
      ok: false,
      field: "approvalMode",
    });
    expect(validateBrowserSettingsPatch({ viewportWidth: 0 })).toMatchObject({
      ok: false,
      field: "viewportWidth",
    });
    expect(validateBrowserSettingsPatch({ viewportWidth: 1.5 })).toMatchObject({
      ok: false,
      field: "viewportWidth",
    });
  });

  it("rejects relative chromePath and outputDir", () => {
    expect(validateBrowserSettingsPatch({ chromePath: "bin/chrome" })).toEqual({
      ok: false,
      field: "chromePath",
      error: "chromePath must be an absolute path",
    });
    expect(validateBrowserSettingsPatch({ outputDir: "outputs" })).toEqual({
      ok: false,
      field: "outputDir",
      error: "outputDir must be an absolute path",
    });
    const valid = validateBrowserSettingsPatch({ chromePath: "  /usr/bin/google-chrome  " });
    expect(valid).toEqual({ ok: true, valid: { chromePath: "/usr/bin/google-chrome" } });
  });

  it("keeps outputDir inside the browser data dir", () => {
    expect(validateBrowserSettingsPatch({ outputDir: "/data/dcf-browser/outputs" }, { baseDir: "/data/dcf-browser" })).toEqual({
      ok: true,
      valid: { outputDir: "/data/dcf-browser/outputs" },
    });
    expect(validateBrowserSettingsPatch({ outputDir: "/data/dcf-browser/../escape" }, { baseDir: "/data/dcf-browser" })).toEqual({
      ok: false,
      field: "outputDir",
      error: "outputDir must resolve inside the browser plugin data dir",
    });
    expect(validateBrowserSettingsPatch({ outputDir: "/data/other" }, { baseDir: "/data/dcf-browser" })).toMatchObject({
      ok: false,
      field: "outputDir",
    });
    expect(validateBrowserSettingsPatch({ outputDir: "/data/dcf-browser-evil/x" }, { baseDir: "/data/dcf-browser" })).toMatchObject({
      ok: false,
      field: "outputDir",
    });
  });

  it("handles POSIX and Windows path helpers", () => {
    expect(isAbsoluteBrowserPath("/a/b")).toBe(true);
    expect(isAbsoluteBrowserPath("C:\\Users\\me")).toBe(true);
    expect(isAbsoluteBrowserPath("relative")).toBe(false);
    expect(normalizeBrowserPath("/a/b/../c")).toBe("/a/c");
    expect(normalizeBrowserPath("C:\\a\\..\\b")).toBe("C:\\b");
    expect(isBrowserPathInside("/base", "/base")).toBe(true);
    expect(isBrowserPathInside("/base", "/base/child")).toBe(true);
    expect(isBrowserPathInside("/base", "/base2/child")).toBe(false);
  });

  it("builds the BrowserSettings model with defaults and provided values", () => {
    const settings = new BrowserSettings();
    expect(settings).toMatchObject({ ...DEFAULT_BROWSER_SETTINGS, id: "browser" });
    const custom = new BrowserSettings({ headless: false, approvalMode: "off", viewportWidth: 800 });
    expect(custom.headless).toBe(false);
    expect(custom.approvalMode).toBe("off");
    expect(custom.viewportWidth).toBe(800);
    expect(custom.id).toBe("browser");
    expect(custom.toolTimeoutMs).toBe(120000);
  });

  it("keeps the default of a field given as undefined, and leaves the given data alone", () => {
    const data = { id: undefined, enabled: false, viewportWidth: undefined, chromePath: "/usr/bin/chrome" };
    const settings = new BrowserSettings(data as never);
    expect(settings).toMatchObject({ id: "browser", enabled: false, viewportWidth: 1280, chromePath: "/usr/bin/chrome" });
    expect(Object.keys(data)).toHaveLength(4);
    expect(new BrowserSettings().enabled).toBe(true);
  });

  it("hides the id on every operation", () => {
    const operations = Metadata.get(BrowserSettings, getUIAttributeKey("id", UIKeys.HIDDEN)) as string[];
    expect([...operations].sort()).toEqual(
      [OperationKeys.CREATE, OperationKeys.READ, OperationKeys.UPDATE, OperationKeys.DELETE].sort()
    );
  });

  it("fills with defaults what a stored row does not hold", async () => {
    new RamAdapter({ user: "harness" }, "browser-settings");
    Adapter.setCurrent("browser-settings");
    const rows = ModelService.forModel(BrowserSettings);
    await rows.create(new BrowserSettings({ headless: false, viewportWidth: 800 }));
    expect(await rows.read("browser")).toMatchObject({ ...DEFAULT_BROWSER_SETTINGS, headless: false, viewportWidth: 800 });

    const service = new BrowserSettingsService();
    service.configure({ dataDir: "/data" });
    const { id, ...defaults } = DEFAULT_BROWSER_SETTINGS;
    expect(await service.get()).toEqual({ ...defaults, headless: false, viewportWidth: 800 });
    expect(await service.update({ approvalMode: "off" })).not.toHaveProperty("id");
    expect(await rows.read(id)).toMatchObject({ approvalMode: "off", headless: false, viewportWidth: 800, maxContextDeltas: 8 });
  });

  it("requires the approval mode and nothing the defaults leave out", () => {
    const settings = new BrowserSettings();
    expect(settings.hasErrors()).toBeUndefined();
    settings.approvalMode = undefined as never;
    expect(Object.keys(settings.hasErrors() ?? {})).toEqual(["approvalMode"]);
  });
});

describe("browser errors", () => {
  it("exposes BaseError subclasses with status codes", () => {
    expect(new BrowserError("boom").code).toBe(500);
    expect(new BrowserValidationError("bad").code).toBe(422);
    expect(new BrowserUrlBlockedError("blocked", "harness").code).toBe(423);
    expect(new BrowserUrlBlockedError("blocked", "harness").reason).toBe("harness");
    expect(asBrowserError(new Error("x"), "ctx")).toBeInstanceOf(BrowserError);
    const existing = new BrowserError("already");
    expect(asBrowserError(existing, "ctx")).toBe(existing);
  });
});
