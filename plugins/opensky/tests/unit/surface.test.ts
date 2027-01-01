import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  registerOpenSkySurface,
  type DesktopOpName,
  type DesktopRunner,
} from "../../src/index.js";
import {
  RUNNER_METHODS,
  approvedDesktopSnapshot,
  brokerFrom,
  captureRejection,
  createFakeControl,
  createRecordingRunner,
  desktopHandler,
  type RecordingRunner,
} from "./support.js";

function registerHandler(options: {
  runner?: Partial<RecordingRunner> & DesktopRunner;
  deployment?: string;
  environment?: Record<string, string | undefined>;
  recheckTarget?: () => Promise<boolean>;
  snapshots?: Record<string, unknown>;
  brokerProvider?: () => { get: (id: string) => unknown } | undefined;
}) {
  const control = createFakeControl();
  const runner = (options.runner ?? createRecordingRunner()) as RecordingRunner;
  const broker =
    options.snapshots !== undefined
      ? brokerFrom(options.snapshots)
      : undefined;
  const dispose = registerOpenSkySurface(control, {
    deployment: options.deployment ?? "local",
    environment: options.environment ?? {},
    runner,
    ...(options.brokerProvider !== undefined
      ? { brokerProvider: options.brokerProvider }
      : broker
        ? { brokerProvider: () => broker }
        : {}),
    ...(options.recheckTarget !== undefined
      ? { recheckTarget: options.recheckTarget }
      : {}),
  });
  return { control, runner, broker, dispose };
}

function expectOnlyRunnerMethod(
  runner: RecordingRunner,
  expected: keyof RecordingRunner
): void {
  for (const method of RUNNER_METHODS) {
    if (method === expected) {
      expect(runner[method], `${method} called once`).toHaveBeenCalledTimes(1);
    } else {
      expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
    }
  }
}

describe("OpenSky desktop handler gates", () => {
  it("refuses a non-local deployment before invoking the runner", async () => {
    const runner = createRecordingRunner();
    const { control, dispose } = registerHandler({
      runner,
      deployment: "ci",
      environment: {},
    });
    try {
      const handler = desktopHandler(control, "desktop.window.list");
      const failure = await captureRejection(() => handler({}, {}));
      expect(failure.controlCode).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      expect(failure.details).toMatchObject({ surface: "desktop" });
      expect(runner.probe).toHaveBeenCalled();
      expectOnlyRunnerMethod(runner, "probe");
    } finally {
      dispose();
    }
  });

  it("uses the default unavailable runner as fail-closed CAPABILITY_UNAVAILABLE", async () => {
    const control = createFakeControl();
    const dispose = registerOpenSkySurface(control, {
      deployment: "local",
      environment: {},
    });
    try {
      const handler = desktopHandler(control, "desktop.window.list");
      const failure = await captureRejection(() => handler({}, {}));
      expect(failure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(failure.details).toMatchObject({ provider: "opensky" });
    } finally {
      dispose();
    }
  });

  it("refuses an available runner without a live desktop session", async () => {
    const runner = createRecordingRunner({
      probe: { available: true, desktopSession: false },
    });
    const { control, dispose } = registerHandler({ runner });
    try {
      const handler = desktopHandler(control, "desktop.window.list");
      const failure = await captureRejection(() => handler({}, {}));
      expect(failure.controlCode).toBe("DESKTOP_SESSION_REQUIRED");
      expectOnlyRunnerMethod(runner, "probe");
    } finally {
      dispose();
    }
  });

  it("refuses a runner reporting localDevice=false", async () => {
    const runner = createRecordingRunner({
      probe: { available: true, desktopSession: true, localDevice: false },
    });
    const { control, dispose } = registerHandler({ runner });
    try {
      const handler = desktopHandler(control, "desktop.window.list");
      const failure = await captureRejection(() => handler({}, {}));
      expect(failure.controlCode).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      expectOnlyRunnerMethod(runner, "probe");
    } finally {
      dispose();
    }
  });
});

describe("OpenSky desktop handler approval enforcement", () => {
  const focusArgs = { windowId: "w1" };

  it("requires approval for guarded and os ops and never invokes the runner without it", async () => {
    const runner = createRecordingRunner();
    const { control, dispose } = registerHandler({ runner, snapshots: {} });
    try {
      for (const op of [
        "desktop.window.focus",
        "desktop.window.switch",
        "desktop.window.open",
        "desktop.app.open",
        "desktop.screen.observe",
        "desktop.input.batch",
      ] as DesktopOpName[]) {
        const handler = desktopHandler(control, op);
        const failure = await captureRejection(() =>
          handler(op === "desktop.window.focus" ? focusArgs : {}, {
            principal: "requester",
          })
        );
        expect(failure.controlCode, op).toBe("APPROVAL_REQUIRED");
      }
      for (const method of RUNNER_METHODS) {
        expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
      }
    } finally {
      dispose();
    }
  });

  it("does not let approvalSatisfied alone bypass the approval binding", async () => {
    const runner = createRecordingRunner();
    const { control, dispose } = registerHandler({ runner, snapshots: {} });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const failure = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalSatisfied: true,
        })
      );
      expect(failure.controlCode).toBe("APPROVAL_REQUIRED");
      expect(runner.focusWindow).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("fails closed for pending, rejected, missing and mismatched approvals", async () => {
    const runner = createRecordingRunner();
    const approved = approvedDesktopSnapshot({
      op: "desktop.window.focus",
      args: focusArgs,
      target: "window:w1",
    });
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "pending-1": { status: "pending", request: { args: {} } },
        "rejected-1": { status: "rejected", request: { args: {} } },
        "approved-1": approved,
        "wrong-target": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: focusArgs,
          target: "window:w2",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const pending = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "pending-1",
        })
      );
      expect(pending.controlCode).toBe("APPROVAL_REQUIRED");

      const rejected = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "rejected-1",
        })
      );
      expect(rejected.controlCode).toBe("APPROVAL_DENIED");

      const missing = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "missing-1",
        })
      );
      expect(missing.controlCode).toBe("APPROVAL_DENIED");

      const mismatched = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "wrong-target",
        })
      );
      expect(mismatched.controlCode).toBe("APPROVAL_DENIED");
      expect(runner.focusWindow).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("denies self-approved snapshots", async () => {
    const runner = createRecordingRunner();
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "self-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: focusArgs,
          target: "window:w1",
          principal: "requester",
          actor: "requester",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const failure = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "self-1",
        })
      );
      expect(failure.controlCode).toBe("APPROVAL_DENIED");
      expect(failure.message).toMatch(/self-approval/i);
      expect(runner.focusWindow).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("rechecks the target after approval and denies when it changed", async () => {
    const runner = createRecordingRunner();
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: focusArgs,
          target: "window:w1",
        }),
      },
      recheckTarget: async () => false,
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const failure = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "approved-1",
        })
      );
      expect(failure.controlCode).toBe("APPROVAL_DENIED");
      expect(failure.message).toMatch(/target changed/i);
      expect(runner.focusWindow).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("fails closed when no recheck callback or runner inspection exists", async () => {
    const runner = createRecordingRunner({ includeInspectTarget: false });
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: focusArgs,
          target: "window:w1",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const failure = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "approved-1",
        })
      );
      expect(failure.controlCode).toBe("APPROVAL_DENIED");
      expect(failure.message).toMatch(/target changed/i);
      expect(runner.focusWindow).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("consumes a valid approval, calls the runner once and refuses reuse", async () => {
    const runner = createRecordingRunner();
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args: focusArgs,
          target: "window:w1",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const result = await handler(focusArgs, {
        principal: "requester",
        approvalId: "approved-1",
      });
      expect(result).toEqual({ focused: true });
      expect(runner.focusWindow).toHaveBeenCalledTimes(1);
      expect(runner.focusWindow).toHaveBeenCalledWith(
        { windowId: "w1" },
        expect.objectContaining({
          target: "window:w1",
          expectedRev: 0,
          principal: "requester",
          approvalId: "approved-1",
        })
      );
      expect(runner.inspectTarget).toHaveBeenCalledWith(
        "window:w1",
        expect.objectContaining({
          target: "window:w1",
          expectedRev: 0,
          principal: "requester",
          approvalId: "approved-1",
        })
      );
      for (const method of RUNNER_METHODS) {
        if (method === "focusWindow") continue;
        expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
      }

      const reused = await captureRejection(() =>
        handler(focusArgs, {
          principal: "requester",
          approvalId: "approved-1",
        })
      );
      expect(reused.controlCode).toBe("APPROVAL_DENIED");
      expect(reused.details).toMatchObject({ singleUse: true });
      expect(runner.focusWindow).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
    }
  });
});

describe("OpenSky desktop op dispatch and screen observation", () => {
  const cases: Array<{
    op: DesktopOpName;
    args: Record<string, unknown>;
    target: string;
    approval: boolean;
    method: keyof RecordingRunner;
    expected: unknown;
  }> = [
    {
      op: "desktop.window.list",
      args: {},
      target: "desktop",
      approval: false,
      method: "listWindows",
      expected: [{ id: "w1", title: "Main" }],
    },
    {
      op: "desktop.window.focus",
      args: { windowId: "w1" },
      target: "window:w1",
      approval: true,
      method: "focusWindow",
      expected: { focused: true },
    },
    {
      op: "desktop.window.switch",
      args: { windowId: "w1" },
      target: "window:w1",
      approval: true,
      method: "switchWindow",
      expected: { switched: true },
    },
    {
      op: "desktop.window.open",
      args: { app: "code" },
      target: "app:code",
      approval: true,
      method: "openWindow",
      expected: { opened: true },
    },
    {
      op: "desktop.app.open",
      args: { app: "code", args: ["--new"] },
      target: "app:code",
      approval: true,
      method: "openApp",
      expected: { launched: true },
    },
    {
      op: "desktop.screen.observe",
      args: { maxChars: 20 },
      target: "screen",
      approval: true,
      method: "observeScreen",
      expected: { text: "screen text", untrusted: true, truncated: false },
    },
    {
      op: "desktop.input.batch",
      args: { actions: [{ type: "key", key: "a" }] },
      target: "desktop",
      approval: true,
      method: "inputBatch",
      expected: { sent: true },
    },
  ];

  for (const entry of cases) {
    it(`routes ${entry.op} to ${String(entry.method)} without fallback calls`, async () => {
      const runner = createRecordingRunner();
      const snapshots = entry.approval
        ? {
            "approved-1": approvedDesktopSnapshot({
              op: entry.op,
              args: entry.args,
              target: entry.target,
            }),
          }
        : {};
      const { control, dispose } = registerHandler({ runner, snapshots });
      try {
        const handler = desktopHandler(control, entry.op);
        const result = await handler(entry.args, {
          principal: "requester",
          ...(entry.approval ? { approvalId: "approved-1" } : {}),
        });
        expect(result).toEqual(entry.expected);
        expectOnlyRunnerMethod(runner, entry.method);
        if (entry.method !== "observeScreen") {
          expect(runner.observeScreen).not.toHaveBeenCalled();
        }
        if (entry.method !== "inputBatch") {
          expect(runner.inputBatch).not.toHaveBeenCalled();
        }
      } finally {
        dispose();
      }
    });
  }

  it("tags screen observations as untrusted and truncates to maxChars", async () => {
    const runner = createRecordingRunner({
      observation: { text: "abcdefghij", source: "ocr" },
    });
    const args = { maxChars: 5 };
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.screen.observe",
          args,
          target: "screen",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.screen.observe");
      const result = (await handler(args, {
        principal: "requester",
        approvalId: "approved-1",
      })) as Record<string, any>;
      expect(result).toEqual({
        text: "abcde",
        untrusted: true,
        truncated: true,
        source: "ocr",
      });
      expect(runner.observeScreen).toHaveBeenCalledTimes(1);
      expect(runner.observeScreen).toHaveBeenCalledWith(
        { maxChars: 5 },
        expect.objectContaining({ target: "screen", expectedRev: 0 })
      );
      expect(runner.inputBatch).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("normalizes string observations and propagates a runner truncation flag", async () => {
    for (const [observation, maxChars, expected] of [
      ["abcdefghij", 3, { text: "abc", truncated: true }],
      [{ text: "short", truncated: true }, 100, { text: "short", truncated: true }],
    ] as Array<[unknown, number, { text: string; truncated: boolean }]>) {
      const runner = createRecordingRunner({ observation });
      const args = { maxChars };
      const { control, dispose } = registerHandler({
        runner,
        snapshots: {
          "approved-1": approvedDesktopSnapshot({
            op: "desktop.screen.observe",
            args,
            target: "screen",
          }),
        },
      });
      try {
        const handler = desktopHandler(control, "desktop.screen.observe");
        const result = (await handler(args, {
          principal: "requester",
          approvalId: "approved-1",
        })) as Record<string, any>;
        expect(result).toEqual({ ...expected, untrusted: true });
        expect(runner.inputBatch).not.toHaveBeenCalled();
      } finally {
        dispose();
      }
    }
  });

  it("derives the target from op and args and ignores a caller-supplied target", async () => {
    const runner = createRecordingRunner();
    const args = { windowId: "w1" };
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args,
          target: "window:w1",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      await expect(
        handler(args, {
          principal: "requester",
          approvalId: "approved-1",
          target: "window:evil",
        })
      ).resolves.toEqual({ focused: true });
      expect(runner.inspectTarget).toHaveBeenCalledWith(
        "window:w1",
        expect.objectContaining({ target: "window:w1" })
      );
      expect(runner.focusWindow).toHaveBeenCalledWith(
        { windowId: "w1" },
        expect.objectContaining({ target: "window:w1" })
      );
    } finally {
      dispose();
    }
  });

  it("redacts provider secrets from runner error messages", async () => {
    const runner = createRecordingRunner();
    runner.focusWindow.mockRejectedValueOnce(
      new Error(
        "provider failed sk-abcdefghi123 AQ.Ab8RN6_abc-def Authorization: Bearer token-123"
      )
    );
    const args = { windowId: "w1" };
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args,
          target: "window:w1",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const failure = await captureRejection(() =>
        handler(args, { principal: "requester", approvalId: "approved-1" })
      );
      expect(failure.controlCode).toBe("INTERNAL");
      expect(failure.message).toContain("[redacted]");
      expect(failure.message).not.toMatch(
        /sk-abcdefghi123|AQ\.Ab8RN6_abc-def|token-123/
      );
    } finally {
      dispose();
    }
  });

  it("wraps runner failures as control errors", async () => {
    const runner = createRecordingRunner();
    runner.focusWindow.mockRejectedValueOnce(new Error("window vanished"));
    const args = { windowId: "w1" };
    const { control, dispose } = registerHandler({
      runner,
      snapshots: {
        "approved-1": approvedDesktopSnapshot({
          op: "desktop.window.focus",
          args,
          target: "window:w1",
        }),
      },
    });
    try {
      const handler = desktopHandler(control, "desktop.window.focus");
      const failure = await captureRejection(() =>
        handler(args, { principal: "requester", approvalId: "approved-1" })
      );
      expect(failure.controlCode).toBe("INTERNAL");
      expect(failure.message).toContain("window vanished");
      expect(failure.cause).toBeInstanceOf(Error);
    } finally {
      dispose();
    }
  });

  it("validates op args before calling the runner", async () => {
    const runner = createRecordingRunner();
    const snapshots = {
      "approved-1": approvedDesktopSnapshot({
        op: "desktop.input.batch",
        args: { actions: [] },
        target: "desktop",
      }),
    };
    const { control, dispose } = registerHandler({ runner, snapshots });
    try {
      const handler = desktopHandler(control, "desktop.input.batch");
      const failure = await captureRejection(() =>
        handler(
          { actions: [] },
          { principal: "requester", approvalId: "approved-1" }
        )
      );
      expect(failure.controlCode).toBe("VALIDATION");
      expect(runner.inputBatch).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});
