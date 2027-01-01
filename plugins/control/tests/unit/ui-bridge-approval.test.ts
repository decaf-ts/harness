import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { ControlUiBridgeService } from "../../../core/src/backend/services/ControlUiBridgeService.js";
import {
  allowAllPolicy,
  approvalBinding,
  captureRejection,
  createControl,
  executeControl,
  stubHostServices,
} from "./support.js";

const UI_WRITE_OPS = [
  "ui.form.fill",
  "ui.form.submit",
  "ui.action.trigger",
] as const;

const OP_ARGS: Record<(typeof UI_WRITE_OPS)[number], Record<string, unknown>> = {
  "ui.form.fill": {
    form: "settings.form:1",
    values: { title: "safe" },
  },
  "ui.form.submit": {
    form: "settings.form:1",
    values: { title: "safe" },
  },
  "ui.action.trigger": {
    action: "settings.save",
    args: { id: "p1" },
  },
};

const PROTECTED_PAYLOADS: Array<{
  label: string;
  op: (typeof UI_WRITE_OPS)[number];
  args: Record<string, unknown>;
  key: string;
}> = [
  {
    label: "fill sessionPermission",
    op: "ui.form.fill",
    args: {
      form: "settings.form:1",
      values: { title: "x", sessionPermission: "full" },
    },
    key: "sessionPermission",
  },
  {
    label: "fill commandEnvFilter",
    op: "ui.form.fill",
    args: { form: "settings.form:1", values: { commandEnvFilter: [] } },
    key: "commandEnvFilter",
  },
  {
    label: "fill camelCase host-control flags",
    op: "ui.form.fill",
    args: {
      form: "settings.form:1",
      values: {
        startWithComputer: true,
        closeToTray: true,
        hostControl: true,
        hostControlFlags: { computer: true },
        videoAcceleration: true,
      },
    },
    key: "startWithComputer",
  },
  {
    label: "submit sessionPermission",
    op: "ui.form.submit",
    args: {
      form: "settings.form:1",
      values: { sessionPermission: "full" },
    },
    key: "sessionPermission",
  },
  {
    label: "submit commandEnvFilter",
    op: "ui.form.submit",
    args: { form: "settings.form:1", values: { commandEnvFilter: [] } },
    key: "commandEnvFilter",
  },
  {
    label: "submit nested protected payload",
    op: "ui.form.submit",
    args: {
      form: "settings.form:1",
      values: { general: { approvalMode: "auto" } },
    },
    key: "approvalMode",
  },
  {
    label: "submit protected form target",
    op: "ui.form.submit",
    args: { form: "sessionPermission", values: { title: "x" } },
    key: "sessionPermission",
  },
  {
    label: "action protected args",
    op: "ui.action.trigger",
    args: {
      action: "settings.save",
      args: { hostControl: true, commandEnvFilter: [] },
    },
    key: "hostControl",
  },
  {
    label: "action protected target",
    op: "ui.action.trigger",
    args: { action: "commandEnvFilter", args: { safe: true } },
    key: "commandEnvFilter",
  },
  {
    label: "action nested camelCase protected args",
    op: "ui.action.trigger",
    args: {
      action: "settings.save",
      args: { general: { startWithComputer: true } },
    },
    key: "startWithComputer",
  },
];

function createUiBridgeHarness() {
  const harness = createControl();
  harness.control.replacePolicy(allowAllPolicy());
  const bridge = new ControlUiBridgeService();
  const requests: Array<Record<string, any>> = [];
  const detach = bridge.attach("ui-test", (request) => {
    requests.push(request as unknown as Record<string, any>);
    bridge.resolveResult({
      clientId: "ui-test",
      id: request.id,
      ok: true,
      result: { op: request.op, args: request.args },
    });
  });
  const snapshots: Record<string, Record<string, any>> = {};
  const host = stubHostServices({
    "harness-approval-broker": {
      get: vi.fn(async (id: string) => snapshots[id]),
    },
  });
  let sequence = 0;
  const approve = (
    surface: string,
    op: string,
    args: Record<string, unknown>,
    overrides: Record<string, unknown> = {},
    actor = "human-reviewer"
  ): string => {
    const id = `ui-approval-${++sequence}`;
    snapshots[id] = {
      status: "approved",
      request: {
        binding: approvalBinding({
          surface,
          op,
          args,
          target: null,
          channel: "tool",
          principal: "tester",
          ...overrides,
        }),
      },
      decision: { actor },
    };
    return id;
  };
  return {
    control: harness.control,
    bridge,
    requests,
    snapshots,
    approve,
    dispose(): void {
      detach();
      bridge.detachControl();
      host.restore();
      harness.dispose();
    },
  };
}

describe("SAA-6417 UI bridge write operations require bound host approval", () => {
  it("declares ui.form.fill, ui.form.submit and ui.action.trigger as guarded approval ops", async () => {
    const h = createUiBridgeHarness();
    try {
      const described = await h.control.describe(
        { surface: "ui", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      const ui = (described.result as Record<string, any>).surfaces.find(
        (entry: Record<string, any>) => entry.id === "ui"
      );
      expect(ui).toBeDefined();
      for (const op of UI_WRITE_OPS) {
        expect(h.control.isOpAllowed("ui", op, "op"), op).toBe(true);
        expect(h.control.needsApproval("ui", op, "op"), op).toBe(true);
        expect(ui.ops[op], op).toMatchObject({
          risk: "guarded",
          tier: "admin",
          requiresApproval: true,
        });
      }
    } finally {
      h.dispose();
    }
  });

  it("rejects unapproved UI form and action calls before reaching the attached UI", async () => {
    const h = createUiBridgeHarness();
    try {
      for (const op of UI_WRITE_OPS) {
        const args = OP_ARGS[op];
        const error = await captureRejection(() =>
          executeControl(h.control, { surface: "ui", op, args })
        );
        expect(error.controlCode, op).toBe("APPROVAL_REQUIRED");
        expect(error.details, op).toMatchObject({
          approvalRequired: true,
          surface: "ui",
          op,
          risk: "guarded",
          tier: "admin",
          approvalSurface: "host",
        });

        const bypass = await captureRejection(() =>
          executeControl(
            h.control,
            { surface: "ui", op, args },
            { approvalSatisfied: true }
          )
        );
        expect(bypass.controlCode, `${op} approvalSatisfied`).toBe(
          "APPROVAL_REQUIRED"
        );
      }
      expect(h.requests).toHaveLength(0);
    } finally {
      h.dispose();
    }
  });

  it("reaches the attached UI only with a bound approved request and enforces replay denial", async () => {
    const h = createUiBridgeHarness();
    try {
      for (const op of UI_WRITE_OPS) {
        const args = OP_ARGS[op];
        const approvalId = h.approve("ui", op, args);
        const result = await executeControl(h.control, {
          surface: "ui",
          op,
          args,
          approvalId,
        });
        expect(result.ok, op).toBe(true);
        expect(result.result, op).toEqual({ op, args });
        expect(h.requests.filter((request) => request.op === op)).toHaveLength(1);

        const replay = await captureRejection(() =>
          executeControl(h.control, {
            surface: "ui",
            op,
            args,
            approvalId,
          })
        );
        expect(replay.controlCode, `${op} replay`).toBe("APPROVAL_DENIED");
        expect(replay.details?.singleUse, `${op} replay singleUse`).toBe(true);
      }
      expect(h.requests).toHaveLength(UI_WRITE_OPS.length);
    } finally {
      h.dispose();
    }
  });

  it("denies mismatched args, target, channel, principal and self-approval for UI write ops", async () => {
    const h = createUiBridgeHarness();
    try {
      for (const op of UI_WRITE_OPS) {
        const args = OP_ARGS[op];
        const otherArgs =
          op === "ui.action.trigger"
            ? { action: "settings.save", args: { id: "p2" } }
            : { form: "settings.form:1", values: { title: "other" } };
        const cases: Array<[string, string]> = [
          ["args", h.approve("ui", op, otherArgs)],
          ["target", h.approve("ui", op, args, { target: "t-1" })],
          ["channel", h.approve("ui", op, args, { channel: "voice" })],
          ["principal", h.approve("ui", op, args, { principal: "other-user" })],
          ["self-approval", h.approve("ui", op, args, {}, "tester")],
        ];
        for (const [label, approvalId] of cases) {
          const error = await captureRejection(() =>
            executeControl(h.control, { surface: "ui", op, args, approvalId })
          );
          expect(error.controlCode, `${op} ${label}`).toBe("APPROVAL_DENIED");
        }
      }
      expect(h.requests).toHaveLength(0);
    } finally {
      h.dispose();
    }
  });

  it("never writes protected settings through approved ui.form.fill, ui.form.submit or ui.action.trigger", async () => {
    const h = createUiBridgeHarness();
    try {
      for (const entry of PROTECTED_PAYLOADS) {
        const approvalId = h.approve("ui", entry.op, entry.args);
        const error = await captureRejection(() =>
          executeControl(h.control, {
            surface: "ui",
            op: entry.op,
            args: entry.args,
            approvalId,
          })
        );
        expect(error.controlCode, entry.label).toBe("POLICY_DENIED");
        expect(error.details?.reasonCode, entry.label).toBe("PROTECTED_SETTING");
        expect(error.details?.op, entry.label).toBe(entry.op);
      }
      expect(h.requests).toHaveLength(0);
    } finally {
      h.dispose();
    }
  });
});
