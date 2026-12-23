import "reflect-metadata";
import {
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ApprovalAccessService } from "../../../src/backend/server/auth/approval-access";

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

  it("rejects session issuance without a strong credential", () => {
    const service = new ApprovalAccessService();
    expect(() => service.issueSession({})).toThrow(
      expect.objectContaining({ code: 401 })
    );
    expect(() =>
      service.issueSession({ "x-harness-approval-token": "wrong" })
    ).toThrow(expect.objectContaining({ code: 401 }));
  });

  it("issues a short-lived token that is accepted once and rejected on replay", () => {
    const service = new ApprovalAccessService();
    const headers = { "x-harness-approval-token": TOKEN };
    const session = service.issueSession(headers);
    expect(session.actor).toBe(ACTOR);
    expect(session.header).toBe("x-harness-approval-token");
    expect(session.singleUse).toBe(true);
    expect(session.token).not.toBe(TOKEN);

    const nonceHeaders = { "x-harness-approval-token": session.token };
    expect(service.verify(nonceHeaders)).toMatchObject({
      allowed: true,
      actor: ACTOR,
      via: "nonce",
    });
    expect(() => service.verify(nonceHeaders)).toThrow(
      expect.objectContaining({ code: 401 })
    );
  });

  it("consumes an explicit nonce header even when a valid bearer is also present", () => {
    process.env.HARNESS__AUTH__TOKEN = "unit-auth-token";
    try {
      const service = new ApprovalAccessService();
      const session = service.issueSession({
        "x-harness-approval-token": TOKEN,
      });
      const headers = {
        "x-harness-approval-token": session.token,
        authorization: "Bearer unit-auth-token",
      };
      expect(service.verify(headers)).toMatchObject({
        allowed: true,
        actor: ACTOR,
        via: "nonce",
      });
      expect(() => service.verify(headers)).toThrow(
        expect.objectContaining({ code: 401 })
      );
    } finally {
      delete process.env.HARNESS__AUTH__TOKEN;
    }
  });

  it("rejects an expired single-use token", async () => {
    process.env.HARNESS__APPROVAL__NONCE_TTL_MS = "15";
    const service = new ApprovalAccessService();
    const session = service.issueSession({
      "x-harness-approval-token": TOKEN,
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(() =>
      service.verify({ "x-harness-approval-token": session.token })
    ).toThrow(expect.objectContaining({ code: 401 }));
  });
});
