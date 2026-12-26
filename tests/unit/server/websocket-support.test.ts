/**
 * @module harness/tests/unit/server/websocket-support
 * @summary Whether this Node filters WebSocket upgrades, and what the door, the terminal status and
 * the browser status say when it does not: a server without `shouldUpgradeCallback` stays off and
 * names the range that works.
 */
import "reflect-metadata";
import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { WEBSOCKET_NODE_RANGE, websocketSupport } from "../../../harness-plugin-sdk/src/updates";

const mocked = vi.hoisted(() => ({ reason: undefined as string | undefined }));

vi.mock("@decaf-ts/harness-plugin-sdk/backend", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, websocketSupport: () => mocked.reason };
});

import { Service } from "@decaf-ts/core";
import { LiveDoor } from "../../../src/backend/server/live/LiveDoor";
import { LiveService } from "../../../src/backend/core/live/LiveService";
import { createSourceRules, createTokenRule } from "../../../src/backend/server/bootstrap";
import { TerminalLiveService } from "../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { TerminalSettingsService } from "../../../plugins/terminal/src/backend/services/TerminalSettingsService";
import { BrowserController } from "../../../plugins/browser/src/backend/http/BrowserController";

const REASON = `Node v22.17.0 cannot filter WebSocket upgrades; the terminal and the live image need Node ${WEBSOCKET_NODE_RANGE}`;

describe("WebSocket support of this Node", () => {
  it("C48 says nothing when the server has shouldUpgradeCallback, and names the version and range when it does not", () => {
    const capable = createServer();
    try {
      expect(websocketSupport(capable)).toBeUndefined();
    } finally {
      capable.close();
    }
    const plain = new EventEmitter() as unknown as Server;
    const reason = websocketSupport(plain);
    expect(reason).toBeTypeOf("string");
    expect(reason).toContain(process.version);
    expect(reason).toContain(WEBSOCKET_NODE_RANGE);
    expect(WEBSOCKET_NODE_RANGE).toBe("^22.21.0 || >=24.9.0");
  });

  it("C48 the door stays off and warns once with the reason when the server cannot filter upgrades", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const plain = new EventEmitter() as unknown as Server & { shouldUpgradeCallback?: unknown };
      const reason = websocketSupport(plain)!;
      mocked.reason = reason;
      const rules = createSourceRules("127.0.0.1");
      const door = new LiveDoor({
        live: new LiveService(),
        hostAllowed: rules.host,
        originAllowed: rules.origin,
        tokenAllowed: createTokenRule("127.0.0.1", ""),
      });
      door.attach(plain);
      expect(plain.listenerCount("upgrade")).toBe(0);
      expect(plain.shouldUpgradeCallback).toBeUndefined();
      const lines = warn.mock.calls.map((args) => args.map(String).join(" "));
      expect(lines.filter((line) => line.includes(WEBSOCKET_NODE_RANGE))).toHaveLength(1);
      expect(lines[0]).toContain(process.version);
      door.close();
    } finally {
      mocked.reason = undefined;
      warn.mockRestore();
    }
  });

  it("C48 the terminal status is unavailable with the reason and no repair command", async () => {
    new TerminalSettingsService();
    const live = new TerminalLiveService();
    live.configure({ workspaceRoot: process.cwd() });
    mocked.reason = REASON;
    try {
      const status = await live.status();
      expect(status.available).toBe(false);
      expect(status.cause).toBe(REASON);
      expect(status.command).toBeUndefined();
      expect(status.shellName.length).toBeGreaterThan(0);
    } finally {
      mocked.reason = undefined;
      await live.dispose().catch(() => undefined);
    }
  });

  it("C48 the browser chrome status carries the reason", async () => {
    const find = Service.get.bind(Service);
    const settings = { get: async () => ({ enabled: true }) };
    const runtime = { activeSessions: 0 };
    const chrome = { resolve: async () => ({ chrome: undefined, searched: [] }), noChrome: () => ({ state: "no-chrome" }) };
    const get = vi.spyOn(Service, "get").mockImplementation(((key: unknown) =>
      key === "harness-browser-settings"
        ? settings
        : key === "harness-browser-runtime"
          ? runtime
          : key === "harness-browser-chrome"
            ? chrome
            : find(key as never)) as never);
    mocked.reason = REASON;
    try {
      const answer: [number, any] = [0, undefined];
      const response = {
        status: (code: number) => ((answer[0] = code), response),
        json: (body: unknown) => ((answer[1] = body), response),
      };
      await new BrowserController(undefined as never).chromeStatus(response as never);
      expect(answer[0]).toBe(200);
      expect(answer[1]).toMatchObject({ state: "no-chrome", cause: REASON, activeSessions: 0 });
    } finally {
      mocked.reason = undefined;
      get.mockRestore();
    }
  });
});
