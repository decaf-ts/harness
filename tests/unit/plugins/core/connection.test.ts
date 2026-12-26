/**
 * @module harness/tests/unit/plugins/core/connection.test
 * @summary The connection classes of the page run without Angular, and the choice of the type is one rule.
 */
import "@angular/compiler";
import { createEnvironmentInjector, ɵINJECTOR_SCOPE as INJECTOR_SCOPE } from "@angular/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  DcfHarnessConnectionService,
  type HarnessUpdates,
} from "../../../../plugins/core/src/ui/connection/connection.service";
import { HARNESS_UI_API_BASE } from "../../../../src/ui/harness/api/harness-api.service";
import { HarnessPreferencesService } from "../../../../src/ui/harness/settings/harness-preferences.service";
import { CONNECTION_TYPE, connectionType } from "../../../../src/shared/updates";

/** The type of each adapter the service made. */
const made = vi.hoisted(() => [] as string[]);

vi.mock("../../../../plugins/core/src/ui/connection/ConnectionAdapter", () => ({
  ConnectionAdapter: class {
    constructor(type: string) {
      made.push(type);
    }
    item = () => () => undefined;
  },
}));

/** The service of one page whose stored setting is `stored`. */
function connections(stored: string): DcfHarnessConnectionService {
  made.length = 0;
  return createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: "root" },
      { provide: HARNESS_UI_API_BASE, useValue: "" },
      { provide: HarnessPreferencesService, useValue: { loaded: Promise.resolve(), general: () => ({ connection: stored }) } },
    ],
    null as never
  ).get(DcfHarnessConnectionService);
}

/** Observes one item on each entry and waits until the service has asked for it. */
async function observe(...entries: HarnessUpdates[]): Promise<void> {
  for (const entry of entries) entry.observe("Name", "id", () => undefined);
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe("connection of the page", () => {
  const { SSE, WEBSOCKET } = CONNECTION_TYPE;

  it("C01 two plugins that share and one with its own make 2 connections; with no item, none", async () => {
    const service = connections(SSE);
    const own = service.for({ own: true }, "three");
    await observe();
    expect(made).toEqual([]);
    await observe(service.for({ own: false }, "one"), service.for({}, "two"), own);
    expect(made).toEqual([SSE, SSE]);
  });

  it("C02 the given type is used whatever is stored; without it the stored one, also with its own", async () => {
    for (const [stored, given] of [
      [SSE, WEBSOCKET],
      [WEBSOCKET, SSE],
    ]) {
      const service = connections(stored);
      await observe(service.for({ type: given }, "a"), service.for({ type: given, own: true }, "b"));
      expect(made).toEqual([given, given]);
    }
    for (const stored of [SSE, WEBSOCKET]) {
      const service = connections(stored);
      await observe(service.for({}, "a"), service.for({ own: true }, "b"));
      expect(made).toEqual([stored, stored]);
    }
  });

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
    expect(connectionType(WEBSOCKET, SSE)).toBe(WEBSOCKET);
    expect(connectionType(undefined, WEBSOCKET)).toBe(WEBSOCKET);
    expect(connectionType(SSE, WEBSOCKET)).toBe(SSE);
    for (const unreadable of [undefined, null, "", "carrier-pigeon"]) {
      expect(connectionType(undefined, unreadable)).toBe(SSE);
    }
  });
});
