import "reflect-metadata";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ApprovalAccessService } from "../../../src/backend/server/auth/approval-access";
import { WorkspaceSettingsService } from "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import { WorkspaceSettings } from "../../../plugins/workspaces/src/shared/models/WorkspaceSettings";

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
  let lookup: jest.SpyInstance;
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
    const get = Service.get.bind(Service);
    lookup = jest.spyOn(Service, "get").mockImplementation(((key: any) => {
      if (key === "harness-workspace-settings") return settings;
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

  it("keeps the PIN hashed, through other saves, and changes it only with the current one", async () => {
    await settings.setPin({ pin: PIN });
    await settings.save({ workFolder: "docs" });
    const row = await ModelService.forModel(WorkspaceSettings).read("workspace");
    expect((row as WorkspaceSettings).approvalPinHash).toMatch(/.+:.+/);
    expect((row as WorkspaceSettings).approvalPinHash).not.toContain(PIN);
    await expect(settings.get()).resolves.not.toHaveProperty("approvalPinHash");
    await expect(settings.setPin({ pin: "" })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ pin: "9999", currentPin: "0000" })).rejects.toMatchObject({ code: 401 });
    await expect(settings.setPin({ pin: "12" })).rejects.toMatchObject({ code: 400 });
    await expect(settings.setPin({ pin: "", currentPin: PIN })).resolves.toEqual({ enabled: false });
    await expect(service.verify({})).resolves.toMatchObject({ via: "loopback" });
  });

  it("pauses after five wrong PINs", async () => {
    await settings.setPin({ pin: PIN });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(settings.checkPin("0000")).rejects.toMatchObject({ code: 401 });
    }
    await expect(settings.checkPin(PIN)).rejects.toMatchObject({ code: 429 });
  });
});
