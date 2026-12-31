/**
 * @module harness/tests/integration/server/account-approval.test
 * @summary A signed-in account session as a human approval credential: configured credentials,
 * the PIN layer, limited devices and the direct SDK check the creator plugin uses.
 */
import "reflect-metadata";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
  withRemoteVisitor,
  withSignedIn,
  type ApprovalAccessHeaders,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { ApprovalAccessService } from "../../../src/backend/server/auth/approval-access";
import { WorkspaceSettingsService } from "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import { WorkspaceSettings } from "../../../plugins/workspaces/src/shared/models/WorkspaceSettings";
import { memoryVault } from "../../unit/support/memory-vault";

const PIN = "4821";
const ENV_KEYS = [
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__APPROVAL__ACTOR",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
];
const previous = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
const LIMITED: RemoteVisitor = { id: "dev-limited", label: "Phone", terminal: false, access: "limited" };
const SIGNED_IN_KEY = "a".repeat(64);

function signedIn(extra: Record<string, string> = {}): ApprovalAccessHeaders {
  return withSignedIn({ ...extra }, SIGNED_IN_KEY) as unknown as ApprovalAccessHeaders;
}

function pinned(pin: string, extra: Record<string, string> = {}): ApprovalAccessHeaders {
  return signedIn({ "x-harness-approval-pin": pin, ...extra });
}

function listening(host: string): ApprovalAccessService {
  const access = new ApprovalAccessService();
  access.bind(host);
  return access;
}

describe("[C20] a session is a human approval credential", () => {
  let settings: WorkspaceSettingsService;
  let vault: ReturnType<typeof memoryVault>;
  let lookup: MockInstance;
  let service: ApprovalAccessService;

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "account-approval-pin");
    Adapter.setCurrent("account-approval-pin");
  });

  beforeEach(async () => {
    ENV_KEYS.forEach((key) => delete process.env[key]);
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

  it("[C20] approves with nothing configured on loopback and non-loopback and with the auth token configured", async () => {
    await expect(service.verify(signedIn())).resolves.toMatchObject({ allowed: true, via: "session", actor: "human" });
    await expect(listening("0.0.0.0").verify(signedIn())).resolves.toMatchObject({ allowed: true, via: "session" });
    await expect(listening("192.168.0.10").verify(signedIn())).resolves.toMatchObject({ allowed: true, via: "session" });

    process.env.HARNESS__AUTH__TOKEN = "approval-auth-token";
    await expect(service.verify(signedIn())).resolves.toMatchObject({ allowed: true, via: "session" });
    await expect(listening("0.0.0.0").verify(signedIn())).resolves.toMatchObject({ allowed: true, via: "session" });
    await expect(service.verify({})).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(signedIn({ authorization: "Bearer rejection-value" }))).resolves.toMatchObject({
      allowed: true,
      via: "session",
    });
  });

  it("[C20] does not approve with only an approval token or a desktop secret configured", async () => {
    process.env.HARNESS__APPROVAL__TOKEN = "approval-only-token";
    await expect(service.verify(signedIn())).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(signedIn({ "x-harness-approval-token": "approval-only-token" }))).resolves.toMatchObject({
      allowed: true,
      via: "approval-token",
    });
    delete process.env.HARNESS__APPROVAL__TOKEN;

    process.env.HARNESS__HOST__DESKTOP_SECRET = "desktop-only-secret";
    await expect(service.verify(signedIn())).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(signedIn({ "x-harness-desktop-secret": "desktop-only-secret" }))).resolves.toMatchObject({
      allowed: true,
      via: "desktop-secret",
    });
  });

  it("[C20] asks the PIN where the auth token would ask it", async () => {
    await settings.setPin({ pin: PIN });
    await expect(service.verify(signedIn())).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(pinned("0000"))).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(pinned(PIN))).resolves.toMatchObject({ via: "session" });
    await expect(service.secret(signedIn())).resolves.toBe("pin");

    process.env.HARNESS__AUTH__TOKEN = "approval-auth-token";
    await expect(service.verify(signedIn())).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(pinned(PIN))).resolves.toMatchObject({ via: "session" });
    await expect(service.secret(signedIn())).resolves.toBe("pin");
    const bearer = { authorization: "Bearer approval-auth-token" };
    await expect(service.verify(bearer)).rejects.toMatchObject({ code: 401 });
    await expect(service.verify({ ...bearer, "x-harness-approval-pin": PIN })).resolves.toMatchObject({ via: "auth-token" });
  });

  it("[C20] leaves a limited device judged as before", async () => {
    const limited = withRemoteVisitor({}, LIMITED);
    await expect(service.verify(limited)).resolves.toMatchObject({ allowed: true, via: "device", actor: "Phone" });
    await settings.setPin({ pin: PIN });
    await expect(service.verify(limited)).rejects.toMatchObject({ code: 401 });
    await expect(service.verify(withRemoteVisitor({ "x-harness-approval-pin": PIN }, LIMITED))).resolves.toMatchObject({
      via: "device",
    });
    process.env.HARNESS__APPROVAL__TOKEN = "device-token";
    await expect(
      service.verify(withRemoteVisitor({ "x-harness-approval-pin": PIN }, LIMITED))
    ).rejects.toMatchObject({ code: 401 });
    await expect(
      service.verify(withRemoteVisitor({ "x-harness-approval-token": "device-token" }, LIMITED))
    ).resolves.toMatchObject({ via: "device", actor: "Phone" });
    await expect(service.secret(limited)).resolves.toBe("token");
  });

  it("[C20] the creator plugin's direct verifyApprovalAccess follows the same rule", () => {
    const session = signedIn();
    expect(verifyApprovalAccess(session)).toMatchObject({ allowed: true, via: "session", actor: "human" });

    process.env.HARNESS__AUTH__TOKEN = "approval-auth-token";
    expect(verifyApprovalAccess(session)).toMatchObject({ allowed: true, via: "session" });
    delete process.env.HARNESS__AUTH__TOKEN;

    process.env.HARNESS__APPROVAL__TOKEN = "approval-only-token";
    const config = resolveApprovalAccessConfig(process.env);
    expect(verifyApprovalAccess(session, { config }).allowed).toBe(false);
    expect(verifyApprovalAccess(signedIn({ "x-harness-approval-token": "approval-only-token" }), { config })).toMatchObject({
      allowed: true,
      via: "approval-token",
    });
    delete process.env.HARNESS__APPROVAL__TOKEN;

    process.env.HARNESS__HOST__DESKTOP_SECRET = "desktop-only-secret";
    const desktop = resolveApprovalAccessConfig(process.env);
    expect(verifyApprovalAccess(session, { config: desktop }).allowed).toBe(false);
    expect(verifyApprovalAccess(session, { environment: {} })).toMatchObject({ allowed: true, via: "session" });
    expect(verifyApprovalAccess({}, { environment: {} }).allowed).toBe(false);
  });
});
