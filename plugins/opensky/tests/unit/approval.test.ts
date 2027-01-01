import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  createDesktopGuardAdapter,
  desktopGuardRequiresApproval,
  isSelfApproval,
  verifyDesktopApprovalBinding,
  type DesktopGuardRequest,
  type DesktopOpName,
} from "../../src/index.js";
import {
  approvedDesktopSnapshot,
  brokerFrom,
  captureRejection,
  captureThrow,
} from "./support.js";

const DEFAULT_ARGS: Record<DesktopOpName, Record<string, unknown>> = {
  "desktop.window.list": {},
  "desktop.window.focus": { windowId: "w1" },
  "desktop.window.switch": { windowId: "w1" },
  "desktop.window.open": { app: "code" },
  "desktop.app.open": { app: "code" },
  "desktop.screen.observe": { maxChars: 10 },
  "desktop.input.batch": { actions: [{ type: "key", key: "a" }] },
};

const DEFAULT_TARGET: Record<DesktopOpName, string> = {
  "desktop.window.list": "desktop",
  "desktop.window.focus": "window:w1",
  "desktop.window.switch": "window:w1",
  "desktop.window.open": "app:code",
  "desktop.app.open": "app:code",
  "desktop.screen.observe": "screen",
  "desktop.input.batch": "desktop",
};

function requestFor(
  op: DesktopOpName,
  overrides: Partial<DesktopGuardRequest> = {}
): DesktopGuardRequest {
  return {
    op,
    args: overrides.args ?? DEFAULT_ARGS[op],
    target: overrides.target ?? DEFAULT_TARGET[op],
    rev: overrides.rev ?? 0,
    principal: overrides.principal ?? "requester",
    ...(overrides.session !== undefined ? { session: overrides.session } : {}),
    ...(overrides.approvalId !== undefined
      ? { approvalId: overrides.approvalId }
      : {}),
    ...(overrides.approvalSatisfied !== undefined
      ? { approvalSatisfied: overrides.approvalSatisfied }
      : {}),
    ...(overrides.broker !== undefined ? { broker: overrides.broker } : {}),
    ...(overrides.context !== undefined ? { context: overrides.context } : {}),
    ...(overrides.tenant !== undefined ? { tenant: overrides.tenant } : {}),
    ...(overrides.workspace !== undefined
      ? { workspace: overrides.workspace }
      : {}),
  };
}

describe("desktop guard approval adapter", () => {
  it("requires human approval for guarded and os ops but not window listing", async () => {
    const adapter = createDesktopGuardAdapter();
    expect(desktopGuardRequiresApproval("desktop.window.list")).toBe(false);
    await expect(
      adapter.authorize(requestFor("desktop.window.list"))
    ).resolves.toEqual({});
    for (const op of [
      "desktop.screen.observe",
      "desktop.window.focus",
      "desktop.window.switch",
      "desktop.window.open",
      "desktop.app.open",
      "desktop.input.batch",
    ] as DesktopOpName[]) {
      const failure = await captureRejection(() =>
        adapter.authorize(requestFor(op))
      );
      expect(failure.controlCode, `${op} code`).toBe("APPROVAL_REQUIRED");
      expect(failure.details, `${op} details`).toMatchObject({
        approvalRequired: true,
        surface: "desktop",
        op,
        target: DEFAULT_TARGET[op],
        rev: 0,
        approvalSurface: "host",
      });
    }
  });

  it("never accepts approvalSatisfied as a substitute for an approval id", async () => {
    const broker = brokerFrom({});
    const adapter = createDesktopGuardAdapter({
      brokerProvider: () => broker,
      recheckTarget: async () => true,
    });
    const failure = await captureRejection(() =>
      adapter.authorize(
        requestFor("desktop.window.focus", { approvalSatisfied: true })
      )
    );
    expect(failure.controlCode).toBe("APPROVAL_REQUIRED");
    expect(broker.get).not.toHaveBeenCalled();
  });

  it("requires a broker and reports missing, pending and rejected approvals", async () => {
    const noBroker = createDesktopGuardAdapter();
    const noBrokerFailure = await captureRejection(() =>
      noBroker.authorize(
        requestFor("desktop.window.focus", { approvalId: "approval-1" })
      )
    );
    expect(noBrokerFailure.controlCode).toBe("APPROVAL_REQUIRED");
    expect(noBrokerFailure.details).toMatchObject({
      approvalId: "approval-1",
      approvalSurface: "host",
    });

    const broker = brokerFrom({
      "pending-1": { status: "pending", request: { args: {} } },
      "rejected-1": { status: "rejected", request: { args: {} } },
    });
    const adapter = createDesktopGuardAdapter({ brokerProvider: () => broker });

    const pending = await captureRejection(() =>
      adapter.authorize(
        requestFor("desktop.window.focus", { approvalId: "pending-1" })
      )
    );
    expect(pending.controlCode).toBe("APPROVAL_REQUIRED");
    expect(pending.details?.approvalId).toBe("pending-1");

    const missing = await captureRejection(() =>
      adapter.authorize(
        requestFor("desktop.window.focus", { approvalId: "missing-1" })
      )
    );
    expect(missing.controlCode).toBe("APPROVAL_DENIED");

    const rejected = await captureRejection(() =>
      adapter.authorize(
        requestFor("desktop.window.focus", { approvalId: "rejected-1" })
      )
    );
    expect(rejected.controlCode).toBe("APPROVAL_DENIED");
    expect(rejected.details?.approvalId).toBe("rejected-1");
  });

  it("rejects self-approval against the principal, session and bound request principal", async () => {
    expect(
      isSelfApproval(
        { decision: { actor: "requester" }, request: { principal: "requester" } },
        { principal: "requester" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "sess-1" }, request: { principal: "owner" } },
        { principal: "requester", session: "sess-1" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "owner" }, request: { principal: "owner" } },
        { principal: "requester" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { actor: "requester" } as never,
        { principal: "requester" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "human-approver" }, request: { principal: "owner" } },
        { principal: "requester", session: "sess-1" }
      )
    ).toBe(false);
    expect(isSelfApproval({}, { principal: "requester" })).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "   " } },
        { principal: "requester" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: " REQUESTER " } },
        { principal: "requester" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "SESS-1" } },
        { principal: "requester", session: "sess-1" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "sess-1" }, request: { sessionId: "SESS-1" } },
        { principal: "requester" }
      )
    ).toBe(true);
    expect(
      isSelfApproval(
        { decision: { actor: "HUMAN" }, request: { principal: "owner" } },
        { principal: "requester" }
      )
    ).toBe(false);

    for (const [snapshot, request] of [
      [
        approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: DEFAULT_ARGS["desktop.window.focus"],
          target: "window:w1",
          actor: "requester",
        }),
        requestFor("desktop.window.focus", {
          principal: "requester",
          approvalId: "self-1",
        }),
      ],
      [
        approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: DEFAULT_ARGS["desktop.window.focus"],
          target: "window:w1",
          principal: "requester",
          actor: "requester",
        }),
        requestFor("desktop.window.focus", {
          principal: "requester",
          session: "requester",
          approvalId: "self-1",
        }),
      ],
      [
        {
          status: "approved",
          request: {
            principal: "owner",
            args: {
              surface: "desktop",
              op: "desktop.window.focus",
              target: "window:w1",
              rev: 0,
              args: DEFAULT_ARGS["desktop.window.focus"],
            },
          },
          decision: { actor: "owner" },
        },
        requestFor("desktop.window.focus", {
          principal: "requester",
          approvalId: "self-1",
        }),
      ],
    ] as Array<[Record<string, unknown>, DesktopGuardRequest]>) {
      const adapter = createDesktopGuardAdapter({
        brokerProvider: () => brokerFrom({ "self-1": snapshot }),
      });
      const failure = await captureRejection(() => adapter.authorize(request));
      expect(failure.controlCode).toBe("APPROVAL_DENIED");
      expect(failure.message).toMatch(/self-approval/i);
    }
  });

  it("binds approval snapshots to surface, op, target, revision and canonical args", () => {
    const request = {
      op: "desktop.window.focus" as DesktopOpName,
      target: "window:w1",
      rev: 3,
      args: { windowId: "w1" },
    };
    const valid = {
      surface: "desktop",
      op: "desktop.window.focus",
      target: "window:w1",
      rev: 3,
      args: { windowId: "w1" },
    };
    expect(() => verifyDesktopApprovalBinding(valid, request)).not.toThrow();
    expect(() =>
      verifyDesktopApprovalBinding(
        {
          surface: "desktop",
          opName: "desktop.window.focus",
          target: "window:w1",
          expect: { rev: 3 },
          args: { windowId: "w1" },
        },
        request
      )
    ).not.toThrow();
    expect(() =>
      verifyDesktopApprovalBinding(
        {
          surface: "desktop",
          op: "desktop.window.focus",
          target: "window:w1",
          expectedRev: 3,
          args: { windowId: "w1" },
        },
        request
      )
    ).not.toThrow();

    const invalidSnapshots: Array<[unknown, string]> = [
      [undefined, "missing binding"],
      [{ ...valid, surface: "workflow" }, "wrong surface"],
      [{ ...valid, op: "desktop.window.open" }, "wrong op"],
      [{ ...valid, target: "window:w2" }, "wrong target"],
      [{ ...valid, rev: 2 }, "wrong rev"],
      [{ ...valid, args: { windowId: "w2" } }, "wrong args"],
      [{ ...valid, args: { windowId: "w1", extra: true } }, "extra args"],
    ];
    for (const [bound, label] of invalidSnapshots) {
      const failure = captureThrow(() =>
        verifyDesktopApprovalBinding(bound, request)
      );
      expect(failure.controlCode, label).toBe("APPROVAL_DENIED");
    }
    expect(() =>
      verifyDesktopApprovalBinding(
        {
          surface: "desktop",
          op: "desktop.window.focus",
          target: "window:w1",
          rev: 3,
          args: { nested: { b: 2, a: 1 }, windowId: "w1" },
        },
        {
          ...request,
          args: { windowId: "w1", nested: { a: 1, b: 2 } },
        }
      )
    ).not.toThrow();
  });

  it("denies approved snapshots whose bound request does not match", async () => {
    const snapshot = approvedDesktopSnapshot({
      op: "desktop.window.focus",
      args: { windowId: "w1" },
      target: "window:w1",
    });
    const broker = brokerFrom({ "approval-1": snapshot });
    const adapter = createDesktopGuardAdapter({ brokerProvider: () => broker });
    const failure = await captureRejection(() =>
      adapter.authorize(
        requestFor("desktop.window.focus", {
          args: { windowId: "w2" },
          target: "window:w2",
          approvalId: "approval-1",
        })
      )
    );
    expect(failure.controlCode).toBe("APPROVAL_DENIED");

    const unbound = brokerFrom({
      "approval-2": {
        status: "approved",
        decision: { actor: "human-approver" },
        request: { args: undefined },
      },
    });
    const unboundAdapter = createDesktopGuardAdapter({
      brokerProvider: () => unbound,
    });
    const unboundFailure = await captureRejection(() =>
      unboundAdapter.authorize(
        requestFor("desktop.window.focus", { approvalId: "approval-2" })
      )
    );
    expect(unboundFailure.controlCode).toBe("APPROVAL_DENIED");
  });

  it("consumes an approval once and refuses reuse", async () => {
    const snapshot = approvedDesktopSnapshot({
      op: "desktop.window.focus",
      args: { windowId: "w1" },
      target: "window:w1",
    });
    const broker = brokerFrom({ "approval-1": snapshot });
    const adapter = createDesktopGuardAdapter({
      brokerProvider: () => broker,
      recheckTarget: async () => true,
    });
    const request = requestFor("desktop.window.focus", {
      approvalId: "approval-1",
    });
    await expect(adapter.authorize(request)).resolves.toEqual({
      approvalId: "approval-1",
    });
    adapter.consume("approval-1");

    const reused = await captureRejection(() => adapter.authorize(request));
    expect(reused.controlCode).toBe("APPROVAL_DENIED");
    expect(reused.details).toMatchObject({ singleUse: true });
    const consumedAgain = captureThrow(() => adapter.consume("approval-1"));
    expect(consumedAgain.controlCode).toBe("APPROVAL_DENIED");
    expect(consumedAgain.details).toMatchObject({ singleUse: true });
  });

  it("fails closed when no post-approval target recheck callback exists", async () => {
    const noRecheck = createDesktopGuardAdapter();
    await expect(
      noRecheck.recheckTarget(
        {
          op: "desktop.window.focus",
          target: "window:w1",
          rev: 0,
          args: { windowId: "w1" },
        },
        { target: "window:w1", expectedRev: 0 }
      )
    ).resolves.toBe(false);

    const recheck = vi.fn(async () => true);
    const adapter = createDesktopGuardAdapter({ recheckTarget: recheck });
    await expect(
      adapter.recheckTarget(
        {
          op: "desktop.window.focus",
          target: "window:w1",
          rev: 0,
          args: { windowId: "w1" },
        },
        { target: "window:w1", expectedRev: 0 }
      )
    ).resolves.toBe(true);
    expect(recheck).toHaveBeenCalledTimes(1);

    const falseAdapter = createDesktopGuardAdapter({
      recheckTarget: async () => false,
    });
    await expect(
      falseAdapter.recheckTarget(
        {
          op: "desktop.window.focus",
          target: "window:w1",
          rev: 0,
          args: { windowId: "w1" },
        },
        { target: "window:w1", expectedRev: 0 }
      )
    ).resolves.toBe(false);
  });
});
