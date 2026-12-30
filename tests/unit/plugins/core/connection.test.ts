/**
 * @module harness/tests/unit/plugins/core/connection.test
 * @summary The connection classes of the page run without Angular, and the choice of the type is one rule.
 */
import "@angular/compiler";
import { DOCUMENT } from "@angular/common";
import { createEnvironmentInjector, ɵINJECTOR_SCOPE as INJECTOR_SCOPE } from "@angular/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  DcfHarnessConnectionService,
  type HarnessUpdates,
} from "../../../../plugins/core/src/ui/connection/connection.service";
import { HARNESS_UI_API_BASE } from "../../../../plugins/core/src/ui/api/harness-api.service";
import { HarnessPreferencesService } from "../../../../plugins/core/src/ui/preferences/harness-preferences.service";
import { CONNECTION_TYPE, connectionType, HARNESS_CONNECTION_TYPE } from "../../../../src/shared/updates";

/** The type of each adapter the service made. */
const made = vi.hoisted(() => [] as string[]);
/** Each `rest` call the service made on an adapter. */
const rests = vi.hoisted(() => [] as boolean[]);

vi.mock("../../../../plugins/core/src/ui/connection/ConnectionAdapter", () => ({
  ConnectionAdapter: class {
    constructor(type: string) {
      made.push(type);
    }
    item = () => () => undefined;
    rest = (hidden: boolean) => {
      rests.push(hidden);
    };
  },
}));

/** A page that can be hidden and seen. */
interface Tab {
  hidden: boolean;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  toggle(hidden: boolean): void;
}

function tab(hidden = false): Tab {
  const listeners = new Set<() => void>();
  const doc: Tab = {
    hidden,
    addEventListener: (type, listener) => {
      if (type === "visibilitychange") listeners.add(listener);
    },
    removeEventListener: (_type, listener) => void listeners.delete(listener),
    toggle: (value) => {
      doc.hidden = value;
      for (const listener of listeners) listener();
    },
  };
  return doc;
}

/** The service of one page whose stored setting is `stored`, shown in `doc`. */
function connections(stored: string, doc: Tab = tab()): DcfHarnessConnectionService {
  made.length = 0;
  rests.length = 0;
  return createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: "root" },
      { provide: DOCUMENT, useValue: doc },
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
      "plugins/core/src/ui/connection/ReadCache.ts",
      "plugins/core/src/ui/connection/WebSocketDispatcher.ts",
      "src/shared/updates.ts",
    ]) {
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).not.toMatch(/from "@angular\//);
    }
  });

  it("C12 read and drop share one cache across every entry, also an own connection", async () => {
    const service = connections(SSE);
    const one = service.for({}, "one");
    const other = service.for({ own: true }, "two");
    const load = vi.fn(async () => ({ n: 1 }));
    expect(await one.read("GeneralSettings", "/general-settings", load)).toEqual({ n: 1 });
    expect(await other.read("GeneralSettings", "/general-settings", load)).toEqual({ n: 1 });
    expect(load).toHaveBeenCalledTimes(1);
    other.drop("GeneralSettings");
    await one.read("GeneralSettings", "/general-settings", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("C21 the declared type wins, else the stored one, else SSE", () => {
    expect(connectionType(WEBSOCKET, SSE)).toBe(WEBSOCKET);
    expect(connectionType(undefined, WEBSOCKET)).toBe(WEBSOCKET);
    expect(connectionType(SSE, WEBSOCKET)).toBe(SSE);
    for (const unreadable of [undefined, null, "", "carrier-pigeon"]) {
      expect(connectionType(undefined, unreadable)).toBe(SSE);
    }
  });

  it("S4 a valid forced type wins over declared and stored; an invalid one is ignored", () => {
    expect(connectionType(SSE, SSE, WEBSOCKET)).toBe(WEBSOCKET);
    expect(connectionType(WEBSOCKET, WEBSOCKET, SSE)).toBe(SSE);
    expect(connectionType(SSE, SSE, "invalid")).toBe(SSE);
    expect(connectionType(SSE, SSE, undefined)).toBe(SSE);
  });

  it("S4 the page global forces WebSocket once at load, also for a plugin that declares SSE", async () => {
    const globals = globalThis as Record<string, unknown>;
    const previous = globals[HARNESS_CONNECTION_TYPE];
    globals[HARNESS_CONNECTION_TYPE] = WEBSOCKET;
    try {
      const service = connections(SSE);
      await observe(service.for({ type: SSE }, "a"), service.for({ own: true }, "b"));
      expect(made).toEqual([WEBSOCKET, WEBSOCKET]);
    } finally {
      if (previous === undefined) delete globals[HARNESS_CONNECTION_TYPE];
      else globals[HARNESS_CONNECTION_TYPE] = previous;
    }
  });

  it("C03 hidden and seen: rest(true) once after the wait, rest(false) once; a short hide calls nothing", async () => {
    const doc = tab();
    const service = connections(SSE, doc);
    await observe(service.for({}, "one"));
    doc.toggle(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(rests).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(rests).toEqual([true]);
    doc.toggle(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(rests).toEqual([true, false]);
    doc.toggle(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    doc.toggle(false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(rests).toEqual([true, false]);
  });

  it("F1 a first item asked during the wait of a hidden page is followed once the page is seen", async () => {
    const doc = tab();
    const service = connections(SSE, doc);
    doc.toggle(true);
    await observe(service.for({}, "one"));
    doc.toggle(false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(rests).toEqual([]);
    doc.toggle(true);
    await new Promise((resolve) => setTimeout(resolve, 300));
    doc.toggle(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(rests).toEqual([true, false]);
  });
});
