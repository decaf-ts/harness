import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { ControlController } from "../../src/backend/http/ControlController.js";
import { ControlExecuteTool } from "../../src/backend/tools/control.tools.js";
import {
  allowAllPolicy,
  captureRejection,
  createControl,
  createHostSettings,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

function createProtectedSettingsHarness(
  initial: Record<string, unknown> = {}
) {
  const settings = createHostSettings({
    sessionPermission: "server",
    commandEnvFilter: [],
    startWithComputer: false,
    closeToTray: false,
    hostControl: false,
    approvalMode: "host",
    securityMode: "strict",
    permissionPreset: "default",
    ...initial,
  });
  const host = stubHostServices(settings.values);
  const harness = createControl();
  harness.control.replacePolicy(allowAllPolicy());
  return {
    control: harness.control,
    settings,
    dispose(): void {
      harness.dispose();
      host.restore();
    },
  };
}

const PROTECTED_KEYS = [
  "general.sessionPermission",
  "general.commandEnvFilter",
  "general.startWithComputer",
  "general.closeToTray",
  "general.hostControl",
  "general.approvalMode",
  "general.securityMode",
  "general.permissionPreset",
];

describe("SAA-6409 control settings protections", () => {
  it("rejects sessionPermission and commandEnvFilter writes with PROTECTED_SETTING without saving", async () => {
    const h = createProtectedSettingsHarness();
    try {
      const writes: Array<[string, unknown]> = [
        ["general.sessionPermission", "full"],
        ["general.sessionPermission", "auto"],
        ["general.commandEnvFilter", []],
        ["general.commandEnvFilter", ["PATH=/tmp"]],
      ];
      for (const [key, value] of writes) {
        const error = await captureRejection(() =>
          executeControl(h.control, {
            surface: "settings",
            op: "settings.set",
            args: { key, value },
          })
        );
        expect(error.controlCode).toBe("POLICY_DENIED");
        expect(error.details?.reasonCode).toBe("PROTECTED_SETTING");
        expect(h.settings.general.service.save).not.toHaveBeenCalled();
      }
    } finally {
      h.dispose();
    }
  });

  it("rejects wider protected setting classes and never saves", async () => {
    const h = createProtectedSettingsHarness();
    try {
      for (const key of [
        "general.startWithComputer",
        "general.closeToTray",
        "general.hostControl",
        "general.approvalMode",
        "general.securityMode",
        "general.permissionPreset",
      ]) {
        const error = await captureRejection(() =>
          executeControl(h.control, {
            surface: "settings",
            op: "settings.set",
            args: { key, value: "tampered" },
          })
        );
        expect(error.controlCode).toBe("POLICY_DENIED");
        expect(error.details?.reasonCode).toBe("PROTECTED_SETTING");
      }
      expect(h.settings.general.service.save).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });

  it("rejects protected settings.set through the control_execute tool path without saving", async () => {
    const settings = createHostSettings({
      sessionPermission: "server",
      commandEnvFilter: [],
    });
    const harness = createControl();
    harness.control.replacePolicy(allowAllPolicy());
    const host = stubHostServices({
      "harness-control": harness.control,
      ...settings.values,
    });
    try {
      const tool = new ControlExecuteTool();
      for (const [key, value] of [
        ["general.sessionPermission", "full"],
        ["general.sessionPermission", "auto"],
        ["general.commandEnvFilter", []],
        ["general.commandEnvFilter", ["PATH=/tmp"]],
      ] as const) {
        const output = await tool.execute(
          {
            surface: "settings",
            op: "settings.set",
            args: { key, value },
          },
          { sessionId: "session-1" }
        );
        expect(output.isError).toBe(true);
        expect(output.error?.code).toBe("POLICY_DENIED");
        const content = JSON.parse(output.content) as Record<string, any>;
        expect(content.details?.reasonCode).toBe("PROTECTED_SETTING");
      }
      expect(settings.general.service.save).not.toHaveBeenCalled();
    } finally {
      host.restore();
      harness.dispose();
    }
  });

  it("describes protected settings as non-writable with no full sessionPermission value", async () => {
    const h = createProtectedSettingsHarness();
    try {
      const described = await queryControl(h.control, {
        surface: "settings",
        query: "settings.describe",
        args: { prefix: "general" },
      });
      expect(described.ok).toBe(true);
      const items = described.result.items as Array<Record<string, any>>;
      const byKey = Object.fromEntries(items.map((item) => [item.key, item]));
      for (const key of PROTECTED_KEYS) {
        expect(byKey[key], key).toMatchObject({
          key,
          protected: true,
          controlWritable: false,
        });
      }
      const sessionPermission = byKey["general.sessionPermission"];
      expect(sessionPermission).toMatchObject({
        protected: true,
        controlWritable: false,
      });
      if (Array.isArray(sessionPermission.values)) {
        expect(sessionPermission.values).not.toContain("full");
        expect(sessionPermission.values).not.toContain("auto");
      }
    } finally {
      h.dispose();
    }
  });

  it("voice resolution returns null and audits PROTECTED_SETTING for protected settings", async () => {
    const h = createProtectedSettingsHarness();
    try {
      for (const utterance of [
        "set sessionPermission to full",
        "change setting commandEnvFilter to empty",
      ]) {
        const resolved = h.control.voiceResolve(
          { utterance },
          { principal: "local" }
        );
        expect(resolved).toBeNull();
      }
      const denials = h.control
        .auditTail(20)
        .filter(
          (entry) =>
            entry.channel === "voice" &&
            entry.decision === "deny" &&
            entry.reasonCode === "PROTECTED_SETTING"
        );
      expect(denials.length).toBeGreaterThanOrEqual(2);
      for (const entry of denials) {
        expect(entry.surface).toBe("settings");
        expect(entry.op).toBe("settings.set");
      }

      for (const [key, value] of [
        ["general.sessionPermission", "full"],
        ["general.commandEnvFilter", []],
      ] as const) {
        const error = await captureRejection(() =>
          executeControl(
            h.control,
            {
              surface: "settings",
              op: "settings.set",
              args: { key, value },
            },
            { channel: "voice" }
          )
        );
        expect(error.controlCode).toBe("POLICY_DENIED");
        expect(error.details?.reasonCode).toBe("PROTECTED_SETTING");
      }
      expect(h.settings.general.service.save).not.toHaveBeenCalled();

      const benignVoice = h.control.voiceResolve(
        { utterance: "set workDetail to detailed" },
        { principal: "local" }
      );
      expect(benignVoice).toMatchObject({
        surface: "settings",
        op: "settings.set",
        channel: "voice",
      });
      const benign = await executeControl(h.control, {
        surface: "settings",
        op: "settings.set",
        args: { key: "general.workDetail", value: "detailed" },
      });
      expect(benign.ok).toBe(true);
      expect(benign.result.value).toBe("detailed");
      expect(h.settings.general.service.save).toHaveBeenCalledWith({
        workDetail: "detailed",
      });
    } finally {
      h.dispose();
    }
  });

  it("rejects protected settings through the direct /control/v1/execute controller route", async () => {
    const settings = createHostSettings({
      sessionPermission: "server",
      commandEnvFilter: [],
    });
    const harness = createControl();
    harness.control.replacePolicy(allowAllPolicy());
    const host = stubHostServices({
      "harness-control": harness.control,
      ...settings.values,
    });
    try {
      const controller = new ControlController();
      for (const [key, value] of [
        ["general.sessionPermission", "full"],
        ["general.commandEnvFilter", []],
      ] as const) {
        const res = {
          statusCode: 0,
          body: undefined as Record<string, any> | undefined,
          status(code: number) {
            this.statusCode = code;
            return this;
          },
          json(payload: Record<string, any>) {
            this.body = payload;
            return this;
          },
        };
        await controller.execute(
          {
            v: "dcp-1",
            kind: "execute",
            surface: "settings",
            op: "settings.set",
            args: { key, value },
          },
          { headers: { authorization: "Bearer test-token" } },
          res
        );
        expect(res.statusCode).toBe(403);
        expect(res.body).toMatchObject({
          ok: false,
          error: {
            code: "POLICY_DENIED",
            details: { reasonCode: "PROTECTED_SETTING" },
          },
        });
      }
      expect(settings.general.service.save).not.toHaveBeenCalled();
    } finally {
      host.restore();
      harness.dispose();
    }
  });
});
