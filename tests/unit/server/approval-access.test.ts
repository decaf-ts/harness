import "reflect-metadata";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
  withRemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ApprovalAccessService } from "../../../src/backend/server/auth/approval-access";
import { memoryVault } from "../support/memory-vault";
import { WorkspaceSettingsService } from "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import { WorkspaceSettings } from "../../../plugins/workspaces/src/shared/models/WorkspaceSettings";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi, type MockInstance } from "vitest";

const CONFIG = resolveApprovalAccessConfig({
  HARNESS__APPROVAL__TOKEN: "approval-secret",
  HARNESS__APPROVAL__ACTOR: "configured-human",
  HARNESS__AUTH__TOKEN: "auth-secret",
  HARNESS__HOST__TOKEN: "host-secret",
  HARNESS__HOST__DESKTOP_SECRET: "desktop-secret",
});

describe("approval access verification", () => {
  const decision = (
    headers: Record<string, string> | undefined,
    config = CONFIG
  ) => verifyApprovalAccess(headers, { config });

  it("fails closed when no human credential is configured (loopback is not authentication)", () => {
    const empty = resolveApprovalAccessConfig({});
    const result = decision({}, empty);
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.status).toBe(401);
      expect(result.reason).toContain("loopback alone is not authentication");
    }
  });

  it("accepts a configured approval token and derives the actor from configuration", () => {
    const header = decision({ "x-harness-approval-token": "approval-secret" });
    expect(header).toMatchObject({
      allowed: true,
      actor: "configured-human",
      via: "approval-token",
    });
    const bearer = decision({ authorization: "Bearer approval-secret" });
    expect(bearer).toMatchObject({
      allowed: true,
      actor: "configured-human",
      via: "approval-token",
    });
  });

  it("rejects missing and wrong credentials", () => {
    expect(decision({}).allowed).toBe(false);
    expect(
      decision({ "x-harness-approval-token": "wrong-secret" }).allowed
    ).toBe(false);
    expect(decision({ authorization: "Bearer wrong-secret" }).allowed).toBe(
      false
    );
  });

  it("accepts the auth token, host token, and desktop session secret", () => {
    expect(
      decision({ authorization: "Bearer auth-secret" })
    ).toMatchObject({ allowed: true, via: "auth-token" });
    expect(
      decision({ authorization: "Bearer host-secret" })
    ).toMatchObject({ allowed: true, via: "host-token" });
    expect(
      decision({ "x-harness-desktop-secret": "desktop-secret" })
    ).toMatchObject({ allowed: true, via: "desktop-secret" });
  });

  it("defaults the verified actor to human when no actor label is configured", () => {
    const config = resolveApprovalAccessConfig({
      HARNESS__APPROVAL__TOKEN: "approval-secret",
    });
    expect(config.actor).toBe("human");
    expect(
      decision({ "x-harness-approval-token": "approval-secret" }, config)
    ).toMatchObject({ allowed: true, actor: "human" });
  });
});

describe("ApprovalAccessService single-use approval sessions", () => {
  const TOKEN = "saa-4861-unit-approval-token";
  const ACTOR = "unit-human";
  const ENV_KEYS = [
    "HARNESS__APPROVAL__TOKEN",
    "HARNESS__APPROVAL__ACTOR",
    "HARNESS__APPROVAL__NONCE_TTL_MS",
  ];
  const previous = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    process.env.HARNESS__APPROVAL__TOKEN = TOKEN;
    process.env.HARNESS__APPROVAL__ACTOR = ACTOR;
    delete process.env.HARNESS__APPROVAL__NONCE_TTL_MS;
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("rejects session issuance without a strong credential", async () => {
    const service = new ApprovalAccessService();
    await expect(service.issueSession({})).rejects.toMatchObject({ code: 401 });
    await expect(
      service.issueSession({ "x-harness-approval-token": "wrong" })
    ).rejects.toMatchObject({ code: 401 });
  });

  it("issues a short-lived token that is accepted once and rejected on replay", async () => {
    const service = new ApprovalAccessService();
    const headers = { "x-harness-approval-token": TOKEN };
    const session = await service.issueSession(headers);
    expect(session.actor).toBe(ACTOR);
    expect(session.header).toBe("x-harness-approval-token");
    expect(session.singleUse).toBe(true);
    expect(session.token).not.toBe(TOKEN);

    const nonceHeaders = { "x-harness-approval-token": session.token };
    await expect(service.verify(nonceHeaders)).resolves.toMatchObject({
      allowed: true,
      actor: ACTOR,
      via: "nonce",
    });
    await expect(service.verify(nonceHeaders)).rejects.toMatchObject({ code: 401 });
  });

  it("consumes an explicit nonce header even when a valid bearer is also present", async () => {
    process.env.HARNESS__AUTH__TOKEN = "unit-auth-token";
    try {
      const service = new ApprovalAccessService();
      const session = await service.issueSession({
        "x-harness-approval-token": TOKEN,
      });
      const headers = {
        "x-harness-approval-token": session.token,
        authorization: "Bearer unit-auth-token",
      };
      await expect(service.verify(headers)).resolves.toMatchObject({
        allowed: true,
        actor: ACTOR,
        via: "nonce",
      });
      await expect(service.verify(headers)).rejects.toMatchObject({ code: 401 });
    } finally {
      delete process.env.HARNESS__AUTH__TOKEN;
    }
  });

  it("rejects an expired single-use token", async () => {
    process.env.HARNESS__APPROVAL__NONCE_TTL_MS = "15";
    const service = new ApprovalAccessService();
    const session = await service.issueSession({
      "x-harness-approval-token": TOKEN,
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    await expect(
      service.verify({ "x-harness-approval-token": session.token })
    ).rejects.toMatchObject({ code: 401 });
  });
});

describe("ApprovalAccessService without a configured credential", () => {
  const PIN = "4821";
  const KEYS = [
    "HARNESS__APPROVAL__TOKEN",
    "HARNESS__AUTH__TOKEN",
    "HARNESS__HOST__TOKEN",
    "HARNESS__HOST__DESKTOP_SECRET",
    "HARNESS__HOST__DESKTOP__SECRET",
  ];
  const previous = new Map(KEYS.map((key) => [key, process.env[key]]));
  const pinned = (pin: string) => ({ "x-harness-approval-pin": pin });
  let settings: WorkspaceSettingsService;
  let vault: ReturnType<typeof memoryVault>;
  let lookup: MockInstance;
  let service: ApprovalAccessService;

  const listening = (host: string) => {
    const access = new ApprovalAccessService();
    access.bind(host);
    return access;
  };

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "approval-pin");
    Adapter.setCurrent("approval-pin");
  });

  beforeEach(async () => {
    KEYS.forEach((key) => delete process.env[key]);
    await ModelService.forModel(WorkspaceSettings).delete("workspace").catch(() => undefined);
    settings = new WorkspaceSettingsService();
    vault = memoryVault();
    const get = Service.get.bind(Service);
    lookup = vi.spyOn(Service, "get").mockImplementation(((key: any) => {
      if (key === "harness-workspace-settings") return settings;
      if (key === "harness-secret-store") return vault;
      if (key === "harness-settings") return { get: async () => ({ values: {} }) };
      return get(key);
    }) as never);
    service = listening("127.0.0.1");
  });

  afterEach(() => lookup.mockRestore());

  afterAll(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("takes the decision of this computer as it is", async () => {
    await expect(service.verify({})).resolves.toMatchObject({ via: "loopback" });
    await expect(service.secret()).resolves.toBeNull();
  });

  it("takes a stale token of an older run as nothing, also when the page mints a nonce with it", async () => {
    const stale = { "x-harness-approval-token": "boot-token-of-an-older-run" };
    await expect(service.verify(stale)).resolves.toMatchObject({ via: "loopback" });
    const session = await service.issueSession(stale);
    await expect(
      service.verify({ "x-harness-approval-token": session.token })
    ).resolves.toMatchObject({ via: "nonce" });
    await settings.setPin({ pin: PIN });
    await expect(service.issueSession(stale)).rejects.toMatchObject({ code: 401 });
    await expect(listening("0.0.0.0").issueSession(stale)).rejects.toMatchObject({ code: 401 });
  });

  it.each(["verify", "issueSession"] as const)(
    "%s judges a request of the remote entry by the access of its device, not by the headers of the proxy",
    async (method) => {
      const forwarded = { "x-forwarded-for": "100.64.50.5", "x-forwarded-proto": "https" };
      const device = { id: "d", label: "Phone", terminal: false, access: "full" } as const;
      await expect(service[method](withRemoteVisitor({ ...forwarded }, device))).resolves.toMatchObject({ actor: "human" });
      // Somebody else's proxy in front of the main port is another computer.
      await expect(service[method](forwarded)).rejects.toMatchObject({ code: 401 });
    }
  );

  it("gives a limited device no session of this computer, whatever its headers say", async () => {
    const limited = { id: "d", label: "Phone", terminal: false, access: "limited" } as const;
    await expect(service.issueSession(withRemoteVisitor({}, limited))).rejects.toMatchObject({ code: 401 });
    await expect(
      service.issueSession(withRemoteVisitor({ "x-forwarded-for": "100.64.50.5" }, limited))
    ).rejects.toMatchObject({ code: 401 });
  });

  it("refuses when not listening on this computer only", async () => {
    for (const access of [new ApprovalAccessService(), listening("0.0.0.0"), listening("192.168.0.10")]) {
      await expect(access.verify({})).rejects.toMatchObject({ code: 401 });
    }
    await expect(
      service.verify({ "x-forwarded-for": "192.168.0.20" })
    ).rejects.toMatchObject({ code: 401 });
  });

  it("asks a set PIN, and refuses without it or with a wrong one", async () => {
    await settings.setPin({ pin: PIN });
    await expect(service.secret()).resolves.toBe("pin");
    await expect(service.verify({})).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(pinned("0000"))).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(pinned(PIN))).resolves.toMatchObject({ via: "loopback" });
    await expect(listening("0.0.0.0").verify(pinned(PIN))).rejects.toMatchObject({ code: 401 });
  });

  it("asks the PIN also when the page sends the API token by itself", async () => {
    process.env.HARNESS__AUTH__TOKEN = "unit-auth-token";
    await settings.setPin({ pin: PIN });
    const bearer = { authorization: "Bearer unit-auth-token" };
    await expect(service.verify(bearer)).rejects.toMatchObject({ code: 401 });
    await expect(service.issueSession(bearer)).rejects.toMatchObject({ code: 401 });
    await expect(service.verify({ ...bearer, ...pinned(PIN) })).resolves.toMatchObject({ via: "auth-token" });
    delete process.env.HARNESS__AUTH__TOKEN;
  });

  it("keeps only the hash, in the vault, through other saves, and changes it only with the current one", async () => {
    await settings.setPin({ pin: PIN });
    await settings.save({ workFolder: "docs" });
    const row = (await ModelService.forModel(WorkspaceSettings).read("workspace")) as WorkspaceSettings;
    expect(row.approvalPinHash ?? "").toBe("");
    expect(row.approvalPinEnabled).toBe(true);
    expect(vault.values.get("harness-approval-pin")).toMatch(/^4:.+:.+/);
    expect(vault.values.get("harness-approval-pin")).not.toContain(PIN);
    await expect(settings.get()).resolves.not.toHaveProperty("approvalPinHash");
    expect(JSON.stringify(await settings.pinState())).toBe('{"enabled":true,"saved":true,"length":4}');
    await expect(settings.setPin({ pin: "9999" })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ pin: "", currentPin: PIN })).rejects.toMatchObject({ code: 400 });
    await expect(settings.setPin({ pin: "9999", currentPin: "0000" })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ pin: "12" })).rejects.toMatchObject({ code: 400 });
    await expect(settings.setPin({ enabled: false, currentPin: PIN })).resolves.toMatchObject({ enabled: false, saved: true });
    await expect(service.verify({})).resolves.toMatchObject({ via: "loopback" });
  });

  it("is turned off only with the PIN, asks nothing while off, and is turned on again without it", async () => {
    await settings.setPin({ pin: PIN });
    await expect(settings.setPin({ enabled: false })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ enabled: false, currentPin: "0000" })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ enabled: false, currentPin: PIN })).resolves.toMatchObject({ enabled: false, saved: true });
    await expect(service.secret()).resolves.toBeNull();
    await expect(service.verify({})).resolves.toMatchObject({ via: "loopback" });
    await expect(settings.setPin({ pin: "9999" })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ enabled: true })).resolves.toMatchObject({ enabled: true });
    await expect(service.verify({})).rejects.toMatchObject({ code: 401 });
  });

  it("cannot be turned on with no PIN saved, and takes a new one of the chosen length only", async () => {
    await expect(settings.setPin({ enabled: true })).rejects.toMatchObject({ code: 400 });
    await settings.save({ approvalPinLength: 6 });
    await expect(settings.setPin({ pin: PIN })).rejects.toMatchObject({ code: 400 });
    await expect(settings.setPin({ pin: "abcdef" })).rejects.toMatchObject({ code: 400 });
    await expect(settings.setPin({ pin: "482137" })).resolves.toEqual({ enabled: true, saved: true, length: 6 });
    await settings.save({ approvalPinLength: 4 });
    await expect(settings.pinState()).resolves.toMatchObject({ length: 6 });
    await expect(service.verify(pinned("482137"))).resolves.toMatchObject({ via: "loopback" });
  });

  it("moves a hash an earlier version kept in the row to the vault, on and still typable", async () => {
    await settings.setPin({ pin: PIN });
    const legacy = vault.values.get("harness-approval-pin")!.replace(/^4:/, "");
    vault.values.clear();
    const repo = ModelService.forModel(WorkspaceSettings);
    const row = (await repo.read("workspace")) as WorkspaceSettings;
    await repo.update(new WorkspaceSettings({ ...row, approvalPinEnabled: false, approvalPinHash: legacy }));

    await expect(service.verify({})).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(pinned(PIN))).resolves.toMatchObject({ via: "loopback" });
    expect(vault.values.get("harness-approval-pin")).toBe(`0:${legacy}`);
    expect(((await repo.read("workspace")) as WorkspaceSettings).approvalPinHash ?? "").toBe("");
    await expect(settings.pinState()).resolves.toEqual({ enabled: true, saved: true, length: 0 });
  });

  it("checks the current PIN also while off, and pauses the check like any other", async () => {
    await expect(settings.verifyPin(PIN)).rejects.toMatchObject({ code: 400 });
    await settings.setPin({ pin: PIN });
    await settings.setPin({ enabled: false, currentPin: PIN });
    await expect(settings.verifyPin(PIN)).resolves.toBeUndefined();
    // The service is one for the whole file: the pause is made in the past, so it ends with this test.
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 120_000);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(settings.verifyPin("0000")).rejects.toMatchObject({ code: 401 });
    }
    await expect(settings.verifyPin(PIN)).rejects.toMatchObject({ code: 429 });
    clock.mockRestore();
    await expect(settings.verifyPin(PIN)).resolves.toBeUndefined();
  });

  it("pauses after five wrong PINs", async () => {
    await settings.setPin({ pin: PIN });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(settings.checkPin("0000")).rejects.toMatchObject({ code: 401 });
    }
    await expect(settings.checkPin(PIN)).rejects.toMatchObject({ code: 429 });
  });
});
