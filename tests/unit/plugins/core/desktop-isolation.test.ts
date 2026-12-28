/**
 * @module tests/unit/plugins/core/desktop-isolation
 * @summary Criterion 39 of the desktop plan: the server tells the desktop page whether the
 * confined modes can isolate commands, and writes the same one-line notice to the log.
 */
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesktopIsolationController } from "../../../../plugins/core/src/backend/http/DesktopIsolationController";
import { DesktopIsolationService } from "../../../../plugins/core/src/backend/services/DesktopIsolationService";
import {
  DESKTOP_ISOLATION_NOTICE_KEY,
  DESKTOP_ISOLATION_REFUSED_MESSAGE,
} from "../../../../plugins/core/src/shared/desktop";

function i18n(lang: string): Record<string, any> {
  return JSON.parse(
    readFileSync(resolve(__dirname, `../../../../src/frontend/src/assets/i18n/${lang}.json`), "utf8")
  );
}

describe("desktop isolation notice", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the server line equal to the English notice, in both languages", () => {
    for (const lang of ["en", "pt"]) {
      const value = DESKTOP_ISOLATION_NOTICE_KEY.split(".").reduce(
        (node, key) => node?.[key],
        i18n(lang) as Record<string, any>
      );
      expect(typeof value).toBe("string");
      expect((value as string).length).toBeGreaterThan(0);
      expect((value as string).split("\n")).toHaveLength(1);
    }
    const en = i18n("en");
    expect(en["desktop"]["isolation"]["refused"]).toBe(DESKTOP_ISOLATION_REFUSED_MESSAGE);
    expect(DESKTOP_ISOLATION_REFUSED_MESSAGE).toContain("confined modes");
    expect(DESKTOP_ISOLATION_REFUSED_MESSAGE.split("\n")).toHaveLength(1);
  });

  it("is isolated when the sandbox runner confines the probe, without a log line", async () => {
    const confine = vi.fn(async () => ({ enforcement: "full" }));
    const lookup = vi.spyOn(Service, "get").mockImplementation(((key: unknown) =>
      key === "harness-sandbox-policy" ? { confine } : undefined) as never);
    const warn = vi.fn();
    const service = Object.create(DesktopIsolationService.prototype) as DesktopIsolationService;
    vi.spyOn(service, "logCtx").mockResolvedValue({
      for: () => ({ log: { warn } }),
    } as never);
    await expect(service.isolated()).resolves.toBe(true);
    expect(confine).toHaveBeenCalledTimes(1);
    expect(confine).toHaveBeenCalledWith(
      ["true"],
      { mode: "read-only", workspaceRoot: tmpdir() },
      { record: false }
    );
    expect(warn).not.toHaveBeenCalled();
    lookup.mockRestore();
  });

  it("asks again after a namespace refusal and recovers once the rule is loaded", async () => {
    const confine = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("bwrap: Creating new namespace failed: Operation not permitted")
      )
      .mockResolvedValueOnce({ enforcement: "full" });
    const lookup = vi.spyOn(Service, "get").mockImplementation(((key: unknown) =>
      key === "harness-sandbox-policy" ? { confine } : undefined) as never);
    const warn = vi.fn();
    const service = Object.create(DesktopIsolationService.prototype) as DesktopIsolationService;
    vi.spyOn(service, "logCtx").mockResolvedValue({
      for: () => ({ log: { warn } }),
    } as never);
    await expect(service.isolated()).resolves.toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(DESKTOP_ISOLATION_REFUSED_MESSAGE);
    await expect(service.isolated()).resolves.toBe(true);
    expect(confine).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    // A confirmed answer stays for the life of the process.
    await expect(service.isolated()).resolves.toBe(true);
    expect(confine).toHaveBeenCalledTimes(2);
    lookup.mockRestore();
  });

  it("logs the refused notice once across repeated refusals and keeps asking", async () => {
    const confine = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("bwrap: Creating new namespace failed: Operation not permitted")
      )
      .mockRejectedValueOnce(
        new Error("bwrap: Creating new namespace failed: Operation not permitted")
      );
    const lookup = vi.spyOn(Service, "get").mockImplementation(((key: unknown) =>
      key === "harness-sandbox-policy" ? { confine } : undefined) as never);
    const warn = vi.fn();
    const service = Object.create(DesktopIsolationService.prototype) as DesktopIsolationService;
    vi.spyOn(service, "logCtx").mockResolvedValue({
      for: () => ({ log: { warn } }),
    } as never);
    await expect(service.isolated()).resolves.toBe(false);
    await expect(service.isolated()).resolves.toBe(false);
    expect(confine).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(DESKTOP_ISOLATION_REFUSED_MESSAGE);
    lookup.mockRestore();
  });

  it("does not report another sandbox failure as a missing namespace", async () => {
    const confine = vi.fn(async () => {
      throw new Error(
        'the sandbox runner reported "partial" enforcement for the confined mode "read-only"; refusing to run the command unconfined'
      );
    });
    const lookup = vi.spyOn(Service, "get").mockImplementation(((key: unknown) =>
      key === "harness-sandbox-policy" ? { confine } : undefined) as never);
    const warn = vi.fn();
    const service = Object.create(DesktopIsolationService.prototype) as DesktopIsolationService;
    vi.spyOn(service, "logCtx").mockResolvedValue({
      for: () => ({ log: { warn } }),
    } as never);
    await expect(service.isolated()).rejects.toThrow(/partial/);
    expect(warn).not.toHaveBeenCalledWith(DESKTOP_ISOLATION_REFUSED_MESSAGE);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("partial"));
    lookup.mockRestore();
  });

  it("serves the answer on GET /desktop/isolation", async () => {
    const isolated = vi.fn(async () => false);
    vi.spyOn(Service, "get").mockReturnValue({ isolated } as never);
    const context = { request: "context" };
    const controller = new DesktopIsolationController(context as never);
    await expect(controller.isolation()).resolves.toEqual({ isolated: false });
    expect(isolated).toHaveBeenCalledWith(context);
  });
});
