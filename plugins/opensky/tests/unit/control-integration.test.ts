import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { ControlError } from "@decaf-ts/integrations/control";
import {
  DESKTOP_OP_NAMES,
  OPENSKY_DEPENDS_ON,
  createDesktopSurfaceDescriptor,
  registerOpenSkySurface,
  type DesktopOpName,
} from "../../src/index.js";
import {
  RUNNER_METHODS,
  allowAllPolicy,
  captureRejection,
  createControlHarness,
  createRecordingRunner,
  desktopAllowPolicy,
  executeControl,
  runnerMethodFor,
  stubHostServices,
  type RecordingRunner,
} from "./support.js";

const VALID_ARGS: Record<DesktopOpName, Record<string, unknown>> = {
  "desktop.window.list": {},
  "desktop.window.focus": { windowId: "w1" },
  "desktop.window.switch": { windowId: "w1" },
  "desktop.window.open": { app: "code" },
  "desktop.app.open": { app: "code" },
  "desktop.screen.observe": { maxChars: 20 },
  "desktop.input.batch": { actions: [{ type: "key", key: "a" }] },
};

function stubAppServices() {
  return stubHostServices({
    "harness-cost": {
      groups: vi.fn(async () => []),
      saved: vi.fn(async () => []),
    },
    "harness-projects": { list: vi.fn(async () => []) },
  });
}

async function expectAppControlWorks(
  control: ReturnType<typeof createControlHarness>["control"]
): Promise<void> {
  const health = await executeControl(control, {
    surface: "system",
    op: "system.health",
    args: {},
  });
  expect(health.ok).toBe(true);
  expect(health.result.ok).toBe(true);

  const costs = await executeControl(control, {
    surface: "usage",
    op: "usage.cost.summary",
    args: {},
  });
  expect(costs.ok).toBe(true);
  expect(costs.result.total).toBe(0);
}

describe("OpenSky registration on a real ControlService", () => {
  it("keeps app surfaces working and disposes only the desktop surface", async () => {
    const host = stubAppServices();
    const harness = createControlHarness({ environment: {} });
    const control = harness.control;
    const runner = createRecordingRunner();
    let dispose: (() => void) | undefined;
    try {
      const before = control.listSurfaces();
      expect(before).toEqual(
        expect.arrayContaining(["system", "usage", "settings", "workflow"])
      );
      expect(before).not.toContain("desktop");
      await expectAppControlWorks(control);

      dispose = registerOpenSkySurface(control, {
        deployment: "local",
        environment: {},
        runner,
        recheckTarget: async () => true,
      });
      const withDesktop = control.listSurfaces();
      expect(withDesktop).toContain("desktop");
      for (const surface of before) {
        expect(withDesktop).toContain(surface);
      }
      await expectAppControlWorks(control);

      for (const op of DESKTOP_OP_NAMES) {
        expect(control.isOpAllowed("desktop", op, "op"), op).toBe(false);
        expect(control.needsApproval("desktop", op, "op"), op).toBe(false);
      }

      dispose();
      dispose = undefined;
      const after = control.listSurfaces();
      expect(after).not.toContain("desktop");
      for (const surface of before) {
        expect(after).toContain(surface);
      }
      await expectAppControlWorks(control);
      for (const method of RUNNER_METHODS) {
        expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
      }
    } finally {
      dispose?.();
      harness.dispose();
      host.restore();
    }
  });

  it("keeps app control working when opensky is never registered", async () => {
    const host = stubAppServices();
    const harness = createControlHarness({ environment: {} });
    try {
      expect(harness.control.listSurfaces()).not.toContain("desktop");
      await expectAppControlWorks(harness.control);
      expect(harness.control.isOpAllowed("desktop", "desktop.window.list", "op")).toBe(
        false
      );
    } finally {
      harness.dispose();
      host.restore();
    }
  });

  it("fails closed before invoking the runner on a headless control service", async () => {
    const host = stubAppServices();
    const harness = createControlHarness({ environment: {} });
    const runner = createRecordingRunner();
    let dispose: (() => void) | undefined;
    try {
      dispose = registerOpenSkySurface(harness.control, {
        deployment: "local",
        environment: {},
        runner,
        recheckTarget: async () => true,
      });
      const failure = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "desktop",
          op: "desktop.window.list",
          args: {},
        })
      );
      expect(failure).toBeInstanceOf(ControlError);
      expect(["POLICY_DENIED", "DESKTOP_SESSION_REQUIRED"]).toContain(
        failure.controlCode
      );
      for (const method of RUNNER_METHODS) {
        expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
      }
    } finally {
      dispose?.();
      harness.dispose();
      host.restore();
    }
  });
});

describe("OpenSky desktop ops through real ControlService policy", () => {
  function createPolicyProbe(runner: RecordingRunner) {
    const harness = createControlHarness({ environment: {} });
    const descriptor = createDesktopSurfaceDescriptor() as any;
    descriptor.id = "desktop-probe";
    descriptor.localDeploymentOnly = false;
    descriptor.requiresDesktopSession = false;
    const handlers: Record<string, any> = {};
    for (const op of DESKTOP_OP_NAMES) {
      handlers[op] = vi.fn(async (args: Record<string, unknown>, context: any) => {
        const method = runnerMethodFor(op);
        return (runner as any)[method](args, context);
      });
    }
    const dispose = harness.control.registerSurface(descriptor, {
      ops: handlers,
      events: {
        "window.changed": (payload: unknown) => payload,
        "approval.requested": (payload: unknown) => payload,
      },
    });
    return { harness, handlers, dispose };
  }

  it("default-denies every desktop op with POLICY_DENIED and never calls a handler or runner", async () => {
    const runner = createRecordingRunner();
    const probe = createPolicyProbe(runner);
    try {
      for (const op of DESKTOP_OP_NAMES) {
        expect(probe.harness.control.isOpAllowed("desktop-probe", op, "op"), op).toBe(
          false
        );
        const failure = await captureRejection(() =>
          executeControl(probe.harness.control, {
            surface: "desktop-probe",
            op,
            args: VALID_ARGS[op],
          })
        );
        expect(failure, op).toBeInstanceOf(ControlError);
        expect(failure.controlCode, op).toBe("POLICY_DENIED");
        expect(failure.details?.surface, op).toBe("desktop-probe");
        expect(probe.handlers[op], `${op} handler not called`).not.toHaveBeenCalled();
      }
      for (const method of RUNNER_METHODS) {
        expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
      }
    } finally {
      probe.dispose();
      probe.harness.dispose();
    }
  });

  it("allows os/desktop ops only when the active policy explicitly allows them", async () => {
    const runner = createRecordingRunner();
    const probe = createPolicyProbe(runner);
    try {
      probe.harness.control.replacePolicy(
        desktopAllowPolicy(["desktop.window.list"])
      );
      for (const op of DESKTOP_OP_NAMES) {
        expect(
          probe.harness.control.isOpAllowed("desktop-probe", op, "op"),
          `${op} allowed`
        ).toBe(op === "desktop.window.list");
      }

      const allowed = await executeControl(probe.harness.control, {
        surface: "desktop-probe",
        op: "desktop.window.list",
        args: {},
      });
      expect(allowed.ok).toBe(true);
      expect(probe.handlers["desktop.window.list"]).toHaveBeenCalledTimes(1);
      expect(runner.listWindows).toHaveBeenCalledTimes(1);

      const denied = await captureRejection(() =>
        executeControl(probe.harness.control, {
          surface: "desktop-probe",
          op: "desktop.window.focus",
          args: VALID_ARGS["desktop.window.focus"],
        })
      );
      expect(denied.controlCode).toBe("POLICY_DENIED");
      expect(probe.handlers["desktop.window.focus"]).not.toHaveBeenCalled();
      expect(runner.focusWindow).not.toHaveBeenCalled();
    } finally {
      probe.dispose();
      probe.harness.dispose();
    }
  });

  function desktopApprovalSnapshot(
    surface: string,
    op: string,
    args: Record<string, unknown>,
    overrides: Record<string, unknown> = {}
  ): Record<string, any> {
    return {
      status: "approved",
      request: {
        args: {
          surface,
          op,
          args,
          target: null,
          channel: "tool",
          principal: "tester",
          ...overrides,
        },
      },
      decision: { actor: "human-reviewer" },
    };
  }

  it("allows every desktop op when policy explicitly allows all of them and approval-gated ops carry a bound approval", async () => {
    const runner = createRecordingRunner();
    const probe = createPolicyProbe(runner);
    const snapshots: Record<string, Record<string, any>> = {};
    const host = stubHostServices({
      "harness-approval-broker": {
        get: vi.fn(async (id: string) => snapshots[id]),
      },
    });
    try {
      probe.harness.control.replacePolicy(allowAllPolicy());
      for (const op of DESKTOP_OP_NAMES) {
        expect(
          probe.harness.control.isOpAllowed("desktop-probe", op, "op"),
          `${op} allowed`
        ).toBe(true);
        const args = VALID_ARGS[op];
        const gated = probe.harness.control.needsApproval(
          "desktop-probe",
          op,
          "op"
        );
        const approvalId = `approval-${op}`;
        if (gated) {
          snapshots[approvalId] = desktopApprovalSnapshot(
            "desktop-probe",
            op,
            args
          );
        }
        const result = await executeControl(probe.harness.control, {
          surface: "desktop-probe",
          op,
          args,
          ...(gated ? { approvalId } : {}),
        });
        expect(result.ok, op).toBe(true);
        expect(probe.handlers[op], `${op} handler called`).toHaveBeenCalledTimes(
          1
        );
        expect(
          runner[runnerMethodFor(op) as keyof RecordingRunner],
          `${op} runner method called`
        ).toHaveBeenCalledTimes(1);
      }
    } finally {
      host.restore();
      probe.dispose();
      probe.harness.dispose();
    }
  });

  it("does not honor the removed approvalSatisfied bypass for approval-gated desktop ops", async () => {
    const runner = createRecordingRunner();
    const probe = createPolicyProbe(runner);
    const host = stubHostServices({
      "harness-approval-broker": {
        get: vi.fn(async () => ({
          status: "approved",
          request: { args: {} },
          decision: { actor: "human-reviewer" },
        })),
      },
    });
    try {
      probe.harness.control.replacePolicy(allowAllPolicy());
      let gated = 0;
      for (const op of DESKTOP_OP_NAMES) {
        if (!probe.harness.control.needsApproval("desktop-probe", op, "op")) {
          continue;
        }
        gated += 1;
        const failure = await captureRejection(() =>
          executeControl(
            probe.harness.control,
            {
              surface: "desktop-probe",
              op,
              args: VALID_ARGS[op],
            },
            { approvalSatisfied: true }
          )
        );
        expect(failure.controlCode, op).toBe("APPROVAL_REQUIRED");
        expect(probe.handlers[op], `${op} handler not called`).not.toHaveBeenCalled();
      }
      expect(gated).toBeGreaterThan(0);
      for (const method of RUNNER_METHODS) {
        expect(runner[method], `${method} not called`).not.toHaveBeenCalled();
      }
    } finally {
      host.restore();
      probe.dispose();
      probe.harness.dispose();
    }
  });

  it("enforces single-use consume for desktop approvals", async () => {
    const runner = createRecordingRunner();
    const probe = createPolicyProbe(runner);
    const snapshots: Record<string, Record<string, any>> = {};
    const host = stubHostServices({
      "harness-approval-broker": {
        get: vi.fn(async (id: string) => snapshots[id]),
      },
    });
    try {
      probe.harness.control.replacePolicy(allowAllPolicy());
      const op = "desktop.window.focus";
      const args = VALID_ARGS[op];
      snapshots.replay = desktopApprovalSnapshot("desktop-probe", op, args);
      const first = await executeControl(probe.harness.control, {
        surface: "desktop-probe",
        op,
        args,
        approvalId: "replay",
      });
      expect(first.ok).toBe(true);
      const replay = await captureRejection(() =>
        executeControl(probe.harness.control, {
          surface: "desktop-probe",
          op,
          args,
          approvalId: "replay",
        })
      );
      expect(replay.controlCode).toBe("APPROVAL_DENIED");
      expect(replay.details?.singleUse).toBe(true);
      expect(probe.handlers[op]).toHaveBeenCalledTimes(1);
      expect(runner.focusWindow).toHaveBeenCalledTimes(1);
    } finally {
      host.restore();
      probe.dispose();
      probe.harness.dispose();
    }
  });

  it("keeps the opensky manifest dependency independent from control", () => {
    expect(OPENSKY_DEPENDS_ON).toEqual({ control: "^1.0.1-0" });
  });
});
