/**
 * @module harness/tests/unit/plugins/core/connection.test
 * @summary The connection classes of the page run without Angular, and the choice of the type is one rule.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONNECTION_TYPE, connectionType } from "../../../../src/shared/updates";

describe("connection of the page", () => {
  it("C20 the adapter, the WebSocket dispatcher and the shared contract import nothing of Angular", () => {
    for (const file of [
      "plugins/core/src/ui/connection/ConnectionAdapter.ts",
      "plugins/core/src/ui/connection/WebSocketDispatcher.ts",
      "src/shared/updates.ts",
    ]) {
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).not.toMatch(/from "@angular\//);
    }
  });

  it("C21 the declared type wins, else the stored one, else SSE", () => {
    const { SSE, WEBSOCKET } = CONNECTION_TYPE;
    expect(connectionType(WEBSOCKET, SSE)).toBe(WEBSOCKET);
    expect(connectionType(undefined, WEBSOCKET)).toBe(WEBSOCKET);
    expect(connectionType(SSE, WEBSOCKET)).toBe(SSE);
    for (const unreadable of [undefined, null, "", "carrier-pigeon"]) {
      expect(connectionType(undefined, unreadable)).toBe(SSE);
    }
  });
});
