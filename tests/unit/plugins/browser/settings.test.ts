import "reflect-metadata";
import {
  DEFAULT_BROWSER_SETTINGS,
  isAbsoluteBrowserPath,
  isBrowserPathInside,
  normalizeBrowserPath,
  validateBrowserSettingsPatch,
} from "../../../../plugins/browser/src/shared/settings";
import { BROWSER_SETTINGS_ID } from "../../../../plugins/browser/src/shared/constants";
import { BrowserSettings } from "../../../../plugins/browser/src/shared/models/BrowserSettings";
import { BrowserError, BrowserValidationError, BrowserUrlBlockedError, asBrowserError } from "../../../../plugins/browser/src/shared/errors";

describe("browser settings validator", () => {
  it("exports the dsh defaults", () => {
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
    expect(validateBrowserSettingsPatch({ outputDir: "/data/skt-browser/outputs" }, { baseDir: "/data/skt-browser" })).toEqual({
      ok: true,
      valid: { outputDir: "/data/skt-browser/outputs" },
    });
    expect(validateBrowserSettingsPatch({ outputDir: "/data/skt-browser/../escape" }, { baseDir: "/data/skt-browser" })).toEqual({
      ok: false,
      field: "outputDir",
      error: "outputDir must resolve inside the browser plugin data dir",
    });
    expect(validateBrowserSettingsPatch({ outputDir: "/data/other" }, { baseDir: "/data/skt-browser" })).toMatchObject({
      ok: false,
      field: "outputDir",
    });
    expect(validateBrowserSettingsPatch({ outputDir: "/data/skt-browser-evil/x" }, { baseDir: "/data/skt-browser" })).toMatchObject({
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
    expect(settings.id).toBe(BROWSER_SETTINGS_ID);
    expect(settings.enabled).toBe(true);
    expect(settings.viewportWidth).toBe(1280);
    const custom = new BrowserSettings({ headless: false, approvalMode: "off", viewportWidth: 800 });
    expect(custom.headless).toBe(false);
    expect(custom.approvalMode).toBe("off");
    expect(custom.viewportWidth).toBe(800);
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
