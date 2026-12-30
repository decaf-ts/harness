/**
 * @module harness/tests/unit/plugins/remote/devices.test
 * @summary Requests to enter, their limits, the 5-minute wait, the cookie once and the 30 days of a device.
 */
import "reflect-metadata";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteDevice } from "../../../../plugins/remote/src/backend/models/RemoteDevice";
import {
  DEVICE_TTL_MS,
  MAX_REQUESTS,
  MAX_WAITING_REQUESTS,
  REMOTE_DEVICE_COOKIE,
  RemoteDevicesService,
  deviceCookieHeader,
  parseDeviceCookie,
} from "../../../../plugins/remote/src/backend/services/RemoteDevicesService";
import {
  PIN_MAX_WRONGS,
  PIN_RATE_LIMIT,
  PIN_SPACE,
  RemoteCodesService,
} from "../../../../plugins/remote/src/backend/services/RemoteCodesService";
import { signInPage } from "../../../../plugins/remote/src/backend/sign-in-page";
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

  it("C14 nothing is put out by age; 2 per address group and a large total bound hold many waiting", async () => {
    const created: string[] = [];
    for (const address of ["10.0.0.1", "10.0.0.2"]) {
      created.push((await service.createRequest("A", address)).id);
      created.push((await service.createRequest("B", address)).id);
    }
    created.push((await service.createRequest("C", "10.0.0.3")).id);
    const next = await service.createRequest("D", "10.0.0.4");
    expect(next.id).toBeTruthy();
    expect((await service.requestState(created[0]))?.state).toBe("waiting");
    expect(service.waitingViews()).toHaveLength(6);
    expect((await service.createRequest("E", "10.0.0.50")).id).toBeTruthy();
    expect((await service.createRequest("F", "10.0.0.50")).id).toBeTruthy();
    await expect(service.createRequest("G", "10.0.0.50")).rejects.toMatchObject({ code: 429 });
    expect(service.waitingCount()).toBe(8);
    expect(service.waitingViews(true, 5)).toHaveLength(5);
    expect(service.waitingViews(true, 5)[0].label).toBe("A");
  });

  it("C14c counts two waiting for one confirmed address even with a fresh entrant cookie", async () => {
    await service.createRequest("A", "100.64.0.77", { deviceKey: "cookie-a" });
    await service.createRequest("B", "100.64.0.77", { deviceKey: "cookie-b" });
    await expect(
      service.createRequest("C", "100.64.0.77", { deviceKey: "cookie-c" })
    ).rejects.toMatchObject({ code: 429 });
  });

  it("C14d reserves the door's places before a lookup and releases them", async () => {
    const releases = Array.from({ length: MAX_WAITING_REQUESTS }, () => service.reserveRequestSlot());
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
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    let now = T0;
    for (let i = 0; i < 150; i += 1) {
      now += 3_000;
      vi.setSystemTime(now);
      const asked = await service.createRequest(`R${i}`, `10.1.0.${i % 250}`);
      await service.decide(asked.id, false, CONTEXT);
      now += 6 * 60_000;
      vi.setSystemTime(now);
      (service as any).pruneRequests(Date.now());
    }
    expect((service as any).requests.size).toBeLessThanOrEqual(MAX_REQUESTS);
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


function memorySecrets() {
  const values = new Map<string, string>();
  return {
    values,
    store: async (name: string, value: string) => {
      values.set(name, value);
    },
    retrieve: async (name: string) => {
      const value = values.get(name);
      if (value === undefined) throw new Error("missing secret");
      return value;
    },
    exists: async (name: string) => values.has(name),
    delete: async (name: string) => {
      values.delete(name);
    },
  };
}

const QR_CONTEXT = { label: "iPhone", way: "tailscale" as const, host: "box.tail1234.ts.net", enteredBy: "qr" };
const PIN_CONTEXT = { label: "iPhone", way: "tailscale" as const, host: "box.tail1234.ts.net", enteredBy: "pin" };

function memoryPinState(initial = false) {
  let off = initial;
  let wrongs = 0;
  let chain: Promise<unknown> = Promise.resolve();
  return {
    pinIsOff: async () => off,
    setPinOff: async (value: boolean) => {
      off = value;
    },
    pinWrongCount: async () => wrongs,
    addPinWrong: async () => {
      const run = chain.then(() => ++wrongs);
      chain = run.catch(() => undefined);
      return run;
    },
    resetPinWrongs: async () => {
      wrongs = 0;
    },
    get wrongs() {
      return wrongs;
    },
  };
}

function codesService(
  devices: RemoteDevicesService,
  secrets = memorySecrets(),
  pinState?: ReturnType<typeof memoryPinState>
) {
  const codes = new RemoteCodesService();
  codes.attachDevices(devices);
  codes.attachSecrets(secrets);
  if (pinState) codes.attachPinState(pinState);
  return { codes, secrets };
}

describe("RemoteCodesService", () => {
  it("C31 one code enters once, ends by time, a new one or Cancel", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const { codes } = codesService(service);
    const first = codes.createCode();
    expect(first.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.expiresAt).toBe(T0 + 120_000);
    vi.setSystemTime(T0 + 119_000);
    const cookie = await codes.enterByCode(first.code, QR_CONTEXT);
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await service.views()).toHaveLength(1);
    await expect(codes.enterByCode(first.code, QR_CONTEXT)).rejects.toMatchObject({ code: 401 });
    expect(await service.views()).toHaveLength(1);

    const replaced = codes.createCode();
    const newest = codes.createCode();
    await expect(codes.enterByCode(replaced.code, QR_CONTEXT)).rejects.toMatchObject({ code: 401 });
    codes.clearCode();
    await expect(codes.enterByCode(newest.code, QR_CONTEXT)).rejects.toMatchObject({ code: 401 });
    expect(await service.views()).toHaveLength(1);

    vi.setSystemTime(T0 + 300_000);
    const old = codes.createCode();
    vi.setSystemTime(T0 + 300_000 + 121_000);
    await expect(codes.enterByCode(old.code, QR_CONTEXT)).rejects.toMatchObject({ code: 401 });
    expect(await service.views()).toHaveLength(1);
  });

  it("C31b verifyEntryPin checks the entry PIN and turns it off after ten wrong tries", async () => {
    const { codes, secrets } = codesService(service);
    const pin = "4821";
    await codes.setPin(pin);
    await expect(codes.verifyEntryPin("0000")).rejects.toMatchObject({ code: 401 });
    await expect(codes.verifyEntryPin(pin)).resolves.toBeUndefined();
    await expect(codes.verifyEntryPin("1111")).rejects.toMatchObject({ code: 401 });
    for (let index = 0; index < 9; index += 1) {
      await expect(codes.verifyEntryPin("0000")).rejects.toMatchObject({ code: 401 });
    }
    expect(await codes.pinEnabled()).toBe(false);
    expect(secrets.values.has("remote.entry-pin")).toBe(false);
    await expect(codes.verifyEntryPin(pin)).rejects.toMatchObject({ code: 401 });
  });

  it("C31c enterByPin and verifyEntryPin share the same wrong-try count and turn-off after ten", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const pinState = memoryPinState();
    const { codes } = codesService(service, memorySecrets(), pinState);
    const pin = "4821";
    await codes.setPin(pin);
    for (let index = 0; index < 5; index += 1) {
      const address = `100.64.20.${index + 1}`;
      await expect(codes.enterByPin("0000", PIN_CONTEXT, async () => address)).rejects.toMatchObject({ code: 401 });
    }
    for (let index = 0; index < 4; index += 1) {
      await expect(codes.verifyEntryPin("0000")).rejects.toMatchObject({ code: 401 });
    }
    expect(pinState.wrongs).toBe(9);
    await expect(codes.verifyEntryPin("0000")).rejects.toMatchObject({ code: 401 });
    expect(pinState.wrongs).toBe(10);
    expect(await codes.pinEnabled()).toBe(false);
    expect(await codes.pinTurnedOff()).toBe(true);
    await expect(codes.verifyEntryPin(pin)).rejects.toMatchObject({ code: 401 });
  });

  it("C34 limits wrong tries by confirmed address; a right code still enters and is spent without a lookup", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const { codes } = codesService(service);
    let lookups = 0;
    const confirmed = async () => {
      lookups += 1;
      return "100.64.10.1";
    };
    const right = codes.createCode();
    for (let index = 0; index < 5; index += 1) {
      await expect(codes.enterByCode("wrong-code", QR_CONTEXT, confirmed)).rejects.toMatchObject({ code: 401 });
    }
    expect(lookups).toBe(5);
    const cookie = await codes.enterByCode(right.code, QR_CONTEXT, confirmed);
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lookups).toBe(5);
    expect(await service.views()).toHaveLength(1);
    // A wrong try from the blocked address still gets 429; after the block the spent code is just wrong.
    await expect(codes.enterByCode("wrong-code", QR_CONTEXT, confirmed)).rejects.toMatchObject({ code: 429 });
    vi.setSystemTime(T0 + 60_001);
    await expect(codes.enterByCode(right.code, QR_CONTEXT, confirmed)).rejects.toMatchObject({ code: 401 });
  });

  it("C34 uses one shared PIN key without a confirmed address and never limits QR by address", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const { codes, secrets } = codesService(service);
    const pin = "4821";
    await codes.setPin(pin);
    expect([...secrets.values.keys()]).toContain("remote.entry-pin");
    expect(secrets.values.get("remote.entry-pin")).toBeTruthy();
    expect(secrets.values.get("remote.entry-pin")).not.toContain(pin);
    for (let index = 0; index < 5; index += 1) {
      await expect(codes.enterByPin("0000000000", PIN_CONTEXT, async () => null)).rejects.toMatchObject({ code: 401 });
    }
    await expect(codes.enterByPin(pin, PIN_CONTEXT, async () => null)).rejects.toMatchObject({ code: 429 });
    const qr = codes.createCode();
    const cookie = await codes.enterByCode(qr.code, QR_CONTEXT, async () => null);
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("C34 many wrong PINs slow the PIN without closing Ask or QR; a clean right PIN enters at once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const { codes } = codesService(service);
    const pin = "4821";
    await codes.setPin(pin);
    let next = 0;
    const distinct = async () => `100.64.11.${++next}`;
    for (let index = 0; index < 9; index += 1) {
      await expect(codes.enterByPin("0000", PIN_CONTEXT, distinct)).rejects.toMatchObject({ code: 401 });
    }
    const qr = codes.createCode();
    expect(await codes.enterByCode(qr.code, QR_CONTEXT, async () => null)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const cookie = await codes.enterByPin(pin, PIN_CONTEXT, distinct);
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await service.views()).toHaveLength(2);
  });

  it("C34 an address group (IPv6 /64) shares wrong PIN tries; another group enters at once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const { codes } = codesService(service);
    const pin = "4821";
    await codes.setPin(pin);
    for (let index = 0; index < 5; index += 1) {
      await expect(
        codes.enterByPin("0000", PIN_CONTEXT, async () =>
          `2001:db8:1:2:${index.toString(16).padStart(4, "0")}::1`
        )
      ).rejects.toMatchObject({ code: 401 });
    }
    await expect(
      codes.enterByPin(pin, PIN_CONTEXT, async () => "2001:db8:1:2:ffff:1:1:1")
    ).rejects.toMatchObject({ code: 429 });
    await expect(
      codes.enterByPin(pin, PIN_CONTEXT, async () => "2001:db8:1:3::1")
    ).rejects.toMatchObject({ code: 429 });
    expect(await codes.enterByPin(pin, PIN_CONTEXT, async () => "2001:db8:2::1")).toMatch(
      /^[A-Za-z0-9_-]{43}$/
    );
  });

  it("C34 a request keeps the code rule it was made under, and ending an address ends its waiting requests", async () => {
    const asked = await service.createRequest("Phone", null, { limitKey: "cf:203.0.113.7", needsCode: true });
    await expect(service.decide(asked.id, true, CONTEXT)).rejects.toMatchObject({ code: 400 });
    expect((await service.requestState(asked.id))?.state).toBe("waiting");
    expect(await service.decide(asked.id, true, { ...CONTEXT, requireCode: true, code: asked.code })).toBe(true);
    const second = await service.createRequest("Other", null, { limitKey: "cf:203.0.113.8", needsCode: true });
    expect(service.endWaiting()).toBe(1);
    expect((await service.requestState(second.id))?.state).toBe("expired");
  });

  it("devices are put out by host and temporary addresses; a device created after its host ended is removed", async () => {
    const temporary = await service.createDevice("Phone", "cloudflare", "quiet-words.trycloudflare.com", "owner");
    await service.createDevice("Laptop", "cloudflare", "box.example.com", "owner");
    expect(await service.revokeTemporary()).toHaveLength(1);
    expect((await service.views()).some((row) => row.host === "quiet-words.trycloudflare.com")).toBe(false);
    expect((await service.views()).some((row) => row.host === "box.example.com")).toBe(true);
    service.configureHostActive((host) => host !== "ended.example.com");
    await expect(
      service.createDevice("Late", "cloudflare", "ended.example.com", "owner")
    ).rejects.toMatchObject({ code: 409 });
    expect((await service.views()).some((row) => row.host === "ended.example.com")).toBe(false);
    expect(temporary).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("C34 a right QR code enters while wrong codes and PINs hold every lookup place", async () => {
    const { codes } = codesService(service);
    const pin = "4821";
    await codes.setPin(pin);
    const waiting: Array<(value: string | null) => void> = [];
    let lookups = 0;
    const hold = () => {
      lookups += 1;
      return new Promise<string | null>((resolve) => waiting.push(resolve));
    };
    const pending = [
      ...Array.from({ length: 3 }, () => codes.enterByCode("wrong-code", QR_CONTEXT, hold).catch((error: unknown) => error)),
      ...Array.from({ length: 2 }, () => codes.enterByPin("0000", PIN_CONTEXT, hold).catch((error: unknown) => error)),
    ];
    for (let index = 0; index < 5; index += 1) await Promise.resolve();
    const right = codes.createCode();
    const cookie = await codes.enterByCode(right.code, QR_CONTEXT, hold);
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lookups).toBe(5);
    expect(await service.views()).toHaveLength(1);
    for (const resolve of waiting) resolve(null);
    const answers = await Promise.all(pending);
    expect(answers.every((answer: any) => answer?.code === 401)).toBe(true);
    await expect(codes.enterByCode(right.code, QR_CONTEXT, async () => null)).rejects.toMatchObject({ code: 401 });
  });

  it("C34 a PIN turned off or changed while compared rejects that try", async () => {
    const { codes } = codesService(service);
    const first = "4821";
    await codes.setPin(first);
    const offTry = expect(codes.enterByPin(first, PIN_CONTEXT, async () => "100.64.10.2")).rejects.toMatchObject({ code: 401 });
    await codes.clearPin();
    await offTry;
    expect(await service.views()).toHaveLength(0);

    const second = "5713";
    await codes.setPin(second);
    const oldTry = expect(codes.enterByPin(second, PIN_CONTEXT, async () => "100.64.10.3")).rejects.toMatchObject({ code: 401 });
    const replacement = "9137";
    await codes.setPin(replacement);
    await oldTry;
    expect(await service.views()).toHaveLength(0);
    const entered = await codes.enterByPin(replacement, PIN_CONTEXT, async () => "100.64.10.4");
    expect(entered).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await service.views()).toHaveLength(1);
  });

  it("C34 turning the PIN off errors and kills it now and after a restart when the vault fails", async () => {
    const secrets = memorySecrets();
    const store = secrets.store;
    const remove = secrets.delete;
    let failing = false;
    secrets.store = async (name: string, value: string) => {
      if (failing) throw new Error("vault unavailable");
      await store(name, value);
    };
    secrets.delete = async (name: string) => {
      if (failing) throw new Error("vault delete failed");
      await remove(name);
    };
    const pinState = memoryPinState();
    const { codes } = codesService(service, secrets, pinState);
    const pin = "4821";
    await codes.setPin(pin);
    failing = true;
    await expect(codes.clearPin()).rejects.toMatchObject({ code: 500 });
    expect(await codes.pinEnabled()).toBe(false);
    await expect(codes.enterByPin(pin, PIN_CONTEXT, async () => "100.64.10.5")).rejects.toMatchObject({ code: 401 });
    expect(await service.views()).toHaveLength(0);

    const restarted = new RemoteCodesService();
    restarted.attachDevices(service);
    restarted.attachSecrets(secrets);
    restarted.attachPinState(pinState);
    expect(await restarted.pinEnabled()).toBe(false);
    await expect(restarted.enterByPin(pin, PIN_CONTEXT, async () => "100.64.10.6")).rejects.toMatchObject({ code: 401 });
    expect(await service.views()).toHaveLength(0);
    failing = false;
    const fresh = "7391";
    await restarted.setPin(fresh);
    expect(await restarted.pinEnabled()).toBe(true);
    expect(await restarted.enterByPin(fresh, PIN_CONTEXT, async () => "100.64.10.7")).toMatch(
      /^[A-Za-z0-9_-]{43}$/
    );
  });

  it("a PIN of 3 digits, of 13 or with a letter is refused", async () => {
    const { codes, secrets } = codesService(service, memorySecrets(), memoryPinState());
    for (const bad of ["123", "1234567890123", "12ab", "1234a", "", " 1234", 1234 as unknown]) {
      await expect(codes.setPin(bad), String(bad)).rejects.toMatchObject({
        code: 400,
        message: expect.stringContaining("The entry PIN needs 4 to 12 digits"),
      });
    }
    expect(secrets.values.size).toBe(0);
    expect(await codes.pinEnabled()).toBe(false);
  });

  it("the tenth wrong try in a row turns the PIN off, also from different addresses, and a restart keeps the count", async () => {
    const secrets = memorySecrets();
    const pinState = memoryPinState();
    const { codes } = codesService(service, secrets, pinState);
    const pin = "4821";
    await codes.setPin(pin);
    expect(secrets.values.get("remote.entry-pin")).toMatch(/^v2:/);
    let next = 0;
    const distinct = async () => `100.64.12.${++next}`;
    for (let index = 0; index < PIN_MAX_WRONGS - 1; index += 1) {
      await expect(codes.enterByPin("0000", PIN_CONTEXT, distinct)).rejects.toMatchObject({ code: 401 });
    }
    expect(await codes.pinEnabled()).toBe(true);
    expect(await codes.pinTurnedOff()).toBe(false);
    await expect(codes.enterByPin("0000", PIN_CONTEXT, distinct)).rejects.toMatchObject({ code: 401 });
    expect(await codes.pinEnabled()).toBe(false);
    expect(await codes.pinTurnedOff()).toBe(true);
    expect(pinState.wrongs).toBe(PIN_MAX_WRONGS);
    await expect(codes.enterByPin(pin, PIN_CONTEXT, distinct)).rejects.toMatchObject({ code: 401 });

    const restarted = new RemoteCodesService();
    restarted.attachDevices(service);
    restarted.attachSecrets(secrets);
    restarted.attachPinState(pinState);
    expect(await restarted.pinEnabled()).toBe(false);
    expect(await restarted.pinTurnedOff()).toBe(true);
    await expect(restarted.enterByPin(pin, PIN_CONTEXT, distinct)).rejects.toMatchObject({ code: 401 });
  });

  it("two wrong tries at the same instant count two", async () => {
    const secrets = memorySecrets();
    const pinState = memoryPinState();
    const { codes } = codesService(service, secrets, pinState);
    await codes.setPin("4821");
    const answers = await Promise.all([
      codes.enterByPin("0000", PIN_CONTEXT, async () => "100.64.13.1").catch((error: unknown) => error),
      codes.enterByPin("0000", PIN_CONTEXT, async () => "100.64.13.2").catch((error: unknown) => error),
    ]);
    expect(answers.every((answer: any) => answer?.code === 401)).toBe(true);
    expect(pinState.wrongs).toBe(2);
  });

  it("a right PIN clears the count", async () => {
    const secrets = memorySecrets();
    const pinState = memoryPinState();
    const { codes } = codesService(service, secrets, pinState);
    const pin = "4821";
    await codes.setPin(pin);
    for (let index = 0; index < 3; index += 1) {
      await expect(codes.enterByPin("0000", PIN_CONTEXT, async () => `100.64.14.${index + 1}`)).rejects.toMatchObject({ code: 401 });
    }
    expect(pinState.wrongs).toBe(3);
    const cookie = await codes.enterByPin(pin, PIN_CONTEXT, async () => "100.64.14.9");
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pinState.wrongs).toBe(0);
    expect(await codes.pinTurnedOff()).toBe(false);
  });

  it("a PIN of before still enters and the sign-in page asks for 4 to 12 digits", async () => {
    const secrets = memorySecrets();
    const { codes } = codesService(service, secrets, memoryPinState());
    await codes.setPin("4821");
    expect(secrets.values.get("remote.entry-pin")).toMatch(/^v2:/);
    const page = signInPage(true);
    expect(page).toContain('pattern="[0-9]{4,12}"');
    expect(page).toContain('minlength="4"');
    expect(page).toContain('maxlength="12"');
    expect(page).toContain("When away from the computer, the QR code is the better way to enter.");

    // A hash with the earlier 10-digit marker and its 10-digit PIN still enters.
    const legacyPin = "1234567890";
    const salt = randomBytes(16);
    const hash = scryptSync(legacyPin, salt, 32);
    secrets.values.set("remote.entry-pin", `10:${salt.toString("base64url")}:${hash.toString("base64url")}`);
    const restarted = new RemoteCodesService();
    restarted.attachDevices(service);
    restarted.attachSecrets(secrets);
    restarted.attachPinState(memoryPinState());
    expect(await restarted.pinEnabled()).toBe(true);
    expect(await restarted.enterByPin(legacyPin, PIN_CONTEXT, async () => "100.64.15.1")).toMatch(
      /^[A-Za-z0-9_-]{43}$/
    );

    // An older stored hash without a prefix (8 digits) is off and cannot enter.
    const oldPin = "12345678";
    const oldSalt = randomBytes(16);
    const oldHash = scryptSync(oldPin, oldSalt, 32);
    secrets.values.set("remote.entry-pin", `${oldSalt.toString("base64url")}:${oldHash.toString("base64url")}`);
    const fresh = new RemoteCodesService();
    fresh.attachDevices(service);
    fresh.attachSecrets(secrets);
    fresh.attachPinState(memoryPinState());
    expect(await fresh.pinEnabled()).toBe(false);
    await expect(fresh.enterByPin(oldPin, PIN_CONTEXT, async () => "100.64.15.2")).rejects.toMatchObject({ code: 401 });
    // Odds of the 4-digit space: ten wrong tries in 10,000 are at most 0.1%, then the PIN turns off.
    expect(PIN_SPACE).toBe(10_000);
    expect(PIN_MAX_WRONGS).toBe(10);
    expect((PIN_MAX_WRONGS / PIN_SPACE) * 100).toBeCloseTo(0.1, 6);
    expect(PIN_RATE_LIMIT).toBe(191);
  });

  it("the PIN is in no answer, log or error", async () => {
    const secrets = memorySecrets();
    const { codes } = codesService(service, secrets, memoryPinState());
    const pin = "482137";
    const seen: unknown[] = [];
    const original = (codes as any).logCtx;
    (codes as any).logCtx = async () => ({
      for: () => ({
        log: {
          info: (message: string, meta?: unknown) => seen.push(message, meta),
          warn: (message: string, meta?: unknown) => seen.push(message, meta),
        },
      }),
    });
    let entered: string | undefined;
    let refused: unknown;
    try {
      await codes.setPin(pin);
      await expect(codes.setPin("12")).rejects.toMatchObject({ code: 400 });
      entered = await codes.enterByPin(pin, PIN_CONTEXT, async () => null);
      refused = await codes.enterByPin("000000", PIN_CONTEXT, async () => null).catch((error: unknown) => error);
    } finally {
      (codes as any).logCtx = original;
    }
    expect(entered).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(refused).toMatchObject({ code: 401 });
    const answers = JSON.stringify({
      entered,
      refused: String((refused as Error)?.message ?? refused),
      name: (refused as Error)?.name,
    });
    expect(answers).not.toContain(pin);
    expect(JSON.stringify(seen)).not.toContain(pin);
    expect(await codes.pinEnabled()).toBe(true);
    expect(JSON.stringify(secrets.values.get("remote.entry-pin"))).not.toContain(pin);
  });

  it("a slow stored count serializes the tries and never compares more than ten at once", async () => {
    const secrets = memorySecrets();
    const pinState = memoryPinState();
    const count = pinState.addPinWrong;
    pinState.addPinWrong = async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return count();
    };
    const { codes } = codesService(service, secrets, pinState);
    await codes.setPin("4821");
    let compared = 0;
    const verifyPin = (codes as any).verifyPin.bind(codes);
    (codes as any).verifyPin = async (...args: unknown[]) => {
      compared += 1;
      return verifyPin(...args);
    };
    const attempts: Array<Promise<unknown>> = [];
    for (let index = 0; index < 30; index += 1) {
      attempts.push(
        codes
          .enterByPin("0000", PIN_CONTEXT, async () => `100.64.20.${index + 1}`)
          .catch((error: unknown) => error)
      );
      // Let the address lookup of each try settle so the five-place lookup limit does not refuse it.
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
    const answers = await Promise.all(attempts);
    expect(answers.every((answer: any) => answer?.code === 401)).toBe(true);
    expect(compared).toBeLessThanOrEqual(PIN_MAX_WRONGS);
    expect(pinState.wrongs).toBe(PIN_MAX_WRONGS);
    expect(await codes.pinEnabled()).toBe(false);
    expect(await codes.pinTurnedOff()).toBe(true);
    expect(await service.views()).toHaveLength(0);
  });

  it("a stored count that cannot be written refuses the try without comparing the PIN", async () => {
    const secrets = memorySecrets();
    const pinState = memoryPinState();
    pinState.addPinWrong = async () => {
      throw new Error("store unavailable");
    };
    const { codes } = codesService(service, secrets, pinState);
    const pin = "4821";
    await codes.setPin(pin);
    let compared = 0;
    const verifyPin = (codes as any).verifyPin.bind(codes);
    (codes as any).verifyPin = async (...args: unknown[]) => {
      compared += 1;
      return verifyPin(...args);
    };
    await expect(codes.enterByPin(pin, PIN_CONTEXT, async () => "100.64.21.1")).rejects.toMatchObject({
      code: 401,
      message: expect.stringContaining("not valid"),
    });
    expect(compared).toBe(0);
    expect(await service.views()).toHaveLength(0);
    expect(await codes.pinEnabled()).toBe(true);
  });

  it("C48 what bounds waiting requests is 2 per address group and the large total; a clean address still enters", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    for (let group = 0; group < 75; group += 1) {
      const limitKey = `cf:203.0.113.${group + 1}`;
      await service.createRequest("Crowd A", null, { limitKey, needsCode: true });
      await service.createRequest("Crowd B", null, { limitKey, needsCode: true });
      await expect(service.createRequest("Crowd C", null, { limitKey, needsCode: true })).rejects.toMatchObject({ code: 429 });
    }
    expect(service.waitingCount()).toBe(150);
    await expect(service.createRequest("Owner", null, { limitKey: "cf:198.51.100.7", needsCode: true })).resolves.toBeTruthy();
    expect(service.waitingCount()).toBe(151);
    expect(service.waitingFull()).toBe(false);
    const reservations = Array.from({ length: MAX_WAITING_REQUESTS - service.waitingCount() }, () => service.reserveRequestSlot());
    expect(service.waitingFull()).toBe(true);
    for (const release of reservations) release();
  });

  it("C34 allows at most five tries to wait for an address lookup and starts none for the sixth", async () => {
    const { codes } = codesService(service);
    const waiting: Array<(value: string | null) => void> = [];
    let lookups = 0;
    const hold = () => {
      lookups += 1;
      return new Promise<string | null>((resolve) => waiting.push(resolve));
    };
    const pending = Array.from({ length: 5 }, () =>
      codes.enterByCode("wrong-code", QR_CONTEXT, hold).catch((error: unknown) => error)
    );
    for (let index = 0; index < 5; index += 1) await Promise.resolve();
    await expect(codes.enterByCode("wrong-code", QR_CONTEXT, async () => "100.64.9.9")).rejects.toMatchObject({ code: 429 });
    expect(lookups).toBe(5);
    for (const resolve of waiting) resolve(null);
    const answers = await Promise.all(pending);
    expect(answers.every((answer: any) => answer?.code === 401)).toBe(true);
  });
});
