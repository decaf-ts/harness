import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  DCP_VERSION,
  createDefaultPolicy,
  type ControlAvailabilityContext,
  type ControlPolicy,
} from "@decaf-ts/integrations/control";
import { ControlService } from "../../src/backend/services/ControlService.js";
import { registerBuiltinProviders } from "../../src/backend/providers/index.js";
import {
  approvalBinding,
  approvalBroker,
  approvedSnapshot,
  captureRejection,
  createControl,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

const DESKTOP_OPEN = "desktop.open";
const DESKTOP_LAUNCH = "desktop.launch";
const DESKTOP_STATUS = "desktop.status";

function desktopSurfaceDescriptor() {
  return {
    id: "desktop",
    title: "Desktop",
    version: 1,
    tier: "workflow",
    localDeploymentOnly: true,
    requiresDesktopSession: true,
    ops: {
      [DESKTOP_OPEN]: {
        kind: "execute",
        risk: "write",
        tier: "workflow",
        version: 1,
        summary: "Open a desktop item",
        args: {
          type: "object",
          properties: { target: { type: "string" } },
          additionalProperties: false,
        },
      },
      [DESKTOP_LAUNCH]: {
        kind: "execute",
        risk: "guarded",
        tier: "workflow",
        version: 1,
        summary: "Launch a guarded desktop action",
        args: { type: "object", properties: {}, additionalProperties: false },
        requiresApproval: true,
      },
    },
    queries: {
      [DESKTOP_STATUS]: {
        version: 1,
        summary: "Desktop status",
        risk: "read",
        tier: "workflow",
        args: { type: "object", properties: {}, additionalProperties: false },
      },
    },
  };
}

function defaultDenyPolicy(): ControlPolicy {
  return createDefaultPolicy({
    policyRev: "pv_test_desktop_default_deny",
    allow: [],
    commandAllow: [],
    voiceAllow: [],
  });
}

function desktopAllowPolicy(): ControlPolicy {
  const allow = [DESKTOP_OPEN, DESKTOP_LAUNCH, DESKTOP_STATUS];
  return {
    policyRev: "pv_test_desktop_allow",
    defaultProfile: "test",
    profiles: [
      {
        id: "test",
        mode: "allowlist",
        allow,
        deny: [],
        channels: {
          tool: { allow, deny: [] },
          command: { allow, deny: [] },
          voice: { allow, deny: [] },
        },
      },
    ],
  };
}

function createDesktopControl(
  options: {
    environment?: Record<string, string | undefined>;
    availability?:
      | ControlAvailabilityContext
      | (() => ControlAvailabilityContext);
    policy?: ControlPolicy;
  } = {}
) {
  const control = new ControlService();
  control.configure({
    environment: options.environment ?? {},
    config: options.policy ? { policy: options.policy } : {},
    ...(options.availability !== undefined
      ? { availability: options.availability }
      : {}),
    context: undefined,
  });
  const disposeProviders = registerBuiltinProviders(control);
  const handlers = {
    open: vi.fn(async (args: Record<string, unknown>) => ({
      opened: args.target ?? "main",
    })),
    launch: vi.fn(async () => ({ launched: true })),
    status: vi.fn(async () => ({ active: true })),
  };
  const disposeSurface = control.registerSurface(
    desktopSurfaceDescriptor() as any,
    {
      ops: {
        [DESKTOP_OPEN]: handlers.open,
        [DESKTOP_LAUNCH]: handlers.launch,
      },
      queries: {
        [DESKTOP_STATUS]: handlers.status,
      },
    }
  );
  let disposed = false;
  return {
    control,
    handlers,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      disposeSurface();
      disposeProviders();
      control.deactivate();
    },
  };
}

function batchControl(
  control: ControlService,
  steps: Array<Record<string, unknown>>
): Promise<Record<string, any>> {
  return control.batch(
    { v: DCP_VERSION, kind: "batch", steps },
    { principal: "tester", channel: "tool" }
  ) as Promise<Record<string, any>>;
}

describe("ControlService desktop surface availability seam", () => {
  it("fails closed as LOCAL_DEPLOYMENT_REQUIRED for non-local deployment from environment or configure availability", async () => {
    const fromEnvironment = createDesktopControl({
      environment: {
        HARNESS__CONTROL__DEPLOYMENT: "ci",
        DECAF_HARNESS_DESKTOP: "1",
      },
      policy: desktopAllowPolicy(),
    });
    try {
      const execError = await captureRejection(() =>
        executeControl(fromEnvironment.control, {
          surface: "desktop",
          op: DESKTOP_OPEN,
          args: {},
        })
      );
      expect(execError.controlCode).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      const queryError = await captureRejection(() =>
        queryControl(fromEnvironment.control, {
          surface: "desktop",
          query: DESKTOP_STATUS,
          args: {},
        })
      );
      expect(queryError.controlCode).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      expect(fromEnvironment.handlers.open).not.toHaveBeenCalled();
      expect(fromEnvironment.handlers.status).not.toHaveBeenCalled();
    } finally {
      fromEnvironment.dispose();
    }

    const fromConfiguration = createDesktopControl({
      environment: { HARNESS__CONTROL__DEPLOYMENT: "local" },
      availability: { deployment: "ci", desktopSession: true },
      policy: desktopAllowPolicy(),
    });
    try {
      const execError = await captureRejection(() =>
        executeControl(fromConfiguration.control, {
          surface: "desktop",
          op: DESKTOP_OPEN,
          args: {},
        })
      );
      expect(execError.controlCode).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      const queryError = await captureRejection(() =>
        queryControl(fromConfiguration.control, {
          surface: "desktop",
          query: DESKTOP_STATUS,
          args: {},
        })
      );
      expect(queryError.controlCode).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      expect(fromConfiguration.handlers.open).not.toHaveBeenCalled();
      expect(fromConfiguration.handlers.status).not.toHaveBeenCalled();
    } finally {
      fromConfiguration.dispose();
    }
  });

  it("fails closed as DESKTOP_SESSION_REQUIRED on local deployment without a live desktop session", async () => {
    const missingSession = createDesktopControl({
      environment: {},
      policy: desktopAllowPolicy(),
    });
    try {
      const execError = await captureRejection(() =>
        executeControl(missingSession.control, {
          surface: "desktop",
          op: DESKTOP_OPEN,
          args: {},
        })
      );
      expect(execError.controlCode).toBe("DESKTOP_SESSION_REQUIRED");
      const queryError = await captureRejection(() =>
        queryControl(missingSession.control, {
          surface: "desktop",
          query: DESKTOP_STATUS,
          args: {},
        })
      );
      expect(queryError.controlCode).toBe("DESKTOP_SESSION_REQUIRED");
      expect(missingSession.handlers.open).not.toHaveBeenCalled();
      expect(missingSession.handlers.status).not.toHaveBeenCalled();
    } finally {
      missingSession.dispose();
    }

    const explicitFalse = createDesktopControl({
      environment: {
        HARNESS__CONTROL__DEPLOYMENT: "local",
        HARNESS__CONTROL__DESKTOP_SESSION: "false",
        DECAF_HARNESS_DESKTOP: "1",
      },
      policy: desktopAllowPolicy(),
    });
    try {
      const execError = await captureRejection(() =>
        executeControl(explicitFalse.control, {
          surface: "desktop",
          op: DESKTOP_OPEN,
          args: {},
        })
      );
      expect(execError.controlCode).toBe("DESKTOP_SESSION_REQUIRED");
      const queryError = await captureRejection(() =>
        queryControl(explicitFalse.control, {
          surface: "desktop",
          query: DESKTOP_STATUS,
          args: {},
        })
      );
      expect(queryError.controlCode).toBe("DESKTOP_SESSION_REQUIRED");
      expect(explicitFalse.handlers.open).not.toHaveBeenCalled();
      expect(explicitFalse.handlers.status).not.toHaveBeenCalled();
    } finally {
      explicitFalse.dispose();
    }
  });

  it("preserves default-deny policy for an available desktop surface", async () => {
    const harness = createDesktopControl({
      environment: { DECAF_HARNESS_DESKTOP: "1" },
    });
    try {
      expect(harness.control.availabilityContext()).toEqual({
        deployment: "local",
        desktopSession: true,
      });
      const execError = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "desktop",
          op: DESKTOP_OPEN,
          args: {},
        })
      );
      expect(execError.controlCode).toBe("POLICY_DENIED");
      const queryError = await captureRejection(() =>
        queryControl(harness.control, {
          surface: "desktop",
          query: DESKTOP_STATUS,
          args: {},
        })
      );
      expect(queryError.controlCode).toBe("POLICY_DENIED");
      expect(harness.handlers.open).not.toHaveBeenCalled();
      expect(harness.handlers.status).not.toHaveBeenCalled();
    } finally {
      harness.dispose();
    }

    const explicitDeny = createDesktopControl({
      availability: () => ({ deployment: "local", desktopSession: true }),
      policy: defaultDenyPolicy(),
    });
    try {
      const execError = await captureRejection(() =>
        executeControl(explicitDeny.control, {
          surface: "desktop",
          op: DESKTOP_OPEN,
          args: {},
        })
      );
      expect(execError.controlCode).toBe("POLICY_DENIED");
      const queryError = await captureRejection(() =>
        queryControl(explicitDeny.control, {
          surface: "desktop",
          query: DESKTOP_STATUS,
          args: {},
        })
      );
      expect(queryError.controlCode).toBe("POLICY_DENIED");
      expect(explicitDeny.handlers.open).not.toHaveBeenCalled();
      expect(explicitDeny.handlers.status).not.toHaveBeenCalled();
    } finally {
      explicitDeny.dispose();
    }
  });

  it("reaches handlers for an allowed desktop surface and still enforces the approval gate on guarded ops", async () => {
    const harness = createDesktopControl({
      availability: () => ({ deployment: "local", desktopSession: true }),
      policy: desktopAllowPolicy(),
    });
    try {
      const executed = await executeControl(harness.control, {
        surface: "desktop",
        op: DESKTOP_OPEN,
        args: { target: "canvas" },
      });
      expect(executed.ok).toBe(true);
      expect(executed.result).toEqual({ opened: "canvas" });
      expect(harness.handlers.open).toHaveBeenCalledTimes(1);

      const queried = await queryControl(harness.control, {
        surface: "desktop",
        query: DESKTOP_STATUS,
        args: {},
      });
      expect(queried.ok).toBe(true);
      expect(queried.result).toEqual({ active: true });
      expect(harness.handlers.status).toHaveBeenCalledTimes(1);

      const required = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "desktop",
          op: DESKTOP_LAUNCH,
          args: {},
        })
      );
      expect(required.controlCode).toBe("APPROVAL_REQUIRED");
      expect(required.details).toMatchObject({
        approvalRequired: true,
        approvalSurface: "host",
        surface: "desktop",
        op: DESKTOP_LAUNCH,
        risk: "guarded",
      });
      expect(harness.handlers.launch).not.toHaveBeenCalled();

      const host = stubHostServices({
        "harness-approval-broker": approvalBroker({
          "approved-desktop-ctx": approvedSnapshot(
            approvalBinding({
              surface: "desktop",
              op: DESKTOP_LAUNCH,
              args: {},
              target: null,
              channel: "tool",
              principal: "tester",
            })
          ),
        }),
      });
      try {
        const stillRequired = await captureRejection(() =>
          executeControl(
            harness.control,
            { surface: "desktop", op: DESKTOP_LAUNCH, args: {} },
            { approvalSatisfied: true }
          )
        );
        expect(stillRequired.controlCode).toBe("APPROVAL_REQUIRED");
        expect(harness.handlers.launch).not.toHaveBeenCalled();

        const satisfied = await executeControl(harness.control, {
          surface: "desktop",
          op: DESKTOP_LAUNCH,
          args: {},
          approvalId: "approved-desktop-ctx",
        });
        expect(satisfied.ok).toBe(true);
        expect(satisfied.result).toEqual({ launched: true });
        expect(harness.handlers.launch).toHaveBeenCalledTimes(1);
      } finally {
        host.restore();
      }
    } finally {
      harness.dispose();
    }
  });

  it("reaches a guarded desktop op through an approved host approval broker", async () => {
    const host = stubHostServices({
      "harness-approval-broker": approvalBroker({
        "approved-desktop-1": approvedSnapshot(
          approvalBinding({
            surface: "desktop",
            op: DESKTOP_LAUNCH,
            args: {},
            target: null,
            channel: "tool",
            principal: "tester",
          })
        ),
      }),
    });
    const harness = createDesktopControl({
      availability: { deployment: "local", desktopSession: true },
      policy: desktopAllowPolicy(),
    });
    try {
      const approved = await executeControl(harness.control, {
        surface: "desktop",
        op: DESKTOP_LAUNCH,
        args: {},
        approvalId: "approved-desktop-1",
      });
      expect(approved.ok).toBe(true);
      expect(approved.result).toEqual({ launched: true });
      expect(harness.handlers.launch).toHaveBeenCalledTimes(1);
    } finally {
      harness.dispose();
      host.restore();
    }
  });

  it("applies the same availability context to the batch path", async () => {
    const nonLocal = createDesktopControl({
      environment: {
        HARNESS__CONTROL__DEPLOYMENT: "ci",
        DECAF_HARNESS_DESKTOP: "1",
      },
      policy: desktopAllowPolicy(),
    });
    try {
      const response = await batchControl(nonLocal.control, [
        { surface: "desktop", op: DESKTOP_OPEN, args: {} },
      ]);
      expect(response.ok).toBe(false);
      expect(response.error?.code).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      expect(response.result?.error?.code).toBe("LOCAL_DEPLOYMENT_REQUIRED");
      expect(nonLocal.handlers.open).not.toHaveBeenCalled();
    } finally {
      nonLocal.dispose();
    }

    const missingSession = createDesktopControl({
      environment: {},
      policy: desktopAllowPolicy(),
    });
    try {
      const response = await batchControl(missingSession.control, [
        { surface: "desktop", query: DESKTOP_STATUS, args: {} },
      ]);
      expect(response.ok).toBe(false);
      expect(response.error?.code).toBe("DESKTOP_SESSION_REQUIRED");
      expect(response.result?.error?.code).toBe("DESKTOP_SESSION_REQUIRED");
      expect(missingSession.handlers.status).not.toHaveBeenCalled();
    } finally {
      missingSession.dispose();
    }

    const available = createDesktopControl({
      availability: () => ({ deployment: "local", desktopSession: true }),
      policy: desktopAllowPolicy(),
    });
    try {
      const response = await batchControl(available.control, [
        { surface: "desktop", op: DESKTOP_OPEN, args: {} },
        { surface: "desktop", query: DESKTOP_STATUS, args: {} },
      ]);
      expect(response.ok).toBe(true);
      expect(response.result.ok).toBe(true);
      expect(available.handlers.open).toHaveBeenCalledTimes(1);
      expect(available.handlers.status).toHaveBeenCalledTimes(1);
    } finally {
      available.dispose();
    }
  });

  it("keeps built-in system.health execute and query behavior unchanged", async () => {
    for (const environment of [
      {},
      { HARNESS__CONTROL__DEPLOYMENT: "ci" },
    ] as Array<Record<string, string>>) {
      const harness = createControl({ environment });
      try {
        const executed = await executeControl(harness.control, {
          surface: "system",
          op: "system.health",
          args: {},
        });
        expect(executed.ok).toBe(true);
        expect(executed.result.ok).toBe(true);

        const queried = await queryControl(harness.control, {
          surface: "system",
          query: "system.health",
          args: {},
        });
        expect(queried.ok).toBe(true);
        expect(queried.result.ok).toBe(true);
      } finally {
        harness.dispose();
      }
    }
  });
});
