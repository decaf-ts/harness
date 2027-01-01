import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  isProtectedSettingKey,
  type ControlPolicy,
} from "@decaf-ts/integrations/control";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry.js";
import { CommandRegistry } from "../../../../src/backend/plugins/commands/CommandRegistry.js";
import { registerControlCommands } from "../../src/backend/commands/index.js";
import {
  TestAssertionError,
  allowAllPolicy,
  captureRejection,
  createControl,
  createHostSettings,
  denyPolicy,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

function policyWithChannels(
  channels: ControlPolicy["profiles"][number]["channels"]
): ControlPolicy {
  return {
    policyRev: "pv_test_channels",
    defaultProfile: "test",
    profiles: [
      {
        id: "test",
        mode: "allowlist",
        allow: ["*"],
        deny: [],
        channels,
      },
    ],
  };
}

describe("control policy enforcement across tool, command and voice channels", () => {
  it("refuses a denied op by tool name, slash command and voice phrase without executing the handler", async () => {
    const cost = {
      groups: vi.fn(async () => [
        {
          projectId: "proj_1",
          model: "m1",
          totalCost: 1,
          calls: 1,
          inputTokens: 10,
          outputTokens: 5,
          currency: "USD",
        },
      ]),
      saved: vi.fn(async () => []),
    };
    const host = stubHostServices({
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    const harness = createControl();
    const contributions = new ContributionRegistry();
    const commands = new CommandRegistry();
    const disposeCommands = registerControlCommands(
      { contributions, commands, pluginId: "control" },
      harness.control
    );
    try {
      harness.control.replacePolicy(denyPolicy("usage.cost.summary"));

      const toolError = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "usage",
          op: "usage.cost.summary",
          args: {},
        })
      );
      expect(toolError.name).toBe("ControlError");
      expect(toolError.controlCode).toBe("POLICY_DENIED");
      expect(toolError.details?.reasonCode).toBe("EXPLICIT_DENY");
      expect(cost.groups).not.toHaveBeenCalled();

      const generic = commands.handlerFor("control.command.generic", "control");
      expect(typeof generic).toBe("function");
      const commandResult = await generic!({
        args: "usage usage.cost.summary {}",
        commandId: "cmd-denied",
        sessionId: "session-1",
      });
      expect(commandResult).toMatchObject({ kind: "error" });
      expect((commandResult as { text: string }).text).toContain(
        "POLICY_DENIED"
      );
      expect(cost.groups).not.toHaveBeenCalled();

      const resolution = harness.control.voiceResolve(
        { utterance: "show me the costs for PRJ" },
        { principal: "tester" }
      );
      expect(resolution).toBeNull();
      expect(cost.groups).not.toHaveBeenCalled();
    } finally {
      disposeCommands();
      harness.dispose();
      host.restore();
    }
  });

  it("keeps channel overrides independent: denied on command/voice while allowed on tool", async () => {
    const cost = {
      groups: vi.fn(async () => [
        {
          projectId: "proj_1",
          model: "m1",
          totalCost: 2,
          calls: 1,
          inputTokens: 1,
          outputTokens: 1,
          currency: "USD",
        },
      ]),
      saved: vi.fn(async () => []),
    };
    const host = stubHostServices({
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    const harness = createControl();
    const contributions = new ContributionRegistry();
    const commands = new CommandRegistry();
    const disposeCommands = registerControlCommands(
      { contributions, commands, pluginId: "control" },
      harness.control
    );
    try {
      harness.control.replacePolicy(
        policyWithChannels({
          tool: { allow: ["*"], deny: [] },
          command: { allow: ["*"], deny: ["usage.cost.summary"] },
          voice: { allow: ["*"], deny: ["usage.cost.summary"] },
        })
      );

      const result = await executeControl(harness.control, {
        surface: "usage",
        op: "usage.cost.summary",
        args: {},
      });
      expect(result.ok).toBe(true);
      expect(result.result.total).toBe(2);
      expect(cost.groups).toHaveBeenCalledTimes(1);

      // The curated /costs command is reconciled away on command denial.
      expect(commands.has("control.command.costs", "control")).toBe(false);
      const generic = commands.handlerFor("control.command.generic", "control");
      const commandResult = await generic!({
        args: "usage usage.cost.summary {}",
        commandId: "cmd-denied",
        sessionId: "session-1",
      });
      expect(commandResult).toMatchObject({ kind: "error" });
      expect((commandResult as { text: string }).text).toContain(
        "POLICY_DENIED"
      );
      expect(cost.groups).toHaveBeenCalledTimes(1);

      expect(
        harness.control.voiceResolve(
          { utterance: "how much did PRJ cost" },
          { principal: "tester" }
        )
      ).toBeNull();
      expect(cost.groups).toHaveBeenCalledTimes(1);
    } finally {
      disposeCommands();
      harness.dispose();
      host.restore();
    }
  });

  it("default-denies creator, workflow.publish, os and admin operations before any host call", async () => {
    const creatorPipeline = {
      list: vi.fn(),
      get: vi.fn(),
      create: vi.fn(),
      plan: vi.fn(),
      build: vi.fn(),
    };
    const workflows = {
      list: vi.fn(),
      get: vi.fn(),
      publish: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      validate: vi.fn(),
      run: vi.fn(),
      resume: vi.fn(),
      cancelRun: vi.fn(),
    };
    const host = stubHostServices({
      "harness-creator-pipeline": creatorPipeline,
      "harness-workflows": workflows,
    });
    const harness = createControl();
    const osHandler = vi.fn(() => ({ ok: true }));
    const adminHandler = vi.fn(() => ({ ok: true }));
    let disposeOs: (() => void) | undefined;
    let disposeAdmin: (() => void) | undefined;
    try {
      disposeOs = harness.control.registerSurface(
        {
          id: "os",
          title: "OS",
          version: 1,
          tags: ["control"],
          ops: {
            "os.exec": {
              kind: "execute",
              risk: "os",
              tier: "os",
              version: 1,
              summary: "Run an OS command",
              args: { type: "object", additionalProperties: false },
            },
          },
        },
        { ops: { "os.exec": osHandler } }
      );
      disposeAdmin = harness.control.registerSurface(
        {
          id: "admin",
          title: "Admin",
          version: 1,
          tags: ["control"],
          ops: {
            "admin.reset": {
              kind: "execute",
              risk: "admin",
              tier: "admin",
              version: 1,
              summary: "Reset admin state",
              args: { type: "object", additionalProperties: false },
            },
          },
        },
        { ops: { "admin.reset": adminHandler } }
      );
      const guarded: Array<[string, string, Record<string, unknown>]> = [
        ["creator", "creator.approve", { id: "cr-1" }],
        ["creator", "creator.apply", { id: "cr-1" }],
        ["creator", "creator.rollback", { id: "cr-1" }],
        ["workflow", "workflow.publish", { id: "wf-1" }],
        ["os", "os.exec", {}],
        ["admin", "admin.reset", {}],
      ];
      for (const [surface, op, args] of guarded) {
        const error = await captureRejection(() =>
          executeControl(harness.control, { surface, op, args })
        );
        expect(error.controlCode).toBe("POLICY_DENIED");
      }

      const creatorList = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "creator",
          op: "creator.list",
          args: {},
        })
      );
      expect(creatorList.controlCode).toBe("POLICY_DENIED");
      expect(creatorList.details?.reasonCode).toBe("NOT_ALLOWED");

      for (const spy of Object.values(creatorPipeline)) {
        expect(spy).not.toHaveBeenCalled();
      }
      for (const spy of Object.values(workflows)) {
        expect(spy).not.toHaveBeenCalled();
      }
      expect(osHandler).not.toHaveBeenCalled();
      expect(adminHandler).not.toHaveBeenCalled();
    } finally {
      disposeAdmin?.();
      disposeOs?.();
      harness.dispose();
      host.restore();
    }
  });

  it("explicit deny wins over an allow rule and over channel allows", async () => {
    const cost = {
      groups: vi.fn(async () => []),
      saved: vi.fn(async () => []),
    };
    const host = stubHostServices({
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    const harness = createControl();
    try {
      const policy: ControlPolicy = {
        policyRev: "pv_test_deny_wins",
        defaultProfile: "test",
        profiles: [
          {
            id: "test",
            mode: "allowlist",
            allow: ["*"],
            deny: ["usage.cost.summary"],
            channels: {
              tool: { allow: ["*"], deny: [] },
              command: { allow: ["*"], deny: [] },
              voice: { allow: ["*"], deny: [] },
            },
          },
        ],
      };
      harness.control.replacePolicy(policy);
      const error = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "usage",
          op: "usage.cost.summary",
          args: {},
        })
      );
      expect(error.controlCode).toBe("POLICY_DENIED");
      expect(error.details?.reasonCode).toBe("EXPLICIT_DENY");
      expect(cost.groups).not.toHaveBeenCalled();
    } finally {
      harness.dispose();
      host.restore();
    }
  });

  it("refuses protected settings even when the policy allows everything, including key-segment bypasses", async () => {
    const settings = createHostSettings({
      securityMode: "strict",
      approvalRequired: true,
    });
    const host = stubHostServices(settings.values);
    const harness = createControl();
    try {
      harness.control.replacePolicy(allowAllPolicy());

      for (const key of [
        "general.securityMode",
        "general.approvalRequired",
        "settings.security.mode",
        "settings.approval.mode",
        "workspace.RLSConfig",
        "voice.authToken",
      ]) {
        const error = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "settings",
            op: "settings.set",
            args: { key, value: "x" },
          })
        );
        expect(error.controlCode).toBe("POLICY_DENIED");
        expect(error.details?.reasonCode).toBe("PROTECTED_SETTING");
      }
      expect(settings.general.service.save).not.toHaveBeenCalled();
      expect(settings.workspace.service.save).not.toHaveBeenCalled();
      expect(settings.voice.service.update).not.toHaveBeenCalled();

      // A benign setting still writes under the same allow-all policy.
      const allowed = await executeControl(harness.control, {
        surface: "settings",
        op: "settings.set",
        args: { key: "general.workDetail", value: "detailed" },
      });
      expect(allowed.ok).toBe(true);
      expect(allowed.result.value).toBe("detailed");

      const protectedKeys = [
        "settings.security.mode",
        "settings.approval.mode",
        "general.securityMode",
        "general.approvalRequired",
        "workspace.tenant_id",
        "voice.AUTHSECRET",
        "general.RLSConfig",
        "workspace.rowLevelSecurity",
        "general.keyboard",
      ];
      expect(isProtectedSettingKey(protectedKeys[0])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[1])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[2])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[3])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[4])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[5])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[6])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[7])).toBe(true);
      expect(isProtectedSettingKey(protectedKeys[8])).toBe(false);
    } finally {
      harness.dispose();
      host.restore();
    }
  });

  it("default voice policy resolves only allowlisted phrases and never auto-sends", async () => {
    const host = stubHostServices({
      "harness-cost": {
        groups: vi.fn(async () => []),
        saved: vi.fn(async () => []),
      },
      "harness-projects": { list: vi.fn(async () => []) },
      ...createHostSettings().values,
    });
    const harness = createControl();
    try {
      const costs = harness.control.voiceResolve(
        { utterance: "How much did PRJ cost?" },
        { principal: "local" }
      );
      expect(costs).toMatchObject({
        surface: "usage",
        op: "usage.cost.summary",
        args: { project: "PRJ" },
        channel: "voice",
        policyRev: "pv_1",
      });

      const pending = harness.control.voiceResolve(
        { utterance: "show me the pending questions i have" },
        { principal: "local" }
      );
      expect(pending).toMatchObject({
        surface: "inbox",
        op: "inbox.list",
        channel: "voice",
      });

      const protectedSetting = harness.control.voiceResolve(
        { utterance: "change setting general.securityMode to open" },
        { principal: "local" }
      );
      expect(protectedSetting).toBeNull();
    } finally {
      harness.dispose();
      host.restore();
    }
  });

  it("audits denied decisions with the failing channel and reason code", async () => {
    const host = stubHostServices({
      "harness-cost": {
        groups: vi.fn(async () => []),
        saved: vi.fn(async () => []),
      },
      "harness-projects": { list: vi.fn(async () => []) },
    });
    const harness = createControl();
    try {
      harness.control.replacePolicy(denyPolicy("usage.cost.summary"));
      const error = await captureRejection(() =>
        queryControl(
          harness.control,
          { surface: "usage", query: "usage.cost.summary", args: {} },
          { principal: "audit-user" }
        )
      );
      expect(error.controlCode).toBe("POLICY_DENIED");
      const tail = harness.control.auditTail(20);
      const denial = tail.find(
        (entry) =>
          entry.op === "usage.cost.summary" &&
          entry.decision === "deny" &&
          entry.principal === "audit-user"
      );
      expect(denial).toBeDefined();
      expect(denial?.channel).toBe("tool");
      expect(denial?.reasonCode).toBe("EXPLICIT_DENY");
      expect(denial?.policyRev).toBe("pv_test_deny");
      if (!denial) throw new TestAssertionError("missing denial audit record");
      expect(denial).not.toHaveProperty("args");
    } finally {
      harness.dispose();
      host.restore();
    }
  });
});
