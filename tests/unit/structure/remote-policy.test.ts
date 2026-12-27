/**
 * @module harness/tests/unit/structure/remote-policy.test
 * @summary The one device list and its default-deny matcher: unknown routes, generated routes and
 * unlisted plugin routes are refused; the runtime route table is checked in
 * `tests/integration/server/remote-device-routes.test.ts` (C44).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEVICE_ROUTES,
  assertDeviceRoute,
  deviceMayObserveTopic,
  deviceMayOpenLiveStream,
  deviceRouteRuleFor,
  matchDeviceRoute,
} from "../../../src/shared/remote/device-routes";
import type { RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";

const ROOT = resolve(__dirname, "../../..");
const PHONE: RemoteVisitor = { id: "d1", label: "Phone", terminal: false };
const TERMINAL_PHONE: RemoteVisitor = { id: "d2", label: "Phone", terminal: true };
const FULL_PHONE: RemoteVisitor = { id: "d3", label: "Phone", terminal: false, access: "full" };

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", "dist", "lib", "ui", "tests", "assets"].includes(entry.name)) continue;
      out.push(...sourceFiles(rel));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      out.push(rel);
    }
  }
  return out;
}

describe("remote device route list (door 6)", () => {
  it("is one non-empty list with a reason per route and no duplicate method and path", () => {
    expect(DEVICE_ROUTES.length).toBeGreaterThan(120);
    const keys = new Set<string>();
    for (const rule of DEVICE_ROUTES) {
      expect(rule.method, JSON.stringify(rule)).toMatch(/^(GET|POST|PUT|PATCH|DELETE|ALL)$/);
      expect(rule.path.startsWith("/"), JSON.stringify(rule)).toBe(true);
      expect(rule.reason.trim().length, JSON.stringify(rule)).toBeGreaterThan(0);
      const key = `${rule.method} ${rule.path}`;
      expect(keys.has(key), `duplicate ${key}`).toBe(false);
      keys.add(key);
    }
  });

  it("refuses an unknown route and a new generated-looking route by default", () => {
    for (const path of [
      "/brand-new/thing",
      "/harness-permission-selections",
      "/harness-workspaces/ws-1",
      "/cli/claude",
      "/plugins/x/disable",
      "/terminal/settings",
    ]) {
      expect(() => assertDeviceRoute(PHONE, path.includes("disable") ? "POST" : "GET", path)).toThrow(
        /not open to a remote device/
      );
      expect(deviceRouteRuleFor("GET", path)).toBeUndefined();
    }
  });

  it("allows the routes named in the plan and matches parameters and trailing slashes", () => {
    expect(() => assertDeviceRoute(PHONE, "GET", "/sessions")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "GET", "/sessions/abc/history/")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "POST", "/sessions/abc/messages")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "GET", "/workspaces/ws/files/tree")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "POST", "/approvals/a1")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "PUT", "/terminal/settings")).toThrow(/not open/);
    expect(() => assertDeviceRoute(PHONE, "PUT", "/cli/claude")).toThrow(/not open/);
  });

  it("opens terminal and job routes only when Terminal on devices is on", () => {
    expect(() => assertDeviceRoute(PHONE, "POST", "/jobs")).toThrow(/Terminal on devices/);
    expect(() => assertDeviceRoute(PHONE, "GET", "/terminal/pty/sessions")).toThrow(/Terminal on devices/);
    expect(() => assertDeviceRoute(TERMINAL_PHONE, "POST", "/jobs")).not.toThrow();
    expect(() => assertDeviceRoute(TERMINAL_PHONE, "GET", "/terminal/pty/sessions")).not.toThrow();
    // The terminal switch never opens its settings.
    expect(() => assertDeviceRoute(TERMINAL_PHONE, "PUT", "/terminal/settings")).toThrow(/not open/);
  });

  it("refuses every settings write to a device", () => {
    for (const path of [
      "/general-settings",
      "/workspace-settings",
      "/files/settings",
      "/git/settings",
      "/side-panel/settings",
      "/memory/settings",
      "/modlens/settings",
      "/genui/settings",
      "/workflow/settings",
      "/workflow/roles/agent",
      "/ai/routing",
      "/ai/budget",
    ]) {
      expect(deviceRouteRuleFor("PUT", path), path).toBeUndefined();
      expect(() => assertDeviceRoute(PHONE, "PUT", path), path).toThrow(/not open to a remote device/);
    }
    expect(deviceRouteRuleFor("POST", "/workspaces/ws-1/select")).toBeUndefined();
  });

  it("uses the real recovery paths and no route of the reference-only dummy plugin", () => {
    expect(() => assertDeviceRoute(PHONE, "GET", "/session-auto-resume")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "GET", "/session-auto-resume/stream")).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "POST", "/session-auto-resume/decide")).not.toThrow();
    for (const [method, path] of [
      ["GET", "/"],
      ["GET", "/stream"],
      ["POST", "/decide"],
      ["GET", "/dummy/ping"],
      ["GET", "/dummy/notes"],
      ["GET", "/dummy/settings"],
      ["POST", "/dummy/notes"],
      ["DELETE", "/dummy/notes/n1"],
    ] as Array<[string, string]>) {
      expect(deviceRouteRuleFor(method, path), `${method} ${path}`).toBeUndefined();
    }
  });

  it("allows only the screen update sources to a device", () => {
    expect(deviceMayObserveTopic(PHONE, "Session.*.abc")).toBe(true);
    expect(deviceMayObserveTopic(PHONE, "Notice.*.all")).toBe(true);
    expect(deviceMayObserveTopic(PHONE, "Secret.*.x")).toBe(false);
    expect(deviceMayObserveTopic(PHONE, "not-a-topic")).toBe(false);
  });

  it("follows the Terminal item from a device only while Terminal on devices is on; the browser items never", () => {
    expect(deviceMayObserveTopic(PHONE, "Terminal.*.page-1")).toBe(false);
    expect(deviceMayObserveTopic(TERMINAL_PHONE, "Terminal.*.page-1")).toBe(true);
    for (const visitor of [PHONE, TERMINAL_PHONE]) {
      expect(deviceMayObserveTopic(visitor, "BrowserView.*.[%22v%22%2Cnull]")).toBe(false);
      expect(deviceMayObserveTopic(visitor, "BrowserInstall.*.all")).toBe(false);
    }
  });

  it("lets a full-access visitor answer as the person at the computer", () => {
    for (const [method, path] of [
      ["GET", "/general-settings"],
      ["PUT", "/general-settings"],
      ["PUT", "/workspace-settings"],
      ["POST", "/plugins/x/disable"],
      ["POST", "/providers"],
      ["PUT", "/terminal/settings"],
      ["POST", "/jobs"],
      ["GET", "/remote/state"],
      ["POST", "/brand-new/thing"],
    ] as Array<[string, string]>) {
      expect(() => assertDeviceRoute(FULL_PHONE, method, path), `${method} ${path}`).not.toThrow();
      expect(matchDeviceRoute(method, path, FULL_PHONE), `${method} ${path}`).toBeDefined();
    }
    expect(deviceMayObserveTopic(FULL_PHONE, "Secret.*.x")).toBe(true);
    expect(deviceMayOpenLiveStream(FULL_PHONE, "anything")).toBe(true);
    expect(deviceMayOpenLiveStream(PHONE, "anything")).toBe(false);
    // An access-less visitor stays under the limited rules.
    expect(() => assertDeviceRoute(PHONE, "PUT", "/general-settings")).toThrow(/not open/);
  });

  it("has no @ComputerOnly mark left in controllers or plugins", () => {
    const offenders = ["src/backend/server", "plugins"]
      .flatMap(sourceFiles)
      .filter((file) => !file.endsWith(".spec.ts") && !file.includes("/tests/"))
      .filter((file) => /@ComputerOnly\s*\(/.test(readFileSync(join(ROOT, file), "utf8")))
      .map((file) => relative(ROOT, join(ROOT, file)));
    expect(offenders).toEqual([]);
  });
});
