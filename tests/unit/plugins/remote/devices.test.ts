/**
 * @module harness/tests/unit/plugins/remote/devices.test
 * @summary Requests to enter, their limits, the 5-minute wait, the cookie once and the 30 days of a device.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteDevice } from "../../../../plugins/remote/src/backend/models/RemoteDevice";
import {
  DEVICE_TTL_MS,
  REMOTE_DEVICE_COOKIE,
  RemoteDevicesService,
  deviceCookieHeader,
  parseDeviceCookie,
} from "../../../../plugins/remote/src/backend/services/RemoteDevicesService";
import { RemoteLimitError, RemoteValidationError } from "../../../../plugins/remote/src/shared/errors";

const T0 = new Date("2026-01-01T00:00:00.000Z").getTime();
const CONTEXT = { way: "tailscale" as const, host: "box.tail1234.ts.net", enteredBy: "owner" };
let service: RemoteDevicesService;
const alias = `remote-devices-${randomUUID()}`;
const disconnects: string[] = [];

beforeAll(() => {
  new RamAdapter({ user: "harness" }, alias);
  Adapter.setCurrent(alias);
});

beforeEach(async () => {
  const rows = ModelService.forModel(RemoteDevice);
  for (const row of (await rows.select().execute()) as RemoteDevice[]) {
    await rows.delete(row.id);
  }
  disconnects.length = 0;
  service = new RemoteDevicesService();
  service.configureDisconnect((id) => disconnects.push(id));
});

afterEach(async () => {
  await service.dispose();
  vi.useRealTimers();
});

function cookieOf(setCookie: string): string {
  const match = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(setCookie);
  expect(match).not.toBeNull();
  return match![1];
}

describe("RemoteDevicesService", () => {
  it("C13 requests go waiting to admitted, denied or expired; names are cleaned and bounded", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const clean = await service.createRequest("  Maria\u0000\u001b ", "100.64.0.2");
    expect(clean.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect((await service.requestState(clean.id))?.state).toBe("waiting");
    expect(service.waitingViews()).toHaveLength(1);
    expect(service.waitingViews()[0].label).toBe("Maria");
    expect(service.waitingViews()[0].address).toBe("100.64.0.2");
    expect(service.waitingViews()[0].timeLeftMs).toBe(5 * 60 * 1000);

    const markup = await service.createRequest("<b>Tablet</b>", "100.64.0.3");
    expect(service.waitingViews().find((row) => row.id === markup.id)?.label).toBe("<b>Tablet</b>");

    await expect(service.createRequest("x".repeat(41), "100.64.0.4")).rejects.toBeInstanceOf(RemoteValidationError);
    await expect(service.createRequest("   ", "100.64.0.4")).rejects.toMatchObject({ code: 400 });
    await expect(service.createRequest(42 as unknown, "100.64.0.4")).rejects.toBeInstanceOf(RemoteValidationError);

    expect(await service.decide(markup.id, false, CONTEXT)).toBe(true);
    expect(await service.requestState(markup.id)).toEqual({ state: "denied" });
    expect(await service.decide("unknown", true, CONTEXT)).toBe(false);
    expect(await service.requestState("unknown")).toBeUndefined();

    expect(await service.decide(clean.id, true, CONTEXT)).toBe(true);
    const admitted = await service.requestState(clean.id);
    expect(admitted?.state).toBe("admitted");
    expect(admitted?.setCookie).toBeDefined();
    const cookie = cookieOf(admitted!.setCookie!);
    expect(admitted!.setCookie).toMatch(
      new RegExp(`^__Host-harness-device=[A-Za-z0-9_-]{43}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000$`)
    );
    // The cookie is given once; the row keeps only its SHA-256 hash.
    expect(await service.requestState(clean.id)).toEqual({ state: "admitted" });
    const views = await service.views();
    expect(views).toHaveLength(1);
    expect(views[0].label).toBe("Maria");
    expect(views[0].way).toBe("tailscale");
    expect(JSON.stringify(views)).not.toContain(cookie);
    expect((service as any).devices.get(views[0].id).tokenHash).toBe(
      createHash("sha256").update(cookie, "utf8").digest("hex")
    );
    expect(deviceCookieHeader("x".repeat(43))).toBe(
      `__Host-harness-device=${"x".repeat(43)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000`
    );
    expect(parseDeviceCookie(`a=1; ${REMOTE_DEVICE_COOKIE}=${cookie}; b=2`)).toBe(cookie);
    expect(parseDeviceCookie(`a=1; ${REMOTE_DEVICE_COOKIE}=too-short`)).toBeUndefined();

    vi.advanceTimersByTime(0);
    vi.setSystemTime(T0 + 5 * 60 * 1000 + 1);
    const late = await service.createRequest("Late", "100.64.0.5");
    expect((await service.requestState(late.id))?.state).toBe("waiting");
    vi.setSystemTime(T0 + 10 * 60 * 1000 + 2);
    expect((await service.requestState(late.id))?.state).toBe("expired");
    expect(await service.decide(late.id, true, CONTEXT)).toBe(false);
    // Expired requests are gone from the waiting list.
    expect(service.waitingViews().filter((row) => row.id === late.id)).toHaveLength(0);
  });

  it("C14 at most 5 requests wait at once and 2 for one address; 429 above that", async () => {
    const created: string[] = [];
    for (const address of ["10.0.0.1", "10.0.0.2"]) {
      created.push((await service.createRequest("A", address)).id);
      created.push((await service.createRequest("B", address)).id);
    }
    created.push((await service.createRequest("C", "10.0.0.3")).id);
    await expect(service.createRequest("D", "10.0.0.4")).rejects.toBeInstanceOf(RemoteLimitError);
    await expect(service.createRequest("E", "10.0.0.4")).rejects.toMatchObject({ code: 429 });
    expect(service.waitingViews()).toHaveLength(5);
    // A denied request leaves the count.
    expect(await service.decide(created[0], false, CONTEXT)).toBe(true);
    expect((await service.createRequest("F", "10.0.0.4")).id).toBeTruthy();
    // Two for one address is the bound of the address too.
    await expect(service.createRequest("G", "10.0.0.3")).rejects.toMatchObject({ code: 429 });
  });

  it("C14c counts two waiting for one confirmed address even with a fresh entrant cookie", async () => {
    await service.createRequest("A", "100.64.0.77", { deviceKey: "cookie-a" });
    await service.createRequest("B", "100.64.0.77", { deviceKey: "cookie-b" });
    await expect(
      service.createRequest("C", "100.64.0.77", { deviceKey: "cookie-c" })
    ).rejects.toMatchObject({ code: 429 });
  });

  it("C14d reserves the door's places before a lookup and releases them", async () => {
    const releases = Array.from({ length: 5 }, () => service.reserveRequestSlot());
    expect(() => service.reserveRequestSlot()).toThrow(RemoteLimitError);
    await expect(service.createRequest("A", "10.9.0.1")).rejects.toBeInstanceOf(RemoteLimitError);
    releases[0]();
    const local = await service.createRequest("B", "10.9.0.1");
    expect(local.id).toBeTruthy();
    for (const release of releases.slice(1)) release();
  });

  it("does not write a device name or an address to the log", async () => {
    const seen: unknown[] = [];
    const original = (service as any).logCtx;
    (service as any).logCtx = async () => ({
      for: () => ({
        log: {
          info: (_message: string, meta?: unknown) => {
            if (meta !== undefined) seen.push(meta);
          },
        },
      }),
    });
    try {
      const asked = await service.createRequest("Maria Person", "100.64.9.9");
      await service.decide(asked.id, true, CONTEXT);
    } finally {
      (service as any).logCtx = original;
    }
    const logged = JSON.stringify(seen);
    expect(logged).not.toContain("Maria Person");
    expect(logged).not.toContain("100.64.9.9");
  });

  it("C14b the in-memory request map stays bounded when old requests pile up", async () => {
    for (let i = 0; i < 150; i += 1) {
      const asked = await service.createRequest(`R${i}`, `10.1.0.${i % 250}`);
      await service.decide(asked.id, false, CONTEXT);
    }
    expect((service as any).requests.size).toBeLessThanOrEqual(100);
  });

  it("admits one request once even twice at the same time, and leave ends its connections", async () => {
    const asked = await service.createRequest("Phone", "10.0.0.9");
    const [first, second] = await Promise.all([
      service.decide(asked.id, true, CONTEXT),
      service.decide(asked.id, true, CONTEXT),
    ]);
    expect([first, second]).toEqual([true, true]);
    expect(await service.views()).toHaveLength(1);
    const cookie = cookieOf((await service.requestState(asked.id))!.setCookie!);
    disconnects.length = 0;
    expect(await service.leave(cookie)).toBe(true);
    expect(disconnects).toHaveLength(1);
    await expect(service.createRequest("Other", "10.0.0.9")).resolves.toBeTruthy();
    // A failing delete still cuts the connections of the revoked device.
    const again = await service.createRequest("Again", "10.0.0.10");
    await service.decide(again.id, true, CONTEXT);
    const againCookie = cookieOf((await service.requestState(again.id))!.setCookie!);
    const device = (await service.views())[0];
    disconnects.length = 0;
    const originalRepo = (service as any).repo;
    (service as any).repo = () => ({
      delete: async () => {
        throw new Error("disk full");
      },
      select: () => ({ execute: async () => [] }),
    });
    try {
      await expect(service.revokeDevice(device.id)).rejects.toThrow("disk full");
      expect(disconnects).toContain(device.id);
    } finally {
      (service as any).repo = originalRepo;
    }
    void againCookie;
  });

  it("carries the access choice to the visitor and updates an open visitor at once", async () => {
    const asked = await service.createRequest("Phone", "10.0.0.50");
    await service.decide(asked.id, true, CONTEXT);
    const cookie = cookieOf((await service.requestState(asked.id))!.setCookie!);
    const visitor = await service.authenticate(cookie, false, "full");
    expect(visitor).toMatchObject({ access: "full", terminal: true });
    service.syncSettings("limited", false);
    expect(visitor).toMatchObject({ access: "limited", terminal: false });
    service.syncSettings("limited", true);
    expect(visitor).toMatchObject({ access: "limited", terminal: true });
    const again = await service.authenticate(cookie, false, "full");
    expect(again).toBe(visitor);
    expect(again).toMatchObject({ access: "full", terminal: true });
  });

  it("C17 a device enters at 30 days minus 1 ms, not at 30 days, and its open stream ends", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const first = await service.createRequest("Phone", "100.64.0.2");
    await service.decide(first.id, true, CONTEXT);
    const cookie = cookieOf((await service.requestState(first.id))!.setCookie!);
    const device = (await service.views())[0];
    expect(device.expiresAt).toBe(T0 + DEVICE_TTL_MS);

    vi.setSystemTime(T0 + DEVICE_TTL_MS - 1);
    expect((await service.authenticate(cookie, false))?.id).toBe(device.id);
    expect(disconnects).toEqual([]);

    vi.setSystemTime(T0 + DEVICE_TTL_MS);
    expect(await service.authenticate(cookie, false)).toBeUndefined();
    expect(disconnects).toContain(device.id);

    // An open stream ends when the timer reaches the end, without a new request.
    vi.setSystemTime(T0);
    const second = await service.createRequest("Tablet", "100.64.0.3");
    await service.decide(second.id, true, CONTEXT);
    const secondDevice = (await service.views()).find((row) => row.label === "Tablet")!;
    disconnects.length = 0;
    await vi.advanceTimersByTimeAsync(DEVICE_TTL_MS + 1);
    expect(disconnects).toContain(secondDevice.id);
  });
});
