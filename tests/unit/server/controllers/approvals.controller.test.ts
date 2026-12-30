import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { APPROVAL_ACCESS_SERVICE_KEY } from "@decaf-ts/harness-plugin-sdk/shared";
import { ApprovalsController } from "../../../../src/backend/server/controllers/approvals.controller";
import type { ApprovalDecision } from "../../../../src/backend/core/tools/ApprovalBrokerService";
import { HarnessError } from "../../../../src/shared/errors";
import { describe, it, expect, beforeEach, afterEach, vi, type Mock, type MockInstance } from "vitest";

interface BrokerStub {
  pending: Mock;
  get: Mock;
  respond: Mock;
}

interface AccessStub {
  verify: Mock;
  issueSession: Mock;
}

describe("ApprovalsController decision metadata hardening (SAA-4899/SAA-4904)", () => {
  let controller: ApprovalsController;
  let broker: BrokerStub;
  let access: AccessStub;
  let storedDecision: ApprovalDecision | undefined;
  let getSpy: MockInstance;

  const headers = { "x-harness-approval-token": "unit-approval-token" } as any;

  beforeEach(() => {
    storedDecision = undefined;
    broker = {
      pending: vi.fn(() => []),
      get: vi.fn((id: string) => ({
        id,
        status: storedDecision?.approved ? "approved" : "rejected",
        request: { id, tool: "probe", args: {} },
        ...(storedDecision ? { decision: storedDecision } : {}),
      })),
      respond: vi.fn(async (id: string, decision: ApprovalDecision) => {
        storedDecision = { ...decision, id };
        return storedDecision;
      }),
    };
    access = {
      verify: vi.fn(() => ({
        allowed: true,
        actor: "verified-human",
        via: "approval-token",
      })),
      issueSession: vi.fn(),
    };
    getSpy = vi.spyOn(Service, "get").mockImplementation((key: any) => {
      if (key === "harness-approval-broker") return broker as any;
      if (key === APPROVAL_ACCESS_SERVICE_KEY) return access as any;
      throw new Error(`Unexpected service lookup: ${String(key)}`);
    });
    controller = new ApprovalsController();
  });

  afterEach(() => {
    getSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it.each([
    ["backdated", 1],
    ["epoch zero", 0],
    ["forward-dated", 4_102_444_800_000],
    ["near future", 1_700_000_999_999],
  ])(
    "ignores a client-supplied %s at timestamp and records server time",
    async (_label, clientAt) => {
      const serverNow = 1_700_000_000_123;
      const nowSpy = vi.spyOn(Date, "now").mockReturnValue(serverNow);
      try {
        await controller.respond(
          "approval-timestamp-1",
          { approved: true, at: clientAt, reason: "ok" },
          headers
        );
      } finally {
        nowSpy.mockRestore();
      }

      expect(broker.respond).toHaveBeenCalledTimes(1);
      const [id, decision] = broker.respond.mock.calls[0];
      expect(id).toBe("approval-timestamp-1");
      expect(decision.at).toBe(serverNow);
      expect(decision.at).not.toBe(clientAt);
      expect(storedDecision?.at).toBe(serverNow);
      expect(storedDecision?.actor).toBe("verified-human");
    }
  );

  it("derives the actor from verified approval access and ignores a spoofed client actor", async () => {
    const serverNow = 1_700_000_100_000;
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(serverNow);
    try {
      await controller.respond(
        "approval-actor-1",
        {
          approved: false,
          actor: "spoofed-attacker",
          at: serverNow + 5_000,
          reason: "denied",
        },
        headers
      );
    } finally {
      nowSpy.mockRestore();
    }

    const [, decision] = broker.respond.mock.calls[0];
    expect(decision.actor).toBe("verified-human");
    expect(decision.at).toBe(serverNow);
  });

  it("accepts a reason at the 512-character bound and records it", async () => {
    const serverNow = 1_700_000_200_000;
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(serverNow);
    const reason = "r".repeat(512);
    try {
      const snapshot = await controller.respond(
        "approval-reason-boundary",
        { approved: true, reason },
        headers
      );
      expect(broker.respond).toHaveBeenCalledTimes(1);
      const [, decision] = broker.respond.mock.calls[0];
      expect(decision.reason).toBe(reason);
      expect(decision.reason.length).toBe(512);
      expect(decision.at).toBe(serverNow);
      expect(snapshot.decision?.reason).toBe(reason);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("rejects a reason longer than 512 characters with a 400 validation error and does not record it", async () => {
    const reason = "r".repeat(513);
    await expect(
      controller.respond(
        "approval-reason-too-long",
        { approved: true, reason },
        headers
      )
    ).rejects.toThrow(
      expect.objectContaining({
        code: 400,
        message: expect.stringContaining("512"),
      })
    );

    expect(broker.respond).not.toHaveBeenCalled();
    expect(broker.get).not.toHaveBeenCalled();
  });

  it("rejects an even larger reason payload before reaching the broker", async () => {
    const reason = "x".repeat(100_000);
    let thrown: unknown;
    try {
      await controller.respond(
        "approval-reason-huge",
        { approved: true, reason },
        headers
      );
    } catch (error: unknown) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(HarnessError);
    expect(thrown).toMatchObject({ code: 400 });
    expect(String((thrown as Error).message)).toContain(
      "ApprovalValidationError"
    );
    expect(broker.respond).not.toHaveBeenCalled();
  });
});
