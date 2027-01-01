import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  allowAllPolicy,
  approvalBinding,
  approvedSnapshot,
  captureRejection,
  createControl,
  executeControl,
  stubHostServices,
} from "./support.js";

function guardedSurface(id: string) {
  const op = {
    kind: "execute",
    risk: "guarded",
    tier: "workflow",
    version: 1,
    summary: "Guarded test operation",
    requiresApproval: true,
    args: {
      type: "object",
      properties: {
        a: { type: "string" },
        b: { type: "string" },
        value: { type: "string" },
      },
      additionalProperties: false,
    },
  };
  return {
    id,
    title: id,
    version: 1,
    tier: "workflow",
    ops: {
      act: { ...op },
      other: { ...op },
    },
  };
}

function createApprovalHarness() {
  const snapshots: Record<string, Record<string, any>> = {};
  const broker = {
    get: vi.fn(async (id: string) => snapshots[id]),
  };
  const host = stubHostServices({
    "harness-approval-broker": broker,
  });
  const harness = createControl();
  harness.control.replacePolicy(allowAllPolicy());
  const alphaHandler = vi.fn(async () => ({ acted: true }));
  const otherHandler = vi.fn(async () => ({ other: true }));
  const betaHandler = vi.fn(async () => ({ beta: true }));
  const disposers = [
    harness.control.registerSurface(guardedSurface("alpha") as any, {
      ops: { act: alphaHandler, other: otherHandler },
    }),
    harness.control.registerSurface(guardedSurface("beta") as any, {
      ops: { act: betaHandler, other: otherHandler },
    }),
  ];
  return {
    control: harness.control,
    snapshots,
    broker,
    alphaHandler,
    otherHandler,
    betaHandler,
    dispose(): void {
      for (const dispose of disposers) dispose();
      harness.dispose();
      host.restore();
    },
  };
}

function binding(
  input: Parameters<typeof approvalBinding>[0] = {}
): Record<string, unknown> {
  return approvalBinding({
    surface: "alpha",
    op: "act",
    args: { value: "x" },
    ...input,
  });
}

describe("SAA-6409 guarded approval request binding", () => {
  it("treats approval IDs as single-use across replays and concurrent calls", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots.once = approvedSnapshot(
        binding({ args: { value: "once" } })
      );
      const first = await executeControl(h.control, {
        surface: "alpha",
        op: "act",
        args: { value: "once" },
        approvalId: "once",
      });
      expect(first.ok).toBe(true);
      expect(h.alphaHandler).toHaveBeenCalledTimes(1);

      const replay = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "once" },
          approvalId: "once",
        })
      );
      expect(replay.controlCode).toBe("APPROVAL_DENIED");
      expect(replay.details?.singleUse).toBe(true);
      expect(h.alphaHandler).toHaveBeenCalledTimes(1);

      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const original = h.broker.get.getMockImplementation();
      h.broker.get.mockImplementation(async (id: string) => {
        await gate;
        return h.snapshots[id];
      });
      h.snapshots.concurrent = approvedSnapshot(
        binding({ args: { value: "concurrent" } })
      );
      const calls = [
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "concurrent" },
          approvalId: "concurrent",
        }),
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "concurrent" },
          approvalId: "concurrent",
        }),
      ];
      await Promise.resolve();
      release();
      const results = await Promise.allSettled(calls);
      expect(h.broker.get.getMockImplementation()).not.toBe(original);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.filter(
        (r): r is PromiseRejectedResult => r.status === "rejected"
      );
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason.controlCode).toBe("APPROVAL_DENIED");
      expect(h.alphaHandler).toHaveBeenCalledTimes(2);
    } finally {
      h.dispose();
    }
  });

  it("rejects an approval reused for another guarded operation", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots["cross-op"] = approvedSnapshot(
        binding({ op: "act", args: { value: "x" } })
      );
      const error = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "other",
          args: { value: "x" },
          approvalId: "cross-op",
        })
      );
      expect(error.controlCode).toBe("APPROVAL_DENIED");
      expect(h.otherHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("rejects an approval reused across surfaces", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots["cross-surface"] = approvedSnapshot(
        binding({ surface: "alpha", op: "act", args: { value: "x" } })
      );
      const error = await captureRejection(() =>
        executeControl(h.control, {
          surface: "beta",
          op: "act",
          args: { value: "x" },
          approvalId: "cross-surface",
        })
      );
      expect(error.controlCode).toBe("APPROVAL_DENIED");
      expect(h.betaHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("rejects mismatched args but accepts canonically equivalent arguments", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots.mismatch = approvedSnapshot(
        binding({ args: { a: "1", b: "2" } })
      );
      const mismatch = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { a: "1", b: "3" },
          approvalId: "mismatch",
        })
      );
      expect(mismatch.controlCode).toBe("APPROVAL_DENIED");
      expect(h.alphaHandler).not.toHaveBeenCalled();

      h.snapshots.canonical = approvedSnapshot(
        binding({ args: { b: "2", a: "1" } })
      );
      const allowed = await executeControl(h.control, {
        surface: "alpha",
        op: "act",
        args: { a: "1", b: "2" },
        approvalId: "canonical",
      });
      expect(allowed.ok).toBe(true);
      expect(h.alphaHandler).toHaveBeenCalledTimes(1);
    } finally {
      h.dispose();
    }
  });

  it("requires an exact target binding, including explicit null when the request has no target", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots["target-bound"] = approvedSnapshot(
        binding({ target: "t-1" })
      );
      const missingTargetOnRequest = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "target-bound",
        })
      );
      expect(missingTargetOnRequest.controlCode).toBe("APPROVAL_DENIED");

      h.snapshots["target-null"] = approvedSnapshot(
        binding({ target: null })
      );
      const targetOnRequest = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          target: "t-1",
          approvalId: "target-null",
        })
      );
      expect(targetOnRequest.controlCode).toBe("APPROVAL_DENIED");

      const withoutTargetField = binding({});
      delete withoutTargetField.target;
      h.snapshots["no-target-field"] = approvedSnapshot(withoutTargetField);
      const missingField = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "no-target-field",
        })
      );
      expect(missingField.controlCode).toBe("APPROVAL_DENIED");

      h.snapshots["target-exact"] = approvedSnapshot(
        binding({ target: "t-1" })
      );
      const allowed = await executeControl(h.control, {
        surface: "alpha",
        op: "act",
        args: { value: "x" },
        target: "t-1",
        approvalId: "target-exact",
      });
      expect(allowed.ok).toBe(true);
      expect(h.alphaHandler).toHaveBeenCalledTimes(1);
    } finally {
      h.dispose();
    }
  });

  it("requires an exact channel binding", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots["channel-mismatch"] = approvedSnapshot(
        binding({ channel: "voice" })
      );
      const mismatch = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "channel-mismatch",
        })
      );
      expect(mismatch.controlCode).toBe("APPROVAL_DENIED");

      const withoutChannel = binding({});
      delete withoutChannel.channel;
      h.snapshots["no-channel"] = approvedSnapshot(withoutChannel);
      const missing = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "no-channel",
        })
      );
      expect(missing.controlCode).toBe("APPROVAL_DENIED");
      expect(h.alphaHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("requires an exact principal binding", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots["principal-mismatch"] = approvedSnapshot(
        binding({ principal: "other-user" })
      );
      const mismatch = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "principal-mismatch",
        })
      );
      expect(mismatch.controlCode).toBe("APPROVAL_DENIED");

      const withoutPrincipal = binding({});
      delete withoutPrincipal.principal;
      h.snapshots["no-principal"] = approvedSnapshot(withoutPrincipal);
      const missing = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "no-principal",
        })
      );
      expect(missing.controlCode).toBe("APPROVAL_DENIED");
      expect(h.alphaHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("fails closed when surface, op or args binding fields are missing", async () => {
    const h = createApprovalHarness();
    try {
      const cases: Array<[string, Record<string, unknown>]> = [];
      const noSurface = binding({});
      delete noSurface.surface;
      cases.push(["no-surface", noSurface]);
      cases.push(["blank-surface", binding({ surface: "   " })]);
      const noOp = binding({});
      delete noOp.op;
      cases.push(["no-op", noOp]);
      cases.push(["blank-op", binding({ op: "" })]);
      const noArgs = binding({});
      delete noArgs.args;
      cases.push(["no-args", noArgs]);
      cases.push(["null-args", binding({ args: null as unknown as Record<string, unknown> })]);

      for (const [id, bound] of cases) {
        h.snapshots[id] = approvedSnapshot(bound);
        const error = await captureRejection(() =>
          executeControl(h.control, {
            surface: "alpha",
            op: "act",
            args: { value: "x" },
            approvalId: id,
          })
        );
        expect(error.controlCode, id).toBe("APPROVAL_DENIED");
      }
      expect(h.alphaHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("denies self-approval, blank actors and missing actors", async () => {
    const h = createApprovalHarness();
    try {
      const cases: Array<[string, Record<string, any>, Record<string, unknown>?]> = [
        [
          "same-principal",
          approvedSnapshot(binding(), { actor: "tester" }),
        ],
        [
          "same-principal-case",
          approvedSnapshot(binding(), { actor: "TESTER" }),
        ],
        [
          "same-session",
          approvedSnapshot(binding(), { actor: "SESS-1" }),
          { session: "sess-1" },
        ],
        ["missing-actor", approvedSnapshot(binding(), { actor: null })],
        ["blank-actor", approvedSnapshot(binding(), { actor: "   " })],
        [
          "legacy-actor",
          {
            status: "approved",
            request: { args: binding() },
            actor: "tester",
          },
        ],
      ];
      for (const [id, snapshot, context] of cases) {
        h.snapshots[id] = snapshot;
        const error = await captureRejection(() =>
          executeControl(
            h.control,
            {
              surface: "alpha",
              op: "act",
              args: { value: "x" },
              approvalId: id,
            },
            context ?? {}
          )
        );
        expect(error.controlCode, id).toBe("APPROVAL_DENIED");
      }
      expect(h.alphaHandler).not.toHaveBeenCalled();

      h.snapshots["human-reviewer"] = approvedSnapshot(binding(), {
        actor: "human-reviewer",
      });
      const allowed = await executeControl(h.control, {
        surface: "alpha",
        op: "act",
        args: { value: "x" },
        approvalId: "human-reviewer",
      });
      expect(allowed.ok).toBe(true);
      expect(h.alphaHandler).toHaveBeenCalledTimes(1);
    } finally {
      h.dispose();
    }
  });

  it("retains pending, rejected, consumed and missing broker snapshot behavior", async () => {
    const h = createApprovalHarness();
    try {
      h.snapshots.pending = {
        status: "pending",
        request: { args: binding() },
      };
      const pending = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "pending",
        })
      );
      expect(pending.controlCode).toBe("APPROVAL_REQUIRED");

      h.snapshots.rejected = {
        status: "rejected",
        request: { args: binding() },
      };
      const rejected = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "rejected",
        })
      );
      expect(rejected.controlCode).toBe("APPROVAL_DENIED");

      h.snapshots.consumed = {
        status: "consumed",
        request: { args: binding() },
      };
      const consumed = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "consumed",
        })
      );
      expect(consumed.controlCode).toBe("APPROVAL_DENIED");

      h.snapshots["already-consumed"] = {
        status: "approved",
        consumed: true,
        request: { args: binding() },
      };
      const alreadyConsumed = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "already-consumed",
        })
      );
      expect(alreadyConsumed.controlCode).toBe("APPROVAL_DENIED");

      const missing = await captureRejection(() =>
        executeControl(h.control, {
          surface: "alpha",
          op: "act",
          args: { value: "x" },
          approvalId: "missing",
        })
      );
      expect(missing.controlCode).toBe("APPROVAL_DENIED");
      expect(h.alphaHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("no longer accepts approvalSatisfied as a bypass", async () => {
    const h = createApprovalHarness();
    try {
      const contextual = await captureRejection(() =>
        executeControl(
          h.control,
          { surface: "alpha", op: "act", args: { value: "x" } },
          { approvalSatisfied: true }
        )
      );
      expect(contextual.controlCode).toBe("APPROVAL_REQUIRED");

      const enveloped = await captureRejection(() =>
        h.control.execute(
          {
            v: "dcp-1",
            kind: "execute",
            surface: "alpha",
            op: "act",
            args: { value: "x" },
            approvalSatisfied: true,
          },
          { principal: "tester", channel: "tool", approvalSatisfied: true }
        )
      );
      expect(enveloped.controlCode).toBe("APPROVAL_REQUIRED");
      expect(h.alphaHandler).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });
});
