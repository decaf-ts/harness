import "reflect-metadata";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const KEYS = [
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__SANDBOX__MODE",
];
process.env.HARNESS__LLM__PROVIDER = "mock";
// The vault of the PIN writes no key file.
process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
KEYS.forEach((key) => delete process.env[key]);

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const PIN = "4821";
const pinned = { "x-harness-approval-pin": PIN };

describe("harness server integration: approving without a credential, with and without a PIN", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "approval-pin-http" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
    });
    base = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  const widen = async (headers?: Record<string, string>) => {
    const id = (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId;
    return (await postJson(`${base}/sessions/${id}/permission`, { mode: "full" }, headers)).status;
  };
  const access = async () => (await request<any>(`${base}/approvals/access`)).body;
  const setPin = (body: object) =>
    request<any>(`${base}/workspace-settings/pin`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const check = (currentPin: string) => postJson(`${base}/workspace-settings/pin/check`, { currentPin });

  it("asks nothing by default and the PIN only once it is set", async () => {
    expect(await access()).toEqual({ secret: null });
    expect(await widen()).toBe(200);

    expect((await setPin({ pin: PIN })).status).toBe(200);
    expect(await access()).toEqual({ secret: "pin", pinLength: 4 });
    expect((await request<any>(`${base}/workspace-settings/pin`)).body).toEqual({ enabled: true, saved: true, length: 4 });
    expect(JSON.stringify((await request(`${base}/workspace-settings`)).body)).not.toContain("approvalPinHash");
    expect(await widen()).toBe(401);
    expect(await widen({ "x-harness-approval-pin": "0000" })).toBe(401);
    expect(await widen(pinned)).toBe(200);

    expect((await setPin({ enabled: false })).status).toBe(401);
    expect((await setPin({ enabled: false, currentPin: PIN })).status).toBe(200);
    expect(await widen()).toBe(200);
    expect((await setPin({ enabled: true })).status).toBe(200);
    expect(await widen()).toBe(401);

    expect((await setPin({ pin: "9999" })).status).toBe(401);
    expect((await check("0000")).status).toBe(401);
    expect((await check(PIN)).status).toBe(201);
    expect((await setPin({ pin: "9999", currentPin: PIN })).status).toBe(200);
    expect((await check(PIN)).status).toBe(401);
  });
});
