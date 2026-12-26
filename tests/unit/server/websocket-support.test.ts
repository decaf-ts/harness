/**
 * @module harness/tests/unit/server/websocket-support
 * @summary Whether this Node filters WebSocket upgrades, and the one warning of the door when it
 * does not: a server without `shouldUpgradeCallback` stays off and names the range that works.
 */
import "reflect-metadata";
import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { WEBSOCKET_NODE_RANGE, websocketSupport } from "../../../harness-plugin-sdk/src/updates";
import { LiveDoor } from "../../../src/backend/server/live/LiveDoor";
import { LiveService } from "../../../src/backend/core/live/LiveService";
import { createSourceRules, createTokenRule } from "../../../src/backend/server/bootstrap";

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
      const server = new EventEmitter() as unknown as Server & { shouldUpgradeCallback?: unknown };
      const rules = createSourceRules("127.0.0.1");
      const door = new LiveDoor({
        live: new LiveService(),
        hostAllowed: rules.host,
        originAllowed: rules.origin,
        tokenAllowed: createTokenRule("127.0.0.1", ""),
      });
      door.attach(server);
      expect(server.listenerCount("upgrade")).toBe(0);
      expect(server.shouldUpgradeCallback).toBeUndefined();
      const lines = warn.mock.calls.map((args) => args.map(String).join(" "));
      expect(lines.filter((line) => line.includes(WEBSOCKET_NODE_RANGE))).toHaveLength(1);
      expect(lines[0]).toContain(process.version);
      door.close();
    } finally {
      warn.mockRestore();
    }
  });
});
